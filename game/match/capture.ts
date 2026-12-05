import { BREAKTHROUGH, CAPTURE, ENCOUNTER, FRONTLINE, type BattleMode } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'

/**
 * A base circle. `owner` is the side whose base it is (−1: neutral, either side may take it). The capture points
 * belong to the capturing side: they stay when its tanks leave the circle or are hit, and are lost only when the
 * other side stands in the circle with none of the capturers left in it.
 */
export interface CaptureZone {
	x: number
	z: number
	owner: 0 | 1 | -1
	/** 0…CAPTURE.points. */
	points: number
	/** The side taking it right now, or null. */
	capturing: 0 | 1 | null
	/** Capturers in the circle, but no more of them than of the other side: the capture stands still. */
	contested: boolean
	/** The side whose base this is (in a frontline it changes hands like any point), null for a point. */
	home: 0 | 1 | null
	/** A point (neither side's base): a frontline's middle ones, the encounter's, a breakthrough's sectors. */
	point: boolean
	/**
	 * A base nobody can take («Рубеж», Line): it is also `locked`, has no letter, and is shown on neither the strip at
	 * the top nor the minimap as a circle to take; it still restocks its side and is closed to it while an enemy is in it.
	 */
	fixed: boolean
	/** The circle's letter: «A» is the USSR's base (or the only circle), the last one Germany's; '' for a fixed base. */
	label: string
	/** Capture points per second per tank. */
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
		// The sector points, the defenders' at the start; only the one nearest the attackers is fought over
		const first = t.defender === 1 ? 0 : t.neutrals.length - 1
		const rate = BREAKTHROUGH.captureRate
		return t.neutrals.map((p, i) => zone(p.x, p.z, t.defender, { point: true, rate, locked: i !== first }))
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
 * ones in their order, the other base. The list keeps its order.
 */
function lettered(zones: CaptureZone[]): CaptureZone[] {
	const side = (z: CaptureZone) => (z.home ?? z.owner) as number
	const rank = (z: CaptureZone) => (z.point || side(z) === -1 ? 0 : side(z) === 0 ? -1 : 1)
	const order = [...zones].filter((z) => !z.fixed).sort((a, b) => rank(a) - rank(b))
	order.forEach((z, i) => (z.label = CAPTURE.letters[i] ?? ''))
	return zones
}

/**
 * Does a circle restock `team` in the field: one it holds that nobody is taking, other than its own base (a point,
 * or the enemy base it took; the own base restocks as the base, `restockBase`)?
 */
export const restocksAt = (z: CaptureZone, team: 0 | 1) =>
	z.owner === team && !z.locked && z.capturing === null && z.home !== team

/** Can `team` take this circle? */
export const capturableBy = (z: CaptureZone, team: 0 | 1) => !z.locked && (z.owner === -1 || z.owner !== team)

export const inZone = (z: CaptureZone, x: number, zz: number) => Math.hypot(x - z.x, zz - z.z) < CAPTURE.radius

/**
 * Base capture for one battle. Capturers outnumbering the other side in the circle add points at the zone's rate per
 * tank of the difference (up to `maxTanks`); with as many or more of the other side the capture stands still; the
 * other side alone in the circle knocks it down to zero. The side that completes a capture wins — or, with
 * `changeHands` (a frontline, an encounter, a breakthrough), becomes the circle's owner, and the other side may take
 * it back.
 */
export class Capture {
	/** A capture was knocked down by `by` standing in the circle (who earns the defence points). */
	onReset?: (zone: CaptureZone, by: Tank, points: number) => void
	/** A circle changed hands (`changeHands` only). */
	onTaken?: (zone: CaptureZone, by: 0 | 1) => void

	constructor(
		readonly zones: CaptureZone[],
		private readonly changeHands = false,
	) {}

	/** Advance every circle; returns the side that has just captured one, −1 if both did in the same frame, else null. */
	update(dt: number, tanks: Tank[]): 0 | 1 | -1 | null {
		let won: 0 | 1 | -1 | null = null
		for (const z of this.zones) {
			if (z.locked) continue
			const side = this.updateZone(z, dt, tanks)
			if (side === null) continue
			if (this.changeHands) {
				z.owner = side
				z.points = 0
				z.capturing = null
				z.contested = false
				this.onTaken?.(z, side)
			} else won = won === null || won === side ? side : -1
		}
		return won
	}

	/** Circles `team` holds. */
	held(team: 0 | 1): number {
		return this.zones.filter((z) => z.owner === team).length
	}

	private updateZone(z: CaptureZone, dt: number, tanks: Tank[]): 0 | 1 | null {
		const inside = tanks.filter((t) => t.alive && inZone(z, t.pos.x, t.pos.z))
		const count = [0, 0]
		for (const t of inside) count[t.team]++
		z.capturing ??= challenger(z, count)
		z.contested = false
		const side = z.capturing
		if (side === null) return null
		const attackers = count[side]
		const defenders = count[1 - side]
		if (attackers > defenders) {
			const gain = z.rate * dt * Math.min(attackers - defenders, CAPTURE.maxTanks)
			z.points = Math.min(CAPTURE.points, z.points + gain)
			for (const t of inside) if (t.team === side) t.stats.capture += gain / attackers
		} else if (attackers > 0) z.contested = true
		else if (defenders > 0) {
			// Only the other side in the circle: the capture is knocked down, the defenders share the credit
			const lost = z.points
			z.points = 0
			z.capturing = null
			if (lost > 0) {
				for (const t of inside) {
					t.stats.defense += lost / defenders
					this.onReset?.(z, t, lost / defenders)
				}
			}
		}
		return z.points >= CAPTURE.points ? side : null
	}
}

/** Who starts taking a circle nobody is taking: the enemy of its owner if in it; in a neutral one, the side with more tanks there. */
function challenger(z: CaptureZone, count: number[]): 0 | 1 | null {
	if (z.owner !== -1) return count[1 - z.owner] > 0 ? ((1 - z.owner) as 0 | 1) : null
	return count[0] > count[1] ? 0 : count[1] > count[0] ? 1 : null
}
