import * as THREE from 'three'
import { BASE_BANK, TERRAIN_GEN } from '../../config'
import type { Bunker, LayoutAxis, Point } from './types'

const { smoothstep, clamp } = THREE.MathUtils

/**
 * The bank before a base, as metres added to the ground at (x, z): a low earth arc between the base and the middle
 * of the map, open where the roads and the lanes leave (`route`: the distance to the nearest, asked only on the arc itself). It hides the tanks standing at the base from the far side of the map, and
 * a tank behind its crest is hull-down.
 */
export function baseBankAt(
	bases: readonly Point[],
	axis: LayoutAxis,
	route: (x: number, z: number) => number,
	x: number,
	z: number,
): number {
	const { radius, half, height, arc, gap } = BASE_BANK
	let h = 0
	bases.forEach((b, i) => {
		const dx = x - b.x
		const dz = z - b.z
		const d = Math.hypot(dx, dz)
		if (Math.abs(d - radius) >= half) return
		const f = i === 0 ? 1 : -1
		// Angle off the way to the enemy
		const off = Math.acos(clamp(((dx * axis.dx + dz * axis.dz) * f) / d, -1, 1))
		if (off >= arc[1]) return
		const ring = 1 - smoothstep(Math.abs(d - radius), 0, half)
		h += height * ring * (1 - smoothstep(off, arc[0], arc[1])) * smoothstep(route(x, z), gap[0], gap[1])
	})
	return h
}

/**
 * The radius of the level ground of a base, m. Under a bank it reaches the bank's far foot: on a hillside the bank's
 * own face would add up with the slope into a wall no tank climbs.
 */
export function baseLevel(bank: boolean): number {
	return bank ? BASE_BANK.radius + BASE_BANK.half : TERRAIN_GEN.baseFlatRadius
}

/** A small level pad under a pillbox, at the ground height of its centre, so it is not half buried on a slope. */
export function padAt(h: number, x: number, z: number, b: Bunker): number {
	const { flat, blend } = TERRAIN_GEN.bunkerPad
	const d = Math.hypot(x - b.x, z - b.z)
	return d >= blend ? h : b.ground + (h - b.ground) * smoothstep(d, flat, blend)
}
