import { BREAKTHROUGH, WORLD, WORLD_HALF } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import type { CaptureZone } from './capture'
import type { RespawnTicket } from './reserves'

const B = BREAKTHROUGH

interface Pt {
	x: number
	z: number
}

/**
 * A breakthrough's front: which sector is fought over, the attackers' reserves, and the tanks waiting to come back.
 * Entering a sector moves both sides' bases (`terrain.bases`: the attackers' to the point they took last, the
 * defenders' to the point behind the one fought over) and the battle's square (`terrain.arena`) with them. A map is
 * played once, so its bases are not put back.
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
	/** Knocked-out tanks and the seconds until each is back in the battle. */
	private readonly waiting = new Map<Tank, number>()
	/** The attackers' first base, the sector points in the order they are taken, the defenders' last base. */
	private readonly line: Pt[]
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
		const points = terrain.neutrals.map((p) => ({ x: p.x, z: p.z }))
		if (this.attacker === 1) points.reverse()
		this.line = [{ ...terrain.bases[this.attacker] }, ...points, { ...terrain.bases[terrain.defender] }]
		this.full[this.attacker] = this.reserves[this.attacker] = B.reserves
		this.enter()
	}

	get sectors(): number {
		return this.line.length - 2
	}

	/** The circle of the sector fought over (the zones lie in the map's order, from the USSR's side). */
	zone(zones: readonly CaptureZone[]): CaptureZone | undefined {
		return zones[this.attacker === 0 ? this.sector : this.sectors - 1 - this.sector]
	}

	/**
	 * Advance the waits (the attackers' shorter, `respawn`); returns the tanks whose wait is over. A lost attacker
	 * costs its side reserves.
	 */
	update(dt: number, tanks: readonly Tank[]): Tank[] {
		const back: Tank[] = []
		for (const t of tanks) {
			if (t.alive) continue
			const left = this.waiting.get(t)
			if (left === undefined) {
				this.waiting.set(t, t.team === this.attacker ? B.respawn.attack : B.respawn.defence)
				if (t.team === this.attacker) this.reserves[t.team] = Math.max(0, this.reserves[t.team] - B.lossCost)
			} else if (left - dt <= 0) {
				this.waiting.set(t, 0)
				back.push(t)
			} else this.waiting.set(t, left - dt)
		}
		return back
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
		if (this.taken <= 0) return undefined
		const i = this.taken - 1
		return zones[this.attacker === 0 ? i : this.sectors - 1 - i]
	}

	/** The player's wait for the return (there is no choice of the place); null while the tank is in the battle. */
	ticket(t: Tank): RespawnTicket | null {
		const timer = this.waiting.get(t)
		if (timer === undefined) return null
		this.ticketOf.timer = timer
		return this.ticketOf
	}

	/** An online battle: the server's count of `t`'s wait (null: the tank is in the battle). */
	setWait(t: Tank, left: number | null) {
		if (left === null) this.waiting.delete(t)
		else this.waiting.set(t, left)
	}

	returned(t: Tank) {
		this.waiting.delete(t)
	}

	/** The bases and the battle's square of the current sector. */
	private enter() {
		const [own, goal, rear] = this.line.slice(this.sector, this.sector + 3)
		const { bases } = this.terrain
		Object.assign(bases[this.attacker], own)
		Object.assign(bases[1 - this.attacker], rear)
		// The square holds both bases with `margin` to spare, and is kept on the battlefield (short of the mountains)
		const reach = Math.max(...[own, rear].map((p) => Math.max(Math.abs(p.x - goal.x), Math.abs(p.z - goal.z))))
		const half = reach + B.margin
		const room = Math.max(0, WORLD_HALF - WORLD.mountainBand - half)
		const within = (v: number) => Math.max(-room, Math.min(room, v))
		this.terrain.arena = { x: within(goal.x), z: within(goal.z), half }
	}
}
