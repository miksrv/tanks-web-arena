import { Buildings } from './buildings'
import { Props } from './props'
import { Terrain, type MapSpec } from './terrain'
import { rollMode } from './terrain/style'

/** Everything a battle is fought on. */
export interface BattleMap {
	terrain: Terrain
	props: Props
	buildings: Buildings
}

/**
 * Generate a map from its seed (~0.2 s): the same one wherever it is made. `visual` false: nothing of it gets a
 * geometry (the ranked server draws nothing); the ground, the props, the structures and their colliders are the same.
 */
export function buildMap(seed: number, spec: MapSpec, visual = true): BattleMap {
	const mode = spec.mode ?? rollMode(seed)
	const terrain = new Terrain(seed, { ...spec, mode }, visual)
	// Buildings first: the props are scattered around them
	const buildings = new Buildings(terrain, visual)
	const out = { x: 0, z: 0 }
	const props = new Props(terrain, (x, z, r) => buildings.collideCircle(x, z, r, out), visual)
	return { terrain, props, buildings }
}

export const randomSeed = () => Math.floor(Math.random() * 1e6)
