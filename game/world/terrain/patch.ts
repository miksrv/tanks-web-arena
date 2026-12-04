import { PATCH_SHAPE } from '../../config'
import type { Patch } from './types'

/**
 * How far (x, z) is from the middle of a patch in units of its outline there: below 1 is inside. The outline is the
 * patch's circle squeezed along an axis of its own and pulled in by up to `wobble` of its radius by a few waves
 * round it, all from the patch's own place: a wood or a town is a long lobed blot, not a disc. It never reaches past
 * the circle, so whatever keeps clear of the circle keeps clear of the patch.
 */
export function patchReach(p: Patch, x: number, z: number, wobble: number): number {
	const dx = x - p.x
	const dz = z - p.z
	const round = Math.hypot(dx, dz)
	if (round >= p.r) return round / p.r
	const ph = p.x * 0.37 + p.z * 0.91
	const narrow = 1 - PATCH_SHAPE.squeeze * wobble * (0.5 + 0.5 * Math.sin(ph * 2.3))
	const c = Math.cos(ph)
	const s = Math.sin(ph)
	const d = Math.hypot(dx * c + dz * s, (dz * c - dx * s) / narrow)
	if (d < p.r * (1 - wobble)) return d / (p.r * (1 - wobble) || 1)
	const a = Math.atan2(dz, dx)
	let w = 0
	let total = 0
	for (const [n, k] of PATCH_SHAPE.waves) {
		w += k * Math.sin(a * n + ph * (n + 1))
		total += k
	}
	// The waves seldom all agree, so their sum is stretched to use the whole of the pull
	const pull = Math.min(1, Math.max(0, 0.5 + (w / total) * PATCH_SHAPE.gain))
	return d / (p.r * (1 - wobble * pull))
}

/** Inside a wood's outline. */
export const inWood = (p: Patch, x: number, z: number) => patchReach(p, x, z, PATCH_SHAPE.wood) < 1
/** Inside the ground of a village or a town. */
export const inPlace = (p: Patch, x: number, z: number) => patchReach(p, x, z, PATCH_SHAPE.place) < 1
/** Inside the trodden ground round a base or a neutral point: `r` is its circle. */
export const inYard = (at: { x: number; z: number }, r: number, x: number, z: number) =>
	patchReach({ x: at.x, z: at.z, r }, x, z, PATCH_SHAPE.yard) < 1
