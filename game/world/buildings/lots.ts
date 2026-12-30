import { POINTS, STREETS } from '../../config'
import type { Lot, Terrain } from '../terrain'
import { footprintClear, nearRailway, type BuildContext } from './builder'

/**
 * On the square of a point in the town (its flag's pad), with `margin` m to spare: nothing is built there. The rest
 * of the point's circle is the town as it stands.
 */
export const inCircle = (t: Terrain, x: number, z: number, margin: number) =>
	t.neutrals.some((n) => Math.hypot(n.x - x, n.z - z) < POINTS.pad + margin)

/**
 * The middle of a building `w` m along the street and `d` m deep on a lot, a little back from the fronts' line, or null
 * where it does not fit: on a road, by the railway or the river, on the square, or within `gap` m of what stands there.
 */
export function onLot(ctx: BuildContext, lot: Lot, w: number, d: number, gap: number): [number, number] | null {
	const { t } = ctx
	const back = d / 2 + ctx.rnd() * STREETS.set
	const x = lot.x + lot.nx * back
	const z = lot.z + lot.nz * back
	const round = Math.hypot(w, d) / 2
	if (!footprintClear(t, x, z, w, d, -lot.along) || nearRailway(t, x, z, round + 5)) return null
	if (Math.abs(t.riverDist(x, z)) < t.riverWidth / 2 + round + 8) return null
	const c = Math.cos(lot.along)
	const s = Math.sin(lot.along)
	const onSquare = t.neutrals.some((n) => {
		const dx = n.x - x
		const dz = n.z - z
		const a = Math.max(0, Math.abs(dx * c + dz * s) - w / 2)
		const q = Math.max(0, Math.abs(dz * c - dx * s) - d / 2)
		return Math.hypot(a, q) < POINTS.pad + 1
	})
	if (onSquare) return null
	const taken = ctx.list.some(({ box }) => {
		const dx = box.x - x
		const dz = box.z - z
		if (Math.hypot(dx, dz) > 40) return false
		// The other box's half extents along the street and away from it (a box turns opposite to a heading)
		const turn = -box.rot - lot.along
		const [k, m] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
		return (
			Math.abs(dx * c + dz * s) < w / 2 + box.hw * k + box.hd * m + gap &&
			Math.abs(dz * c - dx * s) < d / 2 + box.hw * m + box.hd * k + gap
		)
	})
	return taken ? null : [x, z]
}
