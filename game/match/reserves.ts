import { CAPTURE, RESERVES, RETURNS, type BattleMode, type ReservesMode } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import { averageRating, type Capture, type CaptureZone } from './capture'
import { Waves } from './waves'

interface Pt {
	x: number
	z: number
}

/** One place a waiting tank may come back at: its base or start (`zone` null) or a point its side holds. */
export interface SpawnOption {
	zone: CaptureZone | null
	x: number
	z: number
	label: string
	/** May be come back at now. */
	open: boolean
	/** The side's start at the far end of the map (it has no base in this mode): nothing closes it. */
	start?: boolean
}

/** The player's wait for the return: the seconds left, where the tank may come back and where it will. */
export interface RespawnTicket {
	timer: number
	/**
	 * The base (or start) first, then the other circles in the order of the map (the points, the enemy base if it
	 * was taken); empty when there is nothing to choose from (one place only, or `RETURNS.respawnChoice` is off and
	 * the base is open).
	 */
	options: SpawnOption[]
	/** The side has no place open right now: the tank waits until one is (taken, or freed of the enemy). */
	nowhere: boolean
	/** …and it has places of its own, only closed (an enemy in the circle, or past half its capture): nothing is lost. */
	blocked: boolean
	/** Index of the option the tank comes back at as things stand. */
	chosen: number
	choose(index: number): void
}

