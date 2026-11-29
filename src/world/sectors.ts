import * as THREE from 'three'
import { ENVIRONMENT, WORLD_HALF } from '../config'

const N = ENVIRONMENT.sceneSectors
/** How many scenery sectors there are. */
export const SECTORS = N * N

/** The scenery sector (0 … SECTORS − 1) a point lies in; points off the map count to the nearest edge one. */
export function sectorOf(x: number, z: number): number {
	const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(((v + WORLD_HALF) / (2 * WORLD_HALF)) * N)))
	return cell(z) * N + cell(x)
}

/** Items split by scenery sector (empty sectors left out), each list in the original order. */
export function bySector<T extends { x: number; z: number }>(items: readonly T[]): T[][] {
	const out: T[][] = Array.from({ length: SECTORS }, () => [])
	for (const it of items) out[sectorOf(it.x, it.z)].push(it)
	return out.filter((l) => l.length)
}

/** Fix a sector mesh's bounds once it is filled, with a margin for what may still move a little (a falling tree). */
export function sealBounds(m: THREE.Mesh) {
	let s: THREE.Sphere | null
	if (m instanceof THREE.InstancedMesh) {
		m.computeBoundingSphere()
		s = m.boundingSphere
	} else {
		m.geometry.computeBoundingSphere()
		s = m.geometry.boundingSphere
	}
	if (s) s.radius += ENVIRONMENT.sectorPad
}
