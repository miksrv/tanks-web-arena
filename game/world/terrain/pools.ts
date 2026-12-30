import * as THREE from 'three'
import type { Simplex2D } from '../../core/noise'
import { WATER_LEVEL, type Patch } from './types'

// The standing water of a map: what a lake and a bog make of the ground around them.

const { smoothstep } = THREE.MathUtils

/** Normalised distance to a lake's or a bog's centre (1 = its noisy shoreline radius); `i`: its number, for a shore of its own. */
export function poolDist(noise: Simplex2D, l: Patch, i: number, x: number, z: number): number {
	const dist = Math.hypot(x - l.x, z - l.z)
	if (dist > l.r * 2.9) return Infinity
	return dist / (l.r * (1 + 0.25 * noise.noise(x * 0.02 + i * 13, z * 0.02 - i * 7)))
}

/**
 * Lakes: a bowl with a noisy shoreline. The land around is held near the water level and only climbs back to the
 * natural ground beyond 1.5 r, so the shore itself is a gentle ramp.
 */
export function withLake(noise: Simplex2D, h: number, l: Patch, i: number, x: number, z: number): number {
	const d = poolDist(noise, l, i, x, z)
	if (d >= 2.8) return h
	const bed = WATER_LEVEL - 3.5 + 0.4 * noise.noise(x * 0.1, z * 0.1)
	const basin = Math.min(h, WATER_LEVEL + 4)
	const rim = basin + (h - basin) * smoothstep(d, 1.4, 2.8)
	const k = smoothstep(d, 0.35, 1.5)
	return d < 0.35 ? bed : bed + (Math.max(rim, bed + 1) - bed) * k
}

/**
 * Bogs: a shallow pool (0.5–1 m of water, passable but slow) with the ground around held just above the water,
 * so a marsh rather than a bowl.
 */
export function withBog(noise: Simplex2D, h: number, l: Patch, i: number, x: number, z: number): number {
	const d = poolDist(noise, l, i + 40, x, z)
	if (d >= 2.4) return h
	const bed = WATER_LEVEL - 0.75 + 0.25 * noise.noise(x * 0.15, z * 0.15)
	const basin = Math.min(h, WATER_LEVEL + 1.5)
	const rim = basin + (h - basin) * smoothstep(d, 1.2, 2.4)
	return bed + (Math.max(rim, bed + 0.3) - bed) * smoothstep(d, 0.6, 1.25)
}
