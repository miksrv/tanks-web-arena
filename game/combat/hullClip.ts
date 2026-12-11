import type { Tank } from '../tank/tank'

/** m between the samples of a shell's path through the air inside the hull box, and how far past the segment it is followed. */
const CLIP_STEP = 0.06
const CLIP_PAST = 4
/** Slope of the hull's top line (m per m, falling toward the nose) from which it is a front plate, not a deck… */
const FRONT_SLOPE = 0.12
/** …and rising toward the nose from which it is the rear plate, not a deck sloping down to the tail. */
const REAR_SLOPE = 0.6

/**
 * The hull box is as high as the hull roof from end to end, but the hull is not: a low nose, a glacis, a stepped front
 * deck leave air inside it. A shell entering the box at `t` over the hull's top line (`TankView.hullTopAt`) flies on
 * through that air: to the plate it then meets (its parameter returned, the plate's normal in `n`: a glacis or a
 * superstructure's front plate counts as the front, a deck as the roof), or out of the box (−1). Armour is given
 * against a vertical plate, so a sloped front plate keeps the box's level normal. The path is followed a little past
 * the segment's end: the next segment would start inside the box and miss it.
 */
export function clipHull(
	tank: Tank,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number,
	t: number,
	n: { x: number; y: number; z: number },
): number {
	const view = tank.view
	if (!view.silhouette.tops) return t
	const box = tank.hullBox
	const p = tank.pos
	const dx = bx - ax
	const dy = by - ay
	const dz = bz - az
	const len = Math.hypot(dx, dy, dz) || 1
	// Height of the path over the hull's top line at parameter s (negative: inside the hull), or NaN out of the box
	const over = (s: number) => {
		const x = ax + dx * s
		const z = az + dz * s
		const y = ay + dy * s
		if (y < box.y0 - 0.01 || !box.contains(x, z, 0.01)) return NaN
		return y - p.y - view.hullTopAt((x - p.x) * tank.fx + (z - p.z) * tank.fz)
	}
	if (!(over(t) > 0.01)) return t
	const step = CLIP_STEP / len
	let lo = t
	for (let s = t + step; s <= 1 + CLIP_PAST / len; s += step) {
		const o = over(s)
		if (Number.isNaN(o)) return -1
		if (o > 0) {
			lo = s
			continue
		}
		let hi = s
		for (let i = 0; i < 4; i++) {
			const m = (lo + hi) / 2
			if (over(m) > 0) lo = m
			else hi = m
		}
		// Which plate: by the slope of the top line there, unless the shell comes down on it from above
		const z = (ax + dx * hi - p.x) * tank.fx + (az + dz * hi - p.z) * tank.fz
		const slope = (view.hullTopAt(z + 0.08) - view.hullTopAt(z - 0.08)) / 0.16
		const dir = dy / len > -0.7 ? (slope < -FRONT_SLOPE ? 1 : slope > REAR_SLOPE ? -1 : 0) : 0
		n.x = dir * tank.fx
		n.y = dir ? 0 : 1
		n.z = dir * tank.fz
		return hi
	}
	return -1
}
