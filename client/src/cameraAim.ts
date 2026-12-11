import type * as THREE from 'three'
import { hitBoxes } from '@game/combat/armor'
import type { Tank, WorldRefs } from '@game/tank/tank'

/**
 * The reticle's ray from the camera at `o` along `d`, up to `maxD` m: the first tank box, building or ground along it.
 * Its end goes into `out`; returns the tank it met (null: a building, the ground or nothing). `self` is not met.
 */
export function castAim(
	o: THREE.Vector3,
	d: THREE.Vector3,
	maxD: number,
	w: WorldRefs,
	self: Tank,
	out: THREE.Vector3,
): Tank | null {
	let bestT = maxD
	let aimed: Tank | null = null
	const ex = o.x + d.x * maxD
	const ey = o.y + d.y * maxD
	const ez = o.z + d.z * maxD
	for (const t of w.tanks) {
		if (t === self || !t.view.group.visible || !t.nearSegment(o.x, o.z, ex, ez, true)) continue
		const h = hitBoxes(t, o.x, o.y, o.z, ex, ey, ez)
		if (h && h.t * maxD < bestT) {
			bestT = h.t * maxD
			aimed = t
		}
	}
	const tb = w.buildings.raySegment(o.x, o.y, o.z, ex, ey, ez)
	if (tb >= 0 && tb * maxD < bestT) {
		bestT = tb * maxD
		aimed = null
	}
	// Ground: coarse march then refine
	let prev = 0
	for (let s = 2; s < bestT; s += s < 60 ? 2 : 6) {
		const x = o.x + d.x * s
		const y = o.y + d.y * s
		const z = o.z + d.z * s
		if (y < w.terrain.height(x, z)) {
			let lo = prev
			let hi = s
			for (let i = 0; i < 6; i++) {
				const m = (lo + hi) / 2
				if (o.y + d.y * m < w.terrain.height(o.x + d.x * m, o.z + d.z * m)) hi = m
				else lo = m
			}
			bestT = hi
			aimed = null
			break
		}
		prev = s
	}
	out.set(o.x + d.x * bestT, o.y + d.y * bestT, o.z + d.z * bestT)
	return aimed
}

/** The living, visible tank whose hull stands at `p` (the artillery view's aim point), if any. */
export function tankAt(p: THREE.Vector3, w: WorldRefs): Tank | null {
	for (const t of w.tanks) if (t.alive && t.view.group.visible && t.hullBox.contains(p.x, p.z, 1.5)) return t
	return null
}
