import { BOT_AI, WORLD, WORLD_HALF } from '../../config'
import { inZone, type CaptureZone } from '../../match/capture'
import type { Tank, WorldRefs } from '../../tank/tank'
import { inWoods } from '../positions'
import type { Member } from '../team'
import type { Pt } from '../types'

const cfg = BOT_AI.front.gather

const away = (z: Pt, t: Tank) => Math.hypot(z.x - t.pos.x, z.z - t.pos.z)

/**
 * A side that takes a circle in groups (`PointTactic.together`): its tanks gather at a rally point out of the fight,
 * `range` m from the circle, straight before it or off one of its flanks (rolled for every group), and drive in from
 * there as one. Those that come back meanwhile gather for the next group. A tank whose group is gone before it
 * reached the circle turns back to the rally point. Once somebody of the side stands in the circle, those at the
 * rally point go in at once.
 */
export class Pushes {
	private zone: CaptureZone | null = null
	/** Where the next group gathers (null until somebody is to gather). */
	private rally: Pt | null = null
	/** The groups on their way in or in the circle. */
	private groups: Set<Tank>[] = []
	/** The groups sent in under strength (a tank that waited alone): they go on as they are. */
	private readonly thin = new WeakSet<Set<Tank>>()
	private readonly paces = new Map<Tank, number>()
	/** s since the first tank of the next group came to the rally point. */
	private clock = 0

	constructor(
		private readonly team: 0 | 1,
		/** The odds that a group comes round a flank rather than straight. */
		private readonly flank: number,
	) {}

	/** Where `t` is to wait for its group; null when it is to drive in. */
	rallyOf(t: Tank): Pt | null {
		return this.zone && !this.groups.some((g) => g.has(t)) ? this.rally : null
	}

	/** × the full throttle for `t`: a tank ahead of its group slows down, so that they arrive together. */
	paceOf(t: Tank): number {
		return this.paces.get(t) ?? 1
	}

	/** No circle to take now. */
	stop() {
		this.zone = this.rally = null
		this.groups = []
		this.paces.clear()
	}

	update(w: WorldRefs, zone: CaptureZone, members: readonly Member[], dt: number) {
		if (zone !== this.zone) {
			this.stop()
			this.zone = zone
			this.clock = 0
		}
		// The crews free to join a group: not the artillery, nor those gone for shells, sent by a player or on a broken track
		const free = members
			.filter((m) => {
				const t = m.tank
				return t.alive && !t.def.aa && t.def.role !== 'spg' && !m.resupplying && !m.onOrder && t.tracked <= 0
			})
			.map((m) => m.tank)
		const alive = new Set(members.filter((m) => m.tank.alive).map((m) => m.tank))
		// A player's tank in the circle counts as well
		const inside = w.tanks.some((t) => t.alive && t.team === this.team && inZone(zone, t.pos.x, t.pos.z))
		this.keep(zone, alive, inside)
		const loose = (t: Tank) => !this.groups.some((g) => g.has(t))
		const outside = [...alive].filter((t) => t.def.role !== 'spg' && loose(t))
		if (!outside.length) {
			this.rally = null
			this.clock = 0
			return
		}
		this.rally ??= this.place(w, zone, outside)
		const waiting = free.filter(loose)
		const { rally } = this
		const near = waiting.filter((t) => Math.hypot(rally.x - t.pos.x, rally.z - t.pos.z) < cfg.spread)
		this.clock = near.length ? this.clock + dt : 0
		const enough = near.length >= Math.max(cfg.least, Math.ceil(free.length * cfg.share))
		const waited = this.clock > (near.length >= cfg.least ? cfg.maxWait : cfg.loneWait)
		if (near.length && (inside || enough || waited)) {
			const group = new Set(near)
			if (group.size < cfg.least) this.thin.add(group)
			this.groups.push(group)
			this.clock = 0
			const rest = outside.filter(loose)
			this.rally = rest.length ? this.place(w, zone, rest) : null
		}
	}

	/** The groups on their way: the lost out of them, one that grew too thin to go on dissolved, the pace of the rest. */
	private keep(zone: CaptureZone, alive: ReadonlySet<Tank>, inside: boolean) {
		this.paces.clear()
		this.groups = this.groups.filter((g) => {
			for (const t of g) if (!alive.has(t)) g.delete(t)
			// Close to the circle there is no turning back, nor when the side fights in it already
			const close = [...g].some((t) => away(zone, t) < zone.radius + cfg.noReturn)
			return g.size >= cfg.least || (g.size > 0 && (close || inside || this.thin.has(g)))
		})
		for (const g of this.groups) {
			const left = [...g].map((t) => away(zone, t))
			// Those far behind (held up on the way) are not waited for
			const lead = Math.min(...left)
			const pack = left.filter((d) => d < lead + cfg.straggler)
			const mean = pack.reduce((s, d) => s + d, 0) / pack.length
			for (const t of g) {
				const d = away(zone, t)
				if (d > zone.radius + cfg.noReturn && mean - d > cfg.ahead) this.paces.set(t, cfg.pace)
			}
		}
	}

	/** The rally point of the next group: `range` from the circle toward where its tanks come from, or off a flank. */
	private place(w: WorldRefs, zone: CaptureZone, waiting: readonly Tank[]): Pt {
		const from = waiting.reduce((a, b) => (away(zone, b) > away(zone, a) ? b : a))
		const l = away(zone, from) || 1
		const facing = Math.atan2(from.pos.x - zone.x, from.pos.z - zone.z)
		const side = Math.random() < 0.5 ? 1 : -1
		const turns = Math.random() < this.flank ? [side, -side, 0] : [0]
		const half = WORLD_HALF - WORLD.mountainBand - 30
		const t = w.terrain
		for (const s of turns) {
			const a = facing + s * cfg.flankTurn
			const d = s ? cfg.range : Math.min(cfg.range, l)
			const x = zone.x + Math.sin(a) * d
			const z = zone.z + Math.cos(a) * d
			if (s && Math.max(Math.abs(x), Math.abs(z)) > half) continue
			const p = t.findSpot(x, z, 40)
			const bad = !t.passable(p.x, p.z) || t.waterDepth(p.x, p.z) > 0 || inWoods(t, p.x, p.z)
			if (s && (bad || t.inLake(p.x, p.z, BOT_AI.avoidance.lakeProbe))) continue
			return p
		}
		return { x: from.pos.x, z: from.pos.z }
	}
}
