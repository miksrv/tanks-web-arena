import { BREAKTHROUGH, CAPTURE, ENCOUNTER, FRONTLINE, POINTS, type BattleMode } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import { frontLine } from './breakthrough'

/**
 * A base circle. `owner` is the side whose base it is (−1: neutral, either side may take it). The capture points
 * belong to the capturing side: they stay when its tanks leave the circle or are hit; they go back while the other
 * side outweighs the capturers in the circle, and are lost at once when it stands there with none of them left.
 */
export interface CaptureZone {
	x: number
	z: number
	owner: 0 | 1 | -1
	/** 0…CAPTURE.points. */
	points: number
	/** The side taking it right now, or null. */
	capturing: 0 | 1 | null
	/** Capturers in the circle, as heavy as the other side there (ratings summed): the capture stands still. */
	contested: boolean
	/** The side whose base this is (in a frontline it changes hands like any point), null for a point. */
	home: 0 | 1 | null
	/** A point (neither side's base): a frontline's middle ones, the encounter's, a breakthrough's sectors. */
	point: boolean
	/** m: a base's circle `CAPTURE.radius`, a point's larger one on natural ground `POINTS.radius`. */
	radius: number
	/**
	 * A base nobody can take («Рубеж», Line): it is also `locked`, has no letter, and is shown on neither the strip at
	 * the top nor the minimap as a circle to take; it still restocks its side and is closed to it while an enemy is in it.
	 */
	fixed: boolean
	/** The circle's letter: «A» is the USSR's base (or the only circle), the last one Germany's; '' for a fixed base. */
	label: string
	/** Capture points per second per tank of superiority (in tanks of the battle's average rating). */
	rate: number
	/** Breakthrough: not fought over now (a sector already taken, or one the front has not reached): nobody takes it. */
	locked: boolean
}

/** The base circles of a map for its battle mode. */
export function zonesFor(t: Terrain, mode: BattleMode): CaptureZone[] {
	const zone = (x: number, z: number, owner: CaptureZone['owner'], more: Partial<CaptureZone> = {}): CaptureZone => ({
		x,
		z,
		owner,
		points: 0,
		capturing: null,
		contested: false,
		home: null,
		point: false,
		fixed: false,
		label: '',
		rate: CAPTURE.rate,
		locked: false,
		...more,
		radius: more.point ? POINTS.radius : CAPTURE.radius,
	})
	return lettered(circles(t, mode, zone))
}

function circles(
	t: Terrain,
	mode: BattleMode,
	zone: (x: number, z: number, owner: CaptureZone['owner'], more?: Partial<CaptureZone>) => CaptureZone,
): CaptureZone[] {
	if (mode === 'frontline') {
		const { captureRate, baseCaptureRate } = FRONTLINE
		return [
			...t.bases.map((b, i) => zone(b.x, b.z, i as 0 | 1, { home: i as 0 | 1, rate: baseCaptureRate })),
			...t.neutrals.map((n) => zone(n.x, n.z, -1, { point: true, rate: captureRate })),
		]
	}
	if (mode === 'breakthrough') {
		// The sector points in the order of the attack, the defenders' at the start; only the first is fought over
		const rate = BREAKTHROUGH.captureRate
		return frontLine(t).sectors.map((p, i) => zone(p.x, p.z, t.defender, { point: true, rate, locked: i > 0 }))
	}
	const n = t.neutrals[0]
	if (mode === 'encounter' && n) return [zone(n.x, n.z, -1, { point: true, rate: ENCOUNTER.captureRate })]
	if (mode === 'assault') {
		const b = t.bases[t.defender]
		return [zone(b.x, b.z, t.defender, { home: t.defender })]
	}
	if (mode === 'skirmish') return []
	return t.bases.map((b, i) => zone(b.x, b.z, i as 0 | 1, { home: i as 0 | 1, fixed: true, locked: true }))
}

/**
 * Letters the circles from the USSR's side to Germany's: its base (if it is a circle of this battle), the neutral
 * ones in their order, the other base (a breakthrough's, all points, in the order of the attack). The list keeps its
 * order.
 */
function lettered(zones: CaptureZone[]): CaptureZone[] {
	const side = (z: CaptureZone) => (z.home ?? z.owner) as number
	const rank = (z: CaptureZone) => (z.point || side(z) === -1 ? 0 : side(z) === 0 ? -1 : 1)
	const order = [...zones].filter((z) => !z.fixed).sort((a, b) => rank(a) - rank(b))
	order.forEach((z, i) => (z.label = CAPTURE.letters[i] ?? ''))
	return zones
}

/**
 * A circle `team` holds quietly in the field: nobody is taking it, and it is not its own base (a point, or the enemy
 * base it took; the own base is `heldBase`).
 */
export const holdsQuietly = (z: CaptureZone, team: 0 | 1) =>
	z.owner === team && !z.locked && z.capturing === null && z.home !== team

/** Can `team` take this circle? */
export const capturableBy = (z: CaptureZone, team: 0 | 1) => !z.locked && (z.owner === -1 || z.owner !== team)

/**
 * The circles the minimap shows: all of them, but in a breakthrough (some circles `locked` and not `fixed`, the list
 * in the order of the attack) only the sector fought over and the next one.
 */
export function mapZones(zones: readonly CaptureZone[]): readonly CaptureZone[] {
	if (!zones.some((z) => z.locked && !z.fixed)) return zones
	const k = zones.findIndex((z) => !z.locked)
	return k < 0 ? [] : zones.slice(k, k + 2)
}

