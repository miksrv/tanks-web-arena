import * as THREE from 'three'
import { ROAD_LOOK, STREETS, TERRAIN_RES, WORLD, WORLD_HALF } from '../../config'
import type { Crossing, Point, Season } from './types'
import { smoothPath } from './smoothPath'

/** What the road builder reads from the terrain. */
export interface RoadGround {
	heights: Float32Array
	season: Season
	roads: { paths: Point[][] }
	streets: { paths: Point[][]; dist(x: number, z: number): number }
	deckAt(x: number, z: number): Crossing | null
}

/**
 * Height of the ground mesh itself at (x, z): the plane of the triangle of the heightmap cell the point lies in (the
 * mesh splits a cell along the diagonal from its +z corner to its +x corner), not the bilinear patch the game drives
 * on. A ribbon laid on this never dips under the ground between two of its vertices' cells.
 */
export function meshHeight(h: Float32Array, x: number, z: number): number {
	const n = TERRAIN_RES - 1
	const fx = Math.max(0, Math.min(n - 1e-4, ((x + WORLD_HALF) / (WORLD_HALF * 2)) * n))
	const fz = Math.max(0, Math.min(n - 1e-4, ((z + WORLD_HALF) / (WORLD_HALF * 2)) * n))
	const i = Math.floor(fx)
	const j = Math.floor(fz)
	const tx = fx - i
	const tz = fz - j
	const a = h[j * TERRAIN_RES + i]
	const b = h[(j + 1) * TERRAIN_RES + i]
	const c = h[(j + 1) * TERRAIN_RES + i + 1]
	const d = h[j * TERRAIN_RES + i + 1]
	return tx + tz <= 1 ? a + (d - a) * tx + (b - a) * tz : c + (b - c) * (1 - tx) + (d - c) * (1 - tz)
}

/**
 * The roads as ribbons over the ground: a verge and, a little above it, the roadway, each with an even edge the
 * 3.5 m ground grid cannot draw. All roads are one mesh; where two meet, the roadways overlap in one colour. Not on a
 * bridge: its deck carries a roadway of its own, which falls with it.
 */
export function buildRoadMesh(g: RoadGround): THREE.Mesh {
	const L = ROAD_LOOK
	const pos: number[] = []
	const col: number[] = []
	const look = L.colors[g.season]
	const layersOf = (half: number, verge: number) => [
		{ half: verge, lift: L.lift, color: new THREE.Color(look.verge) },
		{ half, lift: L.lift * 2, color: new THREE.Color(look.road) },
	]
	const road = layersOf(L.half, L.verge)
	const street = layersOf(STREETS.half, STREETS.verge)
	const across = L.across
	const height = (x: number, z: number) => {
		const deck = g.deckAt(x, z)
		return Math.max(meshHeight(g.heights, x, z), deck ? deck.h : -Infinity)
	}
	/** The row's corners k and k + 1 lie on a bridge's deck. */
	const onDeck = (row: number[], k: number) =>
		!!g.deckAt(row[k * 3], row[k * 3 + 2]) || !!g.deckAt(row[k * 3 + 3], row[k * 3 + 5])
	const ribbons = [
		...g.roads.paths.map((path) => ({ path, layers: road, tapers: true })),
		// A street mostly ends at another one: no point to it
		...g.streets.paths.map((path) => ({ path, layers: street, tapers: false })),
	]
	for (const { path, layers, tapers } of ribbons) {
		const pts = smoothPath(path, L.step)
		/** An end in the open: not on a street. */
		const open = [pts[0], pts[pts.length - 1]].map((p) => tapers && g.streets.dist(p.x, p.z) > STREETS.verge)
		for (const layer of layers) {
			// One row of vertices across the road per point of the path
			const rows: number[][] = []
			pts.forEach((p, i) => {
				const a = pts[Math.max(0, i - 1)]
				const b = pts[Math.min(pts.length - 1, i + 1)]
				const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
				const nx = -(b.z - a.z) / l
				const nz = (b.x - a.x) / l
				const row: number[] = []
				// A road that ends in the open (not at a tunnel in the mountains) runs out to a point over its last rows
				const fromEnd = Math.min(i, pts.length - 1 - i)
				const inside = Math.max(Math.abs(p.x), Math.abs(p.z)) < WORLD_HALF - WORLD.mountainBand
				const taper =
					open[i * 2 < pts.length ? 0 : 1] && inside && fromEnd < L.taper.length ? L.taper[fromEnd] : 1
				for (let k = 0; k <= across; k++) {
					const s = ((k / across) * 2 - 1) * taper
					const x = p.x + nx * s * layer.half
					const z = p.z + nz * s * layer.half
					row.push(x, height(x, z) + layer.lift, z)
				}
				rows.push(row)
			})
			for (let i = 0; i + 1 < rows.length; i++) {
				for (let k = 0; k < across; k++) {
					if (onDeck(rows[i], k) || onDeck(rows[i + 1], k)) continue
					const q = (r: number[], kk: number) => r.slice(kk * 3, kk * 3 + 3)
					const a = q(rows[i], k)
					const b = q(rows[i], k + 1)
					const c = q(rows[i + 1], k + 1)
					const d = q(rows[i + 1], k)
					pos.push(...a, ...b, ...d, ...b, ...c, ...d) // wound to face up
					for (let v = 0; v < 6; v++) col.push(layer.color.r, layer.color.g, layer.color.b)
				}
			}
		}
	}
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
	// Lit as level ground everywhere: overlapping ribbons of one colour then look the same and never flicker
	const up = new Float32Array(pos.length)
	for (let i = 1; i < up.length; i += 3) up[i] = 1
	geo.setAttribute('normal', new THREE.BufferAttribute(up, 3))
	const material = new THREE.MeshStandardMaterial({
		vertexColors: true,
		roughness: 1,
		polygonOffset: true,
		polygonOffsetFactor: -2,
		polygonOffsetUnits: -2,
	})
	const mesh = new THREE.Mesh(geo, material)
	mesh.receiveShadow = true
	return mesh
}
