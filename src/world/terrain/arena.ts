import type { Arena } from './types'

/**
 * A move from (ox, oz) to (x, z) that takes a tank out of the battle's square, or farther out of it: `margin` m
 * short of its edge. A tank left outside when the square moved may still drive back in. False with no square.
 */
export function leavesArena(a: Arena | null, x: number, z: number, ox: number, oz: number, margin = 0): boolean {
	if (!a) return false
	const lim = a.half - margin
	const dx = Math.abs(x - a.x)
	const dz = Math.abs(z - a.z)
	return (dx > lim && dx > Math.abs(ox - a.x)) || (dz > lim && dz > Math.abs(oz - a.z))
}