const near = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * What losing `t` costs its side: `cost` (a mode's `lossCost`) for a tank of the battle's average rating, more for a
 * heavier one and less for a lighter one, so a battle's total stays about the same. Artillery, the rocket launchers
 * too, always costs as much as an average tank.
 */
export function lossOf(t: Tank, tanks: readonly Tank[], cost: number): number {
	if (t.def.role === 'spg') return cost
	return (cost * t.def.rating) / averageRating(tanks)
}

/**
 * Does `team` have a base of its own in `mode` (a circle that the enemy can block), or does it come back at its
 * start, at the far end of the map, which nothing blocks?
 */
export function hasBase(mode: BattleMode, team: 0 | 1, defender: 0 | 1): boolean {
	if (mode === 'skirmish' || mode === 'encounter') return false
	return mode !== 'assault' || team === defender
}

/**
 * An assault's attack comes back at its camp, not at its start: `RESERVES.assault.camp` of the way from the start to
 * the defenders' base, or the first open ground back toward the start from there. The same on every machine of an
 * online battle (no roll in it).
 */
export function assaultCamp(terrain: Terrain): Pt {
	const from = terrain.homes[1 - terrain.defender]
	const to = terrain.homes[terrain.defender]
	const share = RESERVES.assault.camp ?? 0
	for (let k = share; k > 0; k -= 0.04) {
		const x = from.x + (to.x - from.x) * k
		const z = from.z + (to.z - from.z) * k
		if (terrain.passable(x, z) && terrain.waterDepth(x, z) <= 0 && !terrain.deckAt(x, z)) return { x, z }
	}
	return { x: from.x, z: from.z }
}

/**
 * `team`'s base, if it has one in this mode and still holds it; null otherwise (a skirmish, an encounter, an
 * assault's attack, a frontline's lost base).
 */
export function heldBase(terrain: Terrain, team: 0 | 1, zones: readonly CaptureZone[]): Pt | null {
	if (!hasBase(terrain.mode, team, terrain.defender)) return null
	const home = zones.find((z) => z.home === team)
	return home && home.owner !== team ? null : terrain.bases[team]
}

/**
 * A place of `team` is closed while an enemy is inside its circle (a base's without a zone: `CAPTURE.radius`), and while the enemy's capture of it (`zone`) is
 * past half: the owner's flag is down and the taker's is going up. An enemy outside the circle closes nothing.
 */
export function closedTo(team: 0 | 1, at: Pt, zone: CaptureZone | null, tanks: readonly Tank[]): boolean {
	if (zone?.capturing === 1 - team && zone.points >= CAPTURE.points / 2) return true
	const r = zone?.radius ?? CAPTURE.radius
	return tanks.some((o) => o.alive && o.team !== team && near(o.pos, at) < r)
}

/**
 * The places `team` may come back at, open or closed: its base (or start), unless the base is a circle the enemy
 * has taken, and in a `RETURNS.pointSpawn` mode every other circle it holds. Empty: the side has nowhere at all.
 */
export function placesOf(
	mode: BattleMode,
	team: 0 | 1,
	defender: 0 | 1,
	base: Pt,
	zones: readonly CaptureZone[],
	tanks: readonly Tank[],
): SpawnOption[] {
	const home = zones.find((z) => z.home === team) ?? null
	const out: SpawnOption[] = []
	if (!home || home.owner === team) {
		const start = !hasBase(mode, team, defender)
		const open = start || !closedTo(team, base, home, tanks)
		out.push({ zone: null, x: base.x, z: base.z, label: home?.label ?? '', open, start })
	}
	if (RETURNS.pointSpawn.includes(mode)) {
		for (const z of zones) {
			if (z.owner !== team || z === home || z.locked) continue
			out.push({ zone: z, x: z.x, z: z.z, label: z.label, open: !closedTo(team, z, z, tanks) })
		}
	}
	return out
}

/**
 * The reserves of a mode with returns, and the tanks waiting to come back. A lost tank costs its side `lossCost` by
 * its rating (`lossOf`); the side holding fewer circles loses `bleed` a second for every one of the difference
 * (`RESERVES`).
 */
export class Reserves {
	readonly reserves: [number, number]
	readonly full: readonly [number, number]
	/** Knocked-out tanks, back in waves (`RETURNS.wave`; an assault's attack and defence each have their own). */
	private readonly waves: Waves
	/** The point the player asked to come back on (none: the base). */
	private readonly picks = new Map<Tank, CaptureZone>()

	constructor(
		private readonly mode: ReservesMode,
		private readonly defender: 0 | 1,
	) {
		const c = RESERVES[mode]
		const of = (team: 0 | 1) => (mode === 'assault' && team === defender ? (c.defence ?? c.reserves) : c.reserves)
		this.full = [of(0), of(1)]
		this.reserves = [of(0), of(1)]
		const own = c.wave
		this.waves = new Waves((team) => (own ? (team === defender ? own.defence : own.attack) : RETURNS.wave))
	}

	/** Advance the reserves and the waits; returns the tanks whose wave has come (the game puts them back if it can). */
	update(dt: number, tanks: readonly Tank[], capture: Capture): Tank[] {
		const back = this.waves.update(dt, tanks, (t) =>
			this.lose(t.team, lossOf(t, tanks, RESERVES[this.mode].lossCost)),
		)
		const lead = capture.held(0) - capture.held(1)
		const bleed = RESERVES[this.mode].bleed
		if (lead !== 0 && bleed > 0) this.lose(lead > 0 ? 1 : 0, Math.abs(lead) * bleed * dt)
		return back
	}

	/** The places of `team`, open or closed (`placesOf`). */
	places(team: 0 | 1, base: Pt, zones: readonly CaptureZone[], tanks: readonly Tank[]): SpawnOption[] {
		return placesOf(this.mode, team, this.defender, base, zones, tanks)
	}

	/** What the waiting player sees and picks from; null while the tank is in the battle. */
	ticket(t: Tank, base: Pt, zones: readonly CaptureZone[], tanks: readonly Tank[]): RespawnTicket | null {
		const timer = this.waves.wait(t)
		if (timer === null) return null
		const places = this.places(t.team, base, zones, tanks)
		const home = zones.find((z) => z.home === t.team)
		const own = places.find((p) => p.zone === null)
		// The base (if it is still ours), then every point of the map, closed where it is not ours
		const options: SpawnOption[] = own ? [own] : []
		if (RETURNS.pointSpawn.includes(this.mode)) {
			for (const z of zones) {
				if (z === home || z.locked || (z.home !== null && z.owner !== t.team)) continue
				options.push(
					places.find((p) => p.zone === z) ?? { zone: z, x: z.x, z: z.z, label: z.label, open: false },
				)
			}
		}
		const pick = this.picks.get(t)
		const first = this.fallback(options, base)
		const picked = options.findIndex((o) => o.zone !== null && o.zone === pick && o.open)
		const baseOpen = !!own?.open
		// One place only, or the choice switched off while the base is open: nothing to choose
		const choice = options.length > 1 && (RETURNS.respawnChoice || !baseOpen)
		const choose = (i: number) => {
			const zone = options[i]?.open ? options[i].zone : undefined
			if (zone) this.picks.set(t, zone)
			else if (zone === null) this.picks.delete(t)
		}
		return {
			timer,
			options: choice ? options : [],
			chosen: Math.max(0, picked >= 0 ? picked : first),
			nowhere: first < 0,
			blocked: first < 0 && places.length > 0,
			choose,
		}
	}

	/** Without a pick of its own: the base if open, else the open place nearest it; −1 when none is open. */
	private fallback(options: readonly SpawnOption[], base: Pt): number {
		const own = options.findIndex((o) => o.zone === null && o.open)
		if (own >= 0) return own
		let best = -1
		options.forEach((o, i) => {
			if (o.open && (best < 0 || near(o, base) < near(options[best], base))) best = i
		})
		return best
	}

	/**
	 * Where `t` comes back: a circle, null for its base (or start), undefined when its side has no place open (it
	 * waits on). The player: the pick if it is still open, else the base, else the open place nearest it. A bot:
	 * artillery and scouts come back at the base (the rearmost open place without it); heavies, mediums and tank
	 * destroyers on an open place the enemy is heading for, if there is one, else, with some chance, on the open point
	 * nearest a circle their side does not hold when that is clearly nearer the fight than the base.
	 */
	spawnZone(
		t: Tank,
		base: Pt,
		zones: readonly CaptureZone[],
		tanks: readonly Tank[],
	): CaptureZone | null | undefined {
		const open = this.places(t.team, base, zones, tanks).filter((p) => p.open)
		if (!open.length) return undefined
		const pick = this.picks.get(t)
		this.picks.delete(t)
		const own = open.find((p) => p.zone === null)
		const nearest = (to: (p: Pt) => number) => open.reduce((a, b) => (to(b) < to(a) ? b : a)).zone
		if (t.isPlayer) {
			if (pick && open.some((p) => p.zone === pick) && RETURNS.respawnChoice) return pick
			return own ? null : nearest((p) => near(p, base))
		}
		if (t.def.role === 'spg' || t.def.role === 'light') return own ? null : nearest((p) => near(p, base))
		// A place of ours the enemy is coming for: its tanks close to it, or its capture begun
		const foes = tanks.filter((o) => o.alive && o.team !== t.team)
		const threat = (p: SpawnOption) =>
			foes.filter((o) => near(o.pos, p) < RETURNS.threatRange).length +
			(p.zone?.capturing === 1 - t.team && p.zone.points > 0 ? 1 : 0)
		const threatened = open.filter((p) => threat(p) > 0)
		if (threatened.length) return threatened.reduce((a, b) => (threat(b) > threat(a) ? b : a)).zone
		const wanted = zones.filter((z) => z.owner !== t.team && !z.locked)
		const points = open.filter((p) => p.zone !== null)
		if (!own) return wanted.length ? nearest(toFight(wanted)) : nearest((p) => near(p, base))
		if (!RETURNS.respawnChoice || !wanted.length || !points.length) return null
		if (Math.random() > RETURNS.botSpawnForward) return null
		const fight = toFight(wanted)
		const best = points.reduce((a, b) => (fight(b) < fight(a) ? b : a))
		return fight(best) < fight(base) * RETURNS.botSpawnGain ? best.zone : null
	}

	/** An online battle: the server's count of `t`'s wait (null: the tank is in the battle). */
	setWait(t: Tank, left: number | null) {
		this.waves.setWait(t, left)
	}

	/** `t` is back in the battle: its wait is over. */
	returned(t: Tank) {
		this.waves.returned(t)
	}

	private lose(team: 0 | 1, points: number) {
		this.reserves[team] = Math.max(0, this.reserves[team] - points)
	}
}

/** Distance from a place to the nearest of the circles a side wants. */
const toFight = (wanted: readonly Pt[]) => (p: Pt) => Math.min(...wanted.map((z) => near(p, z)))
