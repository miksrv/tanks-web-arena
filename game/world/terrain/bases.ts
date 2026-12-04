import { BREAKTHROUGH, WORLD_HALF, type BattleMode } from '../../config'
import type { LayoutAxis, Point, Rnd } from './types'

/**
 * The direction from the USSR's base to Germany's, rad, from a roll 0…1: any in most modes. A breakthrough runs from
 * one corner of the map to the opposite one: the longest line there is, for its sectors to lie far apart.
 */
export function axisAngle(roll: number, mode: BattleMode): number {
	if (mode !== 'breakthrough') return roll * Math.PI * 2
	return Math.PI / 4 + Math.floor(roll * 4) * (Math.PI / 2)
}

/** Both bases: [0] the USSR's, [1] Germany's, either side of the middle along the axis and a little across it. */
export function placeBases(bases: Point[], axis: LayoutAxis, rnd: Rnd, mode: BattleMode) {
	const corner = mode === 'breakthrough'
	// Along a diagonal the corner is √2 farther than the edge
	const span = corner ? (WORLD_HALF - BREAKTHROUGH.cornerInset) * Math.SQRT2 : WORLD_HALF - 130
	const { dx, dz, px, pz } = axis
	for (const s of [-1, 1]) {
		const v = (rnd() - 0.5) * (corner ? BREAKTHROUGH.baseShift : 160)
		bases.push({ x: s * span * dx + v * px, z: s * span * dz + v * pz })
	}
}
