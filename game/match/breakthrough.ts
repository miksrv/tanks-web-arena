import { BREAKTHROUGH } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import type { CaptureZone } from './capture'
import { closedTo, lossOf, type RespawnTicket } from './reserves'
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
 * out to a corner and along the edges of the map. `rear`: the place after the last sector point, where the defenders
 * of the last sector come back (no circle of the battle); null when every place is a sector.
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
 * defenders' to the point behind the one fought over, or onto it in the last sector). A side comes back at its base
 * only while no enemy stands in its circle (and the enemy's capture of it is not past half). A map is played once,
 * so its bases are not put back. The battle's zones lie in the order of `frontLine`: zone k is sector k.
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
	/** The attackers' start (no circle of the battle): it has a supply station of their side. */
	readonly start: Pt
	/** Knocked-out tanks, back in waves (`BREAKTHROUGH.wave`: the attack's shorter). */
	private readonly waves: Waves
	/** The sector points in the order they are taken. */
	private readonly points: Pt[]
	/** Where the last sector's defenders come back (`frontLine`); null: on the sector's own circle. */
	private readonly rear: Pt | null
	private readonly ticketOf: RespawnTicket = {
		timer: 0,
		options: [],
		nowhere: false,
		blocked: false,
		chosen: 0,
		choose: () => 0,
	}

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

	/** The circle of the sector fought over. */
	zone(zones: readonly CaptureZone[]): CaptureZone | undefined {
		return zones[this.sector]
	}

	/** The circle `team` comes back at in this sector: the defenders' one behind the sector's, the attackers' taken last; null at a place with no circle (the attackers' start, the last sector's `rear`). */
	spawnZone(team: 0 | 1, zones: readonly CaptureZone[]): CaptureZone | null {
		if (team === this.attacker) return this.sector > 0 ? zones[this.sector - 1] : null
		const last = this.sector + 1 >= this.sectors
		return last ? (this.rear ? null : zones[this.sector]) : zones[this.sector + 1]
	}

	/** `team` cannot come back now: an enemy stands at its base of the sector, or has taken its circle past half. */
	closed(team: 0 | 1, zones: readonly CaptureZone[], tanks: readonly Tank[]): boolean {
		return closedTo(team, this.terrain.bases[team], this.spawnZone(team, zones), tanks)
	}

	/**
	 * Advance the waits (the attackers' waves shorter, `wave`); returns the tanks whose wave has come. A lost
	 * attacker costs its side reserves, by its rating (`lossOf`).
	 */
	update(dt: number, tanks: readonly Tank[]): Tank[] {
		return this.waves.update(dt, tanks, (t) => {
			if (t.team === this.attacker)
				this.reserves[t.team] = Math.max(0, this.reserves[t.team] - lossOf(t, tanks, B.lossCost))
		})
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

	/** The player's wait for the return (there is no choice of the place); null while the tank is in the battle. */
	ticket(t: Tank): RespawnTicket | null {
		const timer = this.waves.wait(t)
		if (timer === null) return null
		this.ticketOf.timer = timer
		return this.ticketOf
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
