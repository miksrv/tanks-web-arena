import * as THREE from 'three'
import { FORD, TERRAIN_GEN, TERRAIN_RES, WORLD_HALF } from '../../config'
import type { Simplex2D } from '../../core/noise'
import { PALETTE } from './palette'
import { buildRoadMesh, type RoadGround } from './roadMesh'
import { BIOME_ID, WATER_LEVEL, type Biome, type Season } from './types'

const { smoothstep } = THREE.MathUtils

/** What the mesh builder reads from the terrain. */
export interface TerrainGrid extends RoadGround {
	biomes: Uint8Array
	noise: Simplex2D
}

/** A patchwork of plots (`TERRAIN_GEN.plots`): each is one crop, ripe grain, ploughed earth or something green. */
function fieldColor(out: THREE.Color, col: Record<string, THREE.Color>, x: number, z: number) {
	const { size, grain, ploughed, tone } = TERRAIN_GEN.plots
	const s = Math.sin(Math.floor(x / size) * 127.1 + Math.floor(z / size) * 311.7) * 43758.5453
	const k = s - Math.floor(s)
	if (k < grain) out.copy(col.field)
	else if (k < grain + ploughed) out.copy(col.fieldDark)
	else out.copy(col.field).lerp(col.meadow, 0.65)
	// The plots of one crop differ a little too
	out.multiplyScalar(1 + (((k * 97) % 1) - 0.5) * 2 * tone)
}

/** Ground colour of one vertex: the biome's paint plus a little noise. */
function vertexColor(
	out: THREE.Color,
	col: Record<string, THREE.Color>,
	b: Biome,
	h: number,
	x: number,
	z: number,
	g: TerrainGrid,
) {
	const winter = g.season === 'winter'
	const n = g.noise
	switch (b) {
		case 'field':
			fieldColor(out, col, x, z)
			break
		case 'meadow':
			out.copy(col.meadow).lerp(col.meadowLight, 0.5 + 0.5 * n.noise(x * 0.05, z * 0.05))
			break
		case 'mountain':
			out.copy(col.mountain).lerp(col.snow, winter ? smoothstep(h, 20, 40) : smoothstep(h, 48, 62))
			break
		case 'town':
			out.copy(col.town).lerp(col.mud, 0.4 * (0.5 + 0.5 * n.noise(x * 0.1, z * 0.1)))
			break
		case 'water':
			// Shallow water shows its light bed: a ford's way across, the edges of a river or a lake
			out.copy(col.water).lerp(col.sand, FORD.shallowBed * (1 - smoothstep(WATER_LEVEL - h, 0.2, FORD.shallow)))
			break
		default: // forest, road, mud, village, base: flat paint
			out.copy(col[b])
	}
	out.multiplyScalar(winter ? 0.96 + 0.04 * n.noise(x * 0.3, z * 0.3) : 0.9 + 0.1 * n.noise(x * 0.3, z * 0.3))
}

/**
 * Every triangle gets corners of its own, each painted partly its grid colour and partly the mean of the three
 * (`TERRAIN_GEN.facetShare`), a little lighter or darker by the triangle (`facetTone`): a faint low-poly grain. The
 * light stays smooth (the grid's normals), so the triangles do not stand out.
 */
function facet(grid: THREE.BufferGeometry): THREE.BufferGeometry {
	const geo = grid.toNonIndexed()
	grid.dispose()
	geo.deleteAttribute('uv')
	const c = (geo.attributes.color as THREE.BufferAttribute).array as Float32Array
	for (let t = 0, i = 0; i < c.length; t++, i += 9) {
		const s = Math.sin(t * 12.9898) * 43758.5453
		const tone = 1 + (s - Math.floor(s) - 0.5) * 2 * TERRAIN_GEN.facetTone
		const k = TERRAIN_GEN.facetShare
		for (let ch = 0; ch < 3; ch++) {
			const mean = (c[i + ch] + c[i + 3 + ch] + c[i + 6 + ch]) / 3
			for (let v = 0; v < 9; v += 3) c[i + v + ch] = (c[i + v + ch] * (1 - k) + mean * k) * tone
		}
	}
	return geo
}

/** The ground mesh: two flat-coloured triangles per heightmap cell, painted by biome; the road ribbons are its child. */
export function buildTerrainMesh(g: TerrainGrid): THREE.Mesh {
	const size = WORLD_HALF * 2
	const n = TERRAIN_RES - 1
	const grid = new THREE.PlaneGeometry(size, size, n, n)
	grid.rotateX(-Math.PI / 2)
	const pos = grid.attributes.position as THREE.BufferAttribute
	const colors = new Float32Array(pos.count * 3)
	const col = Object.fromEntries(Object.entries(PALETTE[g.season]).map(([k, v]) => [k, new THREE.Color(v)]))
	const c = new THREE.Color()
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i)
		const z = pos.getZ(i)
		// Grid vertex: read the baked arrays directly so bridge decks never lift the ground mesh
		const gi = Math.round(((x + WORLD_HALF) / size) * n)
		const gj = Math.round(((z + WORLD_HALF) / size) * n)
		const h = g.heights[gj * TERRAIN_RES + gi]
		pos.setY(i, h)
		vertexColor(c, col, BIOME_ID[g.biomes[gj * TERRAIN_RES + gi]], h, x, z, g)
		colors[i * 3] = c.r
		colors[i * 3 + 1] = c.g
		colors[i * 3 + 2] = c.b
	}
	grid.setAttribute('color', new THREE.BufferAttribute(colors, 3))
	grid.computeVertexNormals()
	const mesh = new THREE.Mesh(facet(grid), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
	mesh.receiveShadow = true
	mesh.add(buildRoadMesh(g))
	mesh.castShadow = false // self-shadowing of gentle hills is invisible under a high sun; skipping it saves a 130k-triangle pass
	return mesh
}

/** One translucent plane at the water level under the whole map (and the sea beyond it). */
export function buildWaterMesh(season: Season, marsh = false): THREE.Mesh {
	const size = WORLD_HALF * TERRAIN_GEN.waterPlane
	const geo = new THREE.PlaneGeometry(size, size)
	geo.rotateX(-Math.PI / 2)
	const style = marsh ? TERRAIN_GEN.bogWater : TERRAIN_GEN.waterStyle[season]
	const material = new THREE.MeshStandardMaterial({ ...style, metalness: 0.1, transparent: true, opacity: 0.8 })
	const mesh = new THREE.Mesh(geo, material)
	mesh.position.y = WATER_LEVEL
	mesh.receiveShadow = true
	return mesh
}
