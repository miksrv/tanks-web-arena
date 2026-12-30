import * as THREE from 'three'
import { DISTRICTS, FORD, GRASS, TERRAIN_GEN, TERRAIN_RES, WORLD_HALF } from '../../config'
import type { Simplex2D } from '../../core/noise'
import { stripDist } from './districts'
import { PALETTE } from './palette'
import { buildRoadMesh, type RoadGround } from './roadMesh'
import { BIOME_ID, WATER_LEVEL, type Biome, type Season, type Settlement } from './types'

const { smoothstep } = THREE.MathUtils

/** What the mesh builder reads from the terrain. */
export interface TerrainGrid extends RoadGround {
	biomes: Uint8Array
	noise: Simplex2D
	/** For their runways: packed earth, lighter than a road's ruts. */
	settlements?: readonly Settlement[]
}

type Plot = 'grain' | 'ploughed' | 'green'

/** The crop of the plot at (x, z): a stable hash of the plot's cell, and that hash for the plot's own tone. */
function fieldPlot(x: number, z: number): [Plot, number] {
	const { size, grain, ploughed } = TERRAIN_GEN.plots
	const s = Math.sin(Math.floor(x / size) * 127.1 + Math.floor(z / size) * 311.7) * 43758.5453
	const k = s - Math.floor(s)
	return [k < grain ? 'grain' : k < grain + ploughed ? 'ploughed' : 'green', k]
}

/** A patchwork of plots (`TERRAIN_GEN.plots`): each is one crop, ripe grain, ploughed earth or something green. */
function fieldColor(out: THREE.Color, col: Record<string, THREE.Color>, x: number, z: number) {
	const [plot, k] = fieldPlot(x, z)
	if (plot === 'grain') out.copy(col.field)
	else if (plot === 'ploughed') out.copy(col.fieldDark)
	else out.copy(col.field).lerp(col.meadow, 0.65)
	// The plots of one crop differ a little too
	out.multiplyScalar(1 + (((k * 97) % 1) - 0.5) * 2 * TERRAIN_GEN.plots.tone)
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
			if (b === 'road' && g.settlements?.some((s) => s.strip && stripDist(s.strip, x, z) < s.strip.half + 2))
				out.lerp(col.sand, DISTRICTS.airfield.pale)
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

/** How thick the grass grows at a grid point (0–1): by the biome, none on a ploughed plot, the snow or a steep rock. */
function grassAt(b: Biome, h: number, x: number, z: number, g: TerrainGrid): number {
	if (g.season === 'winter' || h < WATER_LEVEL + GRASS.shoreClear) return 0
	if (b === 'field') return GRASS.plots[fieldPlot(x, z)[0]]
	if (b === 'mountain') return GRASS.biome.mountain * (1 - smoothstep(h, 30, 45))
	return GRASS.biome[b]
}

/**
 * The ground of every heightmap point, row by row (`j * TERRAIN_RES + i`): its colour (rgb) and how thick the grass
 * grows there (0–1). The ground mesh is painted with it, the grass takes its tint and its thickness from it.
 */
export function groundPaint(g: TerrainGrid): { colors: Float32Array; grass: Float32Array } {
	const n = TERRAIN_RES - 1
	const cell = (WORLD_HALF * 2) / n
	const colors = new Float32Array(TERRAIN_RES * TERRAIN_RES * 3)
	const grass = new Float32Array(TERRAIN_RES * TERRAIN_RES)
	const col = Object.fromEntries(Object.entries(PALETTE[g.season]).map(([k, v]) => [k, new THREE.Color(v)]))
	const c = new THREE.Color()
	for (let gj = 0; gj < TERRAIN_RES; gj++) {
		for (let gi = 0; gi < TERRAIN_RES; gi++) {
			const k = gj * TERRAIN_RES + gi
			const x = -WORLD_HALF + gi * cell
			const z = -WORLD_HALF + gj * cell
			const h = g.heights[k]
			const b = BIOME_ID[g.biomes[k]]
			vertexColor(c, col, b, h, x, z, g)
			c.toArray(colors, k * 3)
			grass[k] = grassAt(b, h, x, z, g)
		}
	}
	return { colors, grass }
}

/** The ground mesh: two flat-coloured triangles per heightmap cell, painted by biome; the road ribbons are its child. */
export function buildTerrainMesh(g: TerrainGrid, colors: Float32Array): THREE.Mesh {
	const size = WORLD_HALF * 2
	const n = TERRAIN_RES - 1
	const grid = new THREE.PlaneGeometry(size, size, n, n)
	grid.rotateX(-Math.PI / 2)
	const pos = grid.attributes.position as THREE.BufferAttribute
	// The plane's vertices run row by row from −z to +z, each row from −x to +x: the order of the baked grid. Its
	// heights are read directly so bridge decks never lift the ground mesh
	for (let i = 0; i < pos.count; i++) pos.setY(i, g.heights[i])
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
