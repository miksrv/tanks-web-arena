import { BOT_AI, CAPTURE } from '../../config'
import { hasBase } from '../../match/reserves'
import type { Tank, WorldRefs } from '../../tank/tank'
import type { Crossing } from '../../world/terrain'
import { flatSpot } from '../positions'
import { planRetreat, routeAcross } from '../routes'
import { inReach } from '../targeting'
import type { Pt } from '../types'
import { friendSpots } from '../steering'
import type { Bot, Frame, RoleAi, RoundPlan } from './types'
import { pickOne } from '../../core/math'

const cfg = BOT_AI.roles.spg

/**
 * Self-propelled gun — the artillery: stands on level ground by its spawn point (the base is levelled; a tilted hull
 * eats the elevation the long arc needs) and drops shells on whatever the team has spotted, targets that have stood
 * still first (`targeting.ts`), never on a friend's head (`gunner.ts`). Moves off when an enemy gets close, or to
 * flatter ground when the slope keeps the barrel at its stop. It never joins a fight. Where the enemy has a base it
 * opens the battle with two or three blind shots into it (`openingShots`) while the tanks go to their positions:
 * at its artillery or whoever is still there, never at its supply station, until anything is spotted.
 * Now and then, with nothing to shoot at, it shells a bridge to bring it down (`bridgeStrike`).
 */
export class ArtilleryAi implements RoleAi {
	/** s until a hit may move it again. */
	private hitTimer = 0
	/** The opening barrage: shots left (-1: not set up yet), until when, and the spot of the next shot. */
	private opening = -1
	private openingUntil = Infinity
	private openingShots = 0
	private openingAt: Pt | null = null
	/** A bridge it is bringing down while there is nothing to shoot at: which, shots left, the next shell's spot. */
	private bridge: Crossing | null = null
	private bridgeShots = 0
	private bridgeFired = 0
	private bridgeAt: Pt | null = null
	private lastTime = 0

	plan(w: WorldRefs, bot: Bot): RoundPlan {
		this.hitTimer = 0
		// Once a battle (the brain is the battle's own): a later return does not open it again
		if (this.opening < 0) {
			const { mode, defender } = w.terrain
			const [lo, hi] = cfg.openingShots
			const shots = lo + Math.floor(Math.random() * (hi - lo + 1))
			// An assault: only the attack's guns open, on the defenders' point
			this.opening = hasBase(mode) || (mode === 'assault' && bot.tank.team !== defender) ? shots : 0
			this.openingShots = bot.gunner.shots
		}
		const me = bot.tank
		const holdSpot = flatSpot(w.terrain, me.pos.x, me.pos.z, 40)
		return { mode: 'hold', path: [holdSpot], holdSpot }
	}

	/**
	 * The opening barrage's next spot in the enemy base, while shots and time are left and nothing is spotted (a
	 * target ends it: the team's own spotting comes first).
	 */
	barrage(bot: Bot, w: WorldRefs, time: number): Pt | null {
		const dt = this.lastTime > 0 ? Math.min(1, Math.max(0, time - this.lastTime)) : 0
		this.lastTime = time
		if (this.opening <= 0) return this.bridgeStrike(bot, w, dt)
		if (bot.target) {
			this.opening = 0
			return null
		}
		if (this.openingUntil === Infinity) this.openingUntil = time + cfg.openingTime
		const fired = bot.gunner.shots - this.openingShots
		if (fired > 0) {
			this.opening -= fired
			this.openingShots = bot.gunner.shots
			this.openingAt = null
		}
		const me = bot.tank
		const base = openingBase(w, me)
		const far = !inReach(me, Math.hypot(base.x - me.pos.x, base.z - me.pos.z))
		if (this.opening <= 0 || time > this.openingUntil || far) {
			this.opening = 0
			return null
		}
		this.openingAt ??= this.openingMark(w, bot, base)
		return this.openingAt
	}

	/**
	 * Now and then, with no target, a few shells at a standing bridge in reach to bring it down (`bridgeEvery`): the
	 * spot of the next one, or null. A target, the bridge down or the shells spent ends it.
	 */
	private bridgeStrike(bot: Bot, w: WorldRefs, dt: number): Pt | null {
		const me = bot.tank
		if (bot.target) {
			this.bridge = null
			return null
		}
		// A teammate on the deck or near it calls the strike off: it would fall into the river with the bridge
		const near = (c: Crossing) =>
			w.tanks.some((t) => {
				if (!t.alive || t.team !== me.team) return false
				const dx = t.pos.x - c.x
				const dz = t.pos.z - c.z
				const along = Math.max(-c.half, Math.min(c.half, dx * c.nx + dz * c.nz))
				return Math.hypot(dx - c.nx * along, dz - c.nz * along) < cfg.bridgeClear
			})
		if (this.bridge) {
			const fired = bot.gunner.shots - this.bridgeFired
			if (fired > 0) {
				this.bridgeShots -= fired
				this.bridgeFired = bot.gunner.shots
				this.bridgeAt = null
			}
			if (this.bridgeShots <= 0 || this.bridge.down || near(this.bridge)) this.bridge = null
		} else if (Math.random() < dt / cfg.bridgeEvery) {
			const pool = w.terrain.crossings.filter(
				(c) =>
					c.kind === 'bridge' &&
					!c.down &&
					inReach(me, Math.hypot(c.x - me.pos.x, c.z - me.pos.z)) &&
					!near(c),
			)
			if (pool.length) {
				this.bridge = pickOne(pool)
				const [lo, hi] = cfg.bridgeShots
				this.bridgeShots = lo + Math.floor(Math.random() * (hi - lo + 1))
				this.bridgeFired = bot.gunner.shots
			}
		}
		const c = this.bridge
		if (!c) return null
		// Along the deck, anywhere on its middle half
		const along = (Math.random() - 0.5) * c.half
		this.bridgeAt ??= { x: c.x + c.nx * along, z: c.z + c.nz * along }
		return this.bridgeAt
	}

