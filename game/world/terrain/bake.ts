import * as THREE from 'three'
import { TERRAIN_GEN, TERRAIN_RES, WORLD, WORLD_HALF } from '../../config'
import { cellSize, sampleClamped, settleSlopes } from './relief'
import { stripDist } from './districts'
import { nearCrossing } from './river'
import type { Terrain } from './terrain'
import { BIOME_ID, WATER_LEVEL, type Point } from './types'

// The heightmap and the biome grid baked from the map's analytic ground, once its layout is done.

const { smoothstep } = THREE.MathUtils

type Each = (visit: (k: number, x: number, z: number) => void) => void

/** Fill the terrain's height and biome grids from `heightAnalytic` and `biomeAnalytic`. */
export function bakeGround(t: Terrain) {
	const each: Each = (visit) => {
		for (let j = 0; j < TERRAIN_RES; j++)
			for (let i = 0; i < TERRAIN_RES; i++)
				visit(j * TERRAIN_RES + i, -WORLD_HALF + i * cellSize(), -WORLD_HALF + j * cellSize())
	}
	each((k, x, z) => (t.heights[k] = t.heightAnalytic(x, z)))
	finishGround(t, each)
	each((k, x, z) => (t.biomes[k] = BIOME_ID.indexOf(t.biomeAnalytic(x, z, t.heights[k]))))
}

/**
 * The last pass over the baked heights (`TERRAIN_GEN.roadBed`, `featureSlope`): a level bed under every road,
 * so a road along a hillside does not lean with it, then no slope left that a vehicle cannot climb.
 */
function finishGround(t: Terrain, each: Each) {
	const G = TERRAIN_GEN
	const natural = t.heights.slice()
	const fixed = new Uint8Array(natural.length)
	const on: Point = { x: 0, z: 0 }
	const rim = WORLD_HALF - WORLD.mountainBand - cellSize()
	each((k, x, z) => {
		const h = natural[k]
		// What keeps its shape: the mountains, a bridge and its ramps, the railway's bank, a bunker's pad, a runway
		const built =
			Math.max(Math.abs(x), Math.abs(z)) > rim ||
			nearCrossing(t.crossings, x, z) ||
			t.railway?.covers(x, z) === true ||
			t.bunkers.some((b) => Math.hypot(b.x - x, b.z - z) < G.bunkerPad.blend) ||
			t.settlements.some((s) => s.strip && stripDist(s.strip, x, z) < s.strip.half + 2)
		if (built) {
			fixed[k] = 1
			return
		}
		if (h < WATER_LEVEL + 1) return // a causeway or a ford: the road is laid there already
		const d = t.roads.closest(x, z, on)
		if (d >= G.roadBed[1]) return
		const bed = sampleClamped(natural, on.x, on.z)
		t.heights[k] = bed + (h - bed) * smoothstep(d, G.roadBed[0], G.roadBed[1])
		if (d < G.roadBed[0]) fixed[k] = 1
	})
	settleSlopes(t.heights, G.featureSlope, G.featurePasses, fixed)
}
