import { BREAKTHROUGH, RETURNS } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import type { CaptureZone } from './capture'
import { closedTo, lossOf, type RespawnTicket, type SpawnOption } from './reserves'
import { Waves } from './waves'

const B = BREAKTHROUGH

interface Pt {
	x: number
	z: number
}

/**
 * A breakthrough's places in the order of the attack: the attackers' start, then the sector points
 * (`BREAKTHROUGH.sectors` of them): the middle of the map, the corner next to the start the map rolled first, the
 * defenders' base as made (the corner opposite the start), and then the last corner. The front runs into the middle,
 * out to a corner and along the edges of the map. `rear`: the place after the last sector point, the defenders' base
 * of the last sector for the bots' way back (no circle of the battle, nobody comes back there); null when every place
 * is a sector.
 */
export function frontLine(t: Terrain): { start: Pt; sectors: Pt[]; rear: Pt | null } {
	const a = (1 - t.defender) as 0 | 1
	const [n0, mid, n2] = t.neutrals
	const [first, last] = a === 0 ? [n0, n2] : [n2, n0]
	const pt = (p: Pt) => ({ x: p.x, z: p.z })
	const all = [mid, first, t.homes[t.defender], last].map(pt)
	return { start: pt(t.homes[a]), sectors: all.slice(0, B.sectors), rear: all[B.sectors] ?? null }
}

/**
 * A breakthrough's front: which sector is fought over, the attackers' reserves, and the tanks waiting to come back.
 * Entering a sector moves both sides' bases (`terrain.bases`: the attackers' to the point they took last, the
 * defenders' to the point behind the one fought over, or the `rear` in the last sector: where the bots fall back to).
 * The attackers start and come back at their base, only while no enemy stands in its circle (and the enemy's capture
 * of it is not past half). The defenders start on the sector's point and come back there by default, or on the next
 * sector's point (the player picks, as in a frontline), each only while it is open in the
 * same way. A map is played once, so its bases are not put back. The battle's zones lie in the order of `frontLine`:
 * zone k is sector k.
 */
export class Breakthrough {
	readonly attacker: 0 | 1
	/** The sector fought over, counted from the attackers' side. */
	sector = 0
	/** By team, for the bars by the clock: the attackers' reserves; the defenders have no count (Infinity). */
	readonly reserves: [number, number] = [Infinity, Infinity]
	readonly full: [number, number] = [Infinity, Infinity]
	/** Sectors the attackers have taken. */
	taken = 0
	/**
	 * The clock ran out with attackers in the last sector's circle: the battle goes on without returns (nobody of
	 * either side comes back) until the circle is taken, a side has no tank left, or the attack lets the circle go.
	 */
	overtime = false
	/** s the overtime has gone on with no attacker in the circle (`BREAKTHROUGH.overtimeGrace`). */
	unheld = 0
	/** The attackers' start (no circle of the battle): it has a supply station of their side. */
	readonly start: Pt
	/** Knocked-out tanks, back in waves (`BREAKTHROUGH.wave`: the attack's shorter). */
	private readonly waves: Waves
	/** The sector points in the order they are taken. */
	private readonly points: Pt[]
	/** Where the last sector's defenders fall back to (`frontLine`); null: on the sector's own circle. */
	private readonly rear: Pt | null
	/** The point a waiting defender asked to come back on (none: the sector's). */
	private readonly picks = new Map<Tank, CaptureZone>()

	constructor(private readonly terrain: Terrain) {
		this.attacker = (1 - terrain.defender) as 0 | 1
		const line = frontLine(terrain)
		this.start = line.start
		this.points = line.sectors
		this.rear = line.rear
		this.full[this.attacker] = this.reserves[this.attacker] = B.reserves
		this.waves = new Waves((team) => (team === this.attacker ? B.wave.attack : B.wave.defence))
		this.enter()
	}

	get sectors(): number {
		return this.points.length
	}

	/** The sector fought over is the last one. */
	get last(): boolean {
		return this.sector + 1 >= this.sectors
	}

	/** The circle of the sector fought over. */
	zone(zones: readonly CaptureZone[]): CaptureZone | undefined {
		return zones[this.sector]
	}

	/** Where `team` stands at the start of the battle: the attackers at their start, the defenders on the first point. */
	startAt(team: 0 | 1): Pt {
		return team === this.attacker ? this.terrain.bases[team] : this.points[this.sector]
	}