	/**
	 * Where a blind shot into the enemy base goes: its artillery or any of its tanks still in the base, else anywhere
	 * in the circle; a little off the mark, which nobody sees. Not its supply station: one shell would destroy it, and
	 * every battle would open with the stations down.
	 */
	private openingMark(w: WorldRefs, bot: Bot, base: Pt): Pt {
		const me = bot.tank
		const reach = CAPTURE.radius * 1.5
		const inBase = (p: Pt) => Math.hypot(p.x - base.x, p.z - base.z) < reach
		const there = w.tanks.filter((t) => t.alive && t.team !== me.team && inBase(t.pos))
		const arty = there.filter((t) => t.def.role === 'spg')
		const pool = arty.length ? arty : there
		const mark = pool.length ? pickOne(pool).pos : null
		const a = Math.random() * Math.PI * 2
		const r = mark ? Math.sqrt(Math.random()) * cfg.openingScatter : Math.sqrt(Math.random()) * CAPTURE.radius
		const c = mark ?? base
		return clearOfStations(w, me, { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r })
	}

	think(bot: Bot, f: Frame) {
		const me = bot.tank
		this.hitTimer -= f.dt
		if (f.enemyNear < cfg.danger && bot.mode !== 'relocate') {
			const r = planRetreat(f.w, me)
			bot.setPath(r.path, r.holdSpot)
			bot.mode = 'relocate'
		} else if (bot.mode === 'relocate' && bot.pathDone) bot.mode = 'hold'
		else if (bot.mode === 'hold' && bot.gunner.elevTimer > cfg.tiltRelocate) {
			// The barrel is at its stop: this slope is no good, find level ground nearby
			const spot = flatSpot(f.w.terrain, me.pos.x, me.pos.z, 35, [{ x: me.pos.x, z: me.pos.z }])
			bot.setPath([spot], spot)
			bot.mode = 'relocate'
			bot.gunner.elevTimer = 0
		} else if (bot.mode === 'hold' && f.hurt && this.hitTimer <= 0) {
			// Hit where it stands (counter-battery or an unseen gun): level ground a good way to the side, across the
			// line to the enemy base and a little back from it
			this.hitTimer = cfg.hitCooldown
			const foe = f.w.terrain.bases[1 - me.team]
			const dx = foe.x - me.pos.x
			const dz = foe.z - me.pos.z
			const l = Math.hypot(dx, dz) || 1
			const side = Math.random() < 0.5 ? 1 : -1
			const cx = me.pos.x + ((-dz * side - dx * 0.3) / l) * cfg.hitMove
			const cz = me.pos.z + ((dx * side - dz * 0.3) / l) * cfg.hitMove
			const spot = flatSpot(f.w.terrain, cx, cz, 20, [{ x: me.pos.x, z: me.pos.z }, ...friendSpots(f.w, me)])
			bot.setPath(routeAcross(f.w.terrain, { x: me.pos.x, z: me.pos.z }, spot), spot)
			bot.mode = 'relocate'
		}
	}
}

/**
 * The circle `me`'s opening barrage falls on: the enemy base, or for the attackers of a breakthrough or an assault
 * the point they are to take (the defenders drive to it and hold it; their start behind it is no circle).
 */
function openingBase(w: WorldRefs, me: Tank): Pt {
	const { terrain } = w
	const enemy = 1 - me.team
	const point = terrain.mode === 'breakthrough' || terrain.mode === 'assault'
	if (!point || enemy !== terrain.defender) return terrain.bases[enemy]
	let best: Pt = terrain.bases[enemy]
	let bd = Infinity
	for (const z of w.zones) {
		const d = Math.hypot(z.x - me.pos.x, z.z - me.pos.z)
		if (z.owner === enemy && d < bd) {
			bd = d
			best = z
		}
	}
	return best
}

/**
 * `p` moved straight away from any enemy supply station it is within `openingStationClear` of: a blind shot falls
 * wide of its mark, and the splash of one that falls near a station destroys it.
 */
function clearOfStations(w: WorldRefs, me: Tank, p: Pt): Pt {
	const st = w.stations
	if (!st) return p
	const clear = cfg.openingStationClear
	for (const s of st.list) {
		if (st.owner(s) === me.team) continue
		const dx = p.x - s.x
		const dz = p.z - s.z
		const d = Math.hypot(dx, dz)
		if (d >= clear) continue
		const a = d > 0.01 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2
		p = { x: s.x + Math.cos(a) * clear, z: s.z + Math.sin(a) * clear }
	}
	return p
}
