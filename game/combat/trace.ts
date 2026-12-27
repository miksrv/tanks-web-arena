import type * as THREE from 'three'
import { hitBoxes } from './armor'
import type { Tank, WorldRefs } from '../tank/tank'

/**
 * Where a shell fired right now would land: the parabola from `origin` along `dir` at `speed` under `gravity`,
 * marched in short segments against tanks (other than `self`), buildings and the ground. Writes the end point
 * to `out` and returns the tank that would be struck, if any. With `from` (the gun's pivot), a tank between it and
 * the muzzle counts too (as for a live shell, walls and the ground there do not). Used by the dispersion circle of the HUD, not by live shells.
 */
export function traceShot(
	w: WorldRefs,
	origin: THREE.Vector3,
	dir: THREE.Vector3,
	speed: number,
	gravity: number,
	maxTime: number,
	self: Tank | null,
	out: THREE.Vector3,
	from: THREE.Vector3 = origin,
): Tank | null {
	const step = Math.max(0.004, 7 / speed) // ≈ 7 m per segment
	if (from !== origin) {
		let first = 2
		let struck: Tank | null = null
		for (const tk of w.tanks) {
			if (tk === self || !tk.view.group.visible || !tk.nearSegment(from.x, from.z, origin.x, origin.z, true))
				continue
			const h = hitBoxes(tk, from.x, from.y, from.z, origin.x, origin.y, origin.z)
			if (h && h.t < first) {
				first = h.t
				struck = tk
			}
		}
		if (struck) {
			out.lerpVectors(from, origin, first)
			return struck
		}
	}
	let ax = origin.x
	let ay = origin.y
	let az = origin.z
	let t = 0
	const vx = dir.x * speed
	const vz = dir.z * speed
	while (t < maxTime) {
		t += step
		const bx = origin.x + vx * t
		const by = origin.y + dir.y * speed * t - 0.5 * gravity * t * t
		const bz = origin.z + vz * t
		// The earliest contact of the segment, as for a live shell
		let first = 2
		let struck: Tank | null = null
		for (const tk of w.tanks) {
			if (tk === self || !tk.view.group.visible || !tk.nearSegment(ax, az, bx, bz, true)) continue
			const h = hitBoxes(tk, ax, ay, az, bx, by, bz)
			if (h && h.t < first) {
				first = h.t
				struck = tk
			}
		}
		const tb = w.buildings.raySegment(ax, ay, az, bx, by, bz)
		if (tb >= 0 && tb < first) {
			first = tb
			struck = null
		}
		if (by < w.terrain.height(bx, bz)) {
			// Refine the ground contact inside this segment
			let lo = 0
			let hi = 1
			for (let i = 0; i < 5; i++) {
				const m = (lo + hi) / 2
				const my = ay + (by - ay) * m
				if (my < w.terrain.height(ax + (bx - ax) * m, az + (bz - az) * m)) hi = m
				else lo = m
			}
			if (hi < first) {
				first = hi
				struck = null
			}
		}
		if (first <= 1) {
			out.set(ax + (bx - ax) * first, ay + (by - ay) * first, az + (bz - az) * first)
			return struck
		}
		ax = bx
		ay = by
		az = bz
	}
	out.set(ax, ay, az)
	return null
}