	/**
	 * The places `team` may come back at, open or closed. The attackers: their base (zone null; the circle of the
	 * point they took last, none at their start). The defenders: the sector's point first, then the next sector's
	 * (none in the last sector).
	 */
	places(team: 0 | 1, zones: readonly CaptureZone[], tanks: readonly Tank[]): SpawnOption[] {
		if (team === this.attacker) {
			const base = this.terrain.bases[team]
			const zone = this.sector > 0 ? (zones[this.sector - 1] ?? null) : null
			const open = !closedTo(team, base, zone, tanks)
			return [{ zone: null, x: base.x, z: base.z, label: zone?.label ?? '', open, start: this.sector === 0 }]
		}
		return zones
			.slice(this.sector, this.sector + 2)
			.filter((z) => z.owner === team)
			.map((z) => ({ zone: z, x: z.x, z: z.z, label: z.label, open: !closedTo(team, z, z, tanks) }))
	}

	/** `team` cannot come back now: every place of its own is closed (an enemy in its circle, or its capture past half). */
	closed(team: 0 | 1, zones: readonly CaptureZone[], tanks: readonly Tank[]): boolean {
		return !this.places(team, zones, tanks).some((p) => p.open)
	}

	/**
	 * Where `t` comes back now: the place (a defender's point, or the attackers' base), undefined while none is open.
	 * The pick if it is still open, else the first open one: the sector's point, or the nearest open one behind it.
	 */
	spawnPlace(t: Tank, zones: readonly CaptureZone[], tanks: readonly Tank[]): SpawnOption | undefined {
		const open = this.places(t.team, zones, tanks).filter((p) => p.open)
		// The pick is kept while every place is closed: it is asked again each frame until one opens
		if (!open.length) return undefined
		const pick = this.picks.get(t)
		this.picks.delete(t)
		const picked = RETURNS.respawnChoice ? open.find((p) => p.zone !== null && p.zone === pick) : undefined
		return picked ?? open[0]
	}

	/**
	 * Advance the waits (the attackers' waves shorter, `wave`); returns the tanks whose wave has come (none in the
	 * overtime). A lost attacker costs its side reserves, by its rating (`lossOf`).
	 */
	update(dt: number, tanks: readonly Tank[]): Tank[] {
		const back = this.waves.update(dt, tanks, (t) => {
			if (t.team === this.attacker)
				this.reserves[t.team] = Math.max(0, this.reserves[t.team] - lossOf(t, tanks, B.lossCost))
		})
		return this.overtime ? [] : back
	}

	/**
	 * The attackers took the sector's circle: it is theirs for good and the front moves to the next one. Returns
	 * false when that was the last one (the defence is broken).
	 */
	advance(zones: readonly CaptureZone[]): boolean {
		const taken = this.zone(zones)
		if (taken) taken.locked = true
		const a = this.attacker
		this.taken++
		if (this.sector + 1 >= this.sectors) return false
		this.sector++
		this.reserves[a] = Math.min(this.full[a], this.reserves[a] + B.sectorBonus)
		const next = this.zone(zones)
		if (next) next.locked = false
		this.enter()
		return true
	}

	/** The circle of the sector taken last (none before the first is taken). */
	lastTaken(zones: readonly CaptureZone[]): CaptureZone | undefined {
		return this.taken > 0 ? zones[this.taken - 1] : undefined
	}

	/**
	 * What the waiting player sees and picks from (a defender: the points it may come back on; the attackers have one
	 * place only); null while the tank is in the battle, and in the overtime (nobody comes back).
	 */
	ticket(t: Tank, zones: readonly CaptureZone[], tanks: readonly Tank[]): RespawnTicket | null {
		const timer = this.waves.wait(t)
		if (timer === null || this.overtime) return null
		const options = this.places(t.team, zones, tanks)
		const first = options.findIndex((o) => o.open)
		const pick = this.picks.get(t)
		const picked = options.findIndex((o) => o.zone !== null && o.zone === pick && o.open)
		const choose = (i: number) => {
			const zone = options[i]?.open ? options[i].zone : null
			if (zone) this.picks.set(t, zone)
		}
		return {
			timer,
			options: options.length > 1 && RETURNS.respawnChoice ? options : [],
			chosen: Math.max(0, picked >= 0 ? picked : first),
			nowhere: first < 0,
			blocked: first < 0 && options.length > 0,
			choose,
		}
	}

	/** An online battle: the server's count of `t`'s wait (null: the tank is in the battle). */
	setWait(t: Tank, left: number | null) {
		this.waves.setWait(t, left)
	}

	returned(t: Tank) {
		this.waves.returned(t)
	}

	/** The bases of the current sector. */
	private enter() {
		const { bases } = this.terrain
		const k = this.sector
		Object.assign(bases[this.attacker], k > 0 ? this.points[k - 1] : this.start)
		Object.assign(bases[1 - this.attacker], this.points[k + 1] ?? this.rear ?? this.points[k])
	}
}
