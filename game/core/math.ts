import * as THREE from 'three'

/** World axes (shared, never mutate). */
export const AXIS_X = new THREE.Vector3(1, 0, 0)
export const AXIS_Y = new THREE.Vector3(0, 1, 0)
export const AXIS_Z = new THREE.Vector3(0, 0, 1)
export const UNIT_SCALE = new THREE.Vector3(1, 1, 1)
export const IDENTITY = new THREE.Matrix4()

/** Degrees per radian, rounded the way the gameplay numbers were tuned (57.3). */
export const RAD_TO_DEG = 57.3

/** Angle wrapped into (−π, π]. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Distance on the ground plane. */
export const distXZ = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

/** Standard normal sample (Box–Muller). */
export function gaussian(): number {
	let u = 0
	let v = 0
	while (!u) u = Math.random()
	while (!v) v = Math.random()
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** One of `list` at random (`list` must not be empty). */
export const pickOne = <T>(list: readonly T[], rnd: () => number = Math.random): T =>
	list[Math.floor(rnd() * list.length)]

/**
 * A shuffled copy (Fisher–Yates). Sorting by a random comparator is biased and depends on the engine's sort, so the
 * same seed would give different results in different browsers.
 */
export function shuffled<T>(list: readonly T[], rnd: () => number = Math.random): T[] {
	const out = [...list]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/** Uniform in (−k/2, k/2). */
export const jitter = (k: number) => (Math.random() - 0.5) * k
