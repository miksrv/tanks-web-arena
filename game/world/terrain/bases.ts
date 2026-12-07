import { BREAKTHROUGH, STATION, WORLD_HALF, type BattleMode } from '../../config'
import type { LayoutAxis, Point, Rnd } from './types'

/**
 * The direction from the USSR's base to Germany's, rad, from a roll 0…1: any in most modes. A breakthrough runs from
 * one corner of the map to the opposite one: the longest line there is, for its sectors to lie far apart.
 */
export function axisAngle(roll: number, mode: BattleMode): number {
	if (mode !== 'breakthrough') return roll * Math.PI * 2
	return Math.PI / 4 + Math.floor(roll * 4) * (Math.PI / 2)
}

/**
 * Both bases: [0] the USSR's, [1] Germany's, either side of the middle along the axis and a little across it. Returns
 * a copy of them that nothing moves (a breakthrough's front moves `bases`).
 */
export function placeBases(bases: Point[], axis: LayoutAxis, rnd: Rnd, mode: BattleMode): Point[] {
	const corner = mode === 'breakthrough'
	// Along a diagonal the corner is √2 farther than the edge
	const span = corner ? (WORLD_HALF - BREAKTHROUGH.cornerInset) * Math.SQRT2 : WORLD_HALF - 130
	const { dx, dz, px, pz } = axis
	for (const s of [-1, 1]) {
		const v = (rnd() - 0.5) * (corner ? BREAKTHROUGH.baseShift : 160)
		bases.push({ x: s * span * dx + v * px, z: s * span * dz + v * pz })
	}
	return bases.map((b) => ({ ...b }))
}

/** A place a supply station stands (`depotSites`). */
export interface Depot {
	x: number
	z: number
	/** The centre of the circle it stands by. */
	at: Point
	/** The side of the base it stands at; −1 by a neutral point. */
	team: 0 | 1 | -1
}

/**
 * Where the supply stations of a battle may stand, fixed by the map: one by each base as made (off to the side of
 * its formation, toward neither base) and one on each neutral point's pad beside the flag. A battle puts at most one
 * station on each of them (`Stations`).
 */
export function depotSites(bases: readonly Point[], neutrals: readonly Point[], axis: LayoutAxis, mode: BattleMode) {
	if (mode === 'skirmish') return []
	const { px, pz } = axis
	const site = (c: Point, team: 0 | 1 | -1): Depot => {
		const k = team === -1 ? STATION.offset.point : STATION.offset.base
		const side = team === 1 ? -1 : 1
		return { x: c.x + px * k * side, z: c.z + pz * k * side, at: { x: c.x, z: c.z }, team }
	}
	return [...bases.map((b, i) => site(b, i as 0 | 1)), ...neutrals.map((n) => site(n, -1))]
}