export const inZone = (z: CaptureZone, x: number, zz: number) => Math.hypot(x - z.x, zz - z.z) < z.radius

/** The rating of an average tank of this battle (both sides): the unit a capture and a loss are weighed in. */
export function averageRating(tanks: readonly Tank[]): number {
	return tanks.length ? tanks.reduce((s, t) => s + t.def.rating, 0) / tanks.length : 1
}

/**
 * Base capture for one battle. Each side's weight in a circle is the sum of its tanks' ratings. The capturers
 * outweighing the other side add points at the zone's rate per tank of the difference (counted in tanks of the
 * battle's average rating, up to `maxTanks`); the other side outweighing them, with capturers still in the circle,
 * takes points off at the same rate; equal weights freeze the capture; the other side alone in the circle knocks it
 * down to zero at once. The side that completes a capture wins — or, with `changeHands` (a frontline, an encounter,
 * a breakthrough), becomes the circle's owner, and the other side may take it back.
 */
export class Capture {
	/** A capture was knocked down to zero by `by` standing in the circle (who earns the defence points). */
	onReset?: (zone: CaptureZone, by: Tank, points: number) => void
	/** A circle changed hands (`changeHands` only). */
	onTaken?: (zone: CaptureZone, by: 0 | 1) => void
	/** Points the other side has taken off a capture under way while outweighing it, for the knock-down's message. */
	private readonly pushedBack = new Map<CaptureZone, number>()

	constructor(
		readonly zones: CaptureZone[],
		private readonly changeHands = false,
	) {}

	/** Advance every circle; returns the side that has just captured one, −1 if both did in the same frame, else null. */
	update(dt: number, tanks: Tank[]): 0 | 1 | -1 | null {
		let won: 0 | 1 | -1 | null = null
		// The weight of an average tank of this battle: the unit of superiority
		const unit = averageRating(tanks)
		for (const t of tanks) t.circle = null
		for (const z of this.zones) {
			if (z.locked) continue
			const side = this.updateZone(z, dt, tanks, unit)
			if (side === null) continue
			for (const t of tanks) if (t.alive && t.team === side && inZone(z, t.pos.x, t.pos.z)) t.stats.taken++
			if (this.changeHands) {
				z.owner = side
				z.points = 0
				z.capturing = null
				z.contested = false
				this.pushedBack.delete(z)
				this.onTaken?.(z, side)
			} else won = won === null || won === side ? side : -1
		}
		return won
	}

	/** Circles `team` holds. */
	held(team: 0 | 1): number {
		return this.zones.filter((z) => z.owner === team).length
	}

	private updateZone(z: CaptureZone, dt: number, tanks: Tank[], unit: number): 0 | 1 | null {
		const inside = tanks.filter((t) => t.alive && inZone(z, t.pos.x, t.pos.z))
		const weight = [0, 0]
		for (const t of inside) {
			weight[t.team] += t.def.rating
			t.circle = z.owner
		}
		z.capturing ??= challenger(z, weight)
		z.contested = false
		const side = z.capturing
		if (side === null) return null
		const ours = inside.filter((t) => t.team === side)
		const theirs = inside.filter((t) => t.team !== side)
		const lead = (weight[side] - weight[1 - side]) / unit
		const step = z.rate * dt * Math.min(Math.abs(lead), CAPTURE.maxTanks)
		if (lead > 0) {
			z.points = Math.min(CAPTURE.points, z.points + step)
			for (const t of ours) t.stats.capture += step / ours.length
			this.pushedBack.delete(z) // what was pushed back is being made up: a later knock-down counts from here
		} else if (ours.length && lead < 0) {
			// The other side outweighs the capturers: the capture goes back, the heavier side shares the credit
			const lost = Math.min(z.points, step)
			z.points -= lost
			for (const t of theirs) t.stats.defense += lost / theirs.length
			const pushed = (this.pushedBack.get(z) ?? 0) + lost
			this.pushedBack.set(z, pushed)
			if (z.points <= 0) {
				// Nothing left to take off: a neutral circle is free for the heavier side to take; in an owned one the
				// lighter enemy still stands, so the circle is disputed (no resupply there, the HUD shows it)
				if (pushed > 0 || z.owner === -1) this.knockDown(z, theirs, pushed)
				else z.contested = true
			}
		} else if (ours.length) z.contested = true
		else if (theirs.length) {
			// Only the other side in the circle: the capture is knocked down, the defenders share the credit
			const lost = z.points
			for (const t of theirs) t.stats.defense += lost / theirs.length
			this.knockDown(z, theirs, lost + (this.pushedBack.get(z) ?? 0))
		}
		return z.points >= CAPTURE.points ? side : null
	}

	/** The capture is down to zero: nobody is taking the circle; `total` is what the defenders took off it. */
	private knockDown(z: CaptureZone, by: Tank[], total: number) {
		z.points = 0
		z.capturing = null
		this.pushedBack.delete(z)
		if (total > 0) for (const t of by) this.onReset?.(z, t, total / by.length)
	}
}

/** Who starts taking a circle nobody is taking: the enemy of its owner if in it; in a neutral one, the heavier side there. */
function challenger(z: CaptureZone, weight: number[]): 0 | 1 | null {
	if (z.owner !== -1) return weight[1 - z.owner] > 0 ? ((1 - z.owner) as 0 | 1) : null
	return weight[0] > weight[1] ? 0 : weight[1] > weight[0] ? 1 : null
}
