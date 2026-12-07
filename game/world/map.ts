import { BREAKTHROUGH, WORLD_HALF, setWorldHalf } from '../config'
import { Buildings } from './buildings'
import { Props } from './props'
import { Terrain, type MapSpec } from './terrain'
import { rollMode } from './terrain/style'

/** Everything a battle is fought on. */
export interface BattleMap {
	terrain: Terrain
	props: Props
	buildings: Buildings
	/** Half the side of the map, m: what `WORLD_HALF` must be while the map is made and played. */
	half: number
}

/**
 * Generate a map from its seed (~0.2 s): the same one wherever it is made. The world takes the map's size
 * (`WORLD_HALF`) and keeps it: a caller that is still playing another map puts that one's size back. `visual` false:
 * the buildings get no geometry (the ranked server draws nothing); their structures and colliders are the same.
 */
export function buildMap(seed: number, spec: MapSpec, visual = true): BattleMap {
	// The mode decides the size, so it is rolled before anything is made
	const mode = spec.mode ?? rollMode(seed)
	setWorldHalf(mode === 'breakthrough' ? BREAKTHROUGH.worldHalf : undefined)
	const terrain = new Terrain(seed, { ...spec, mode })
	// Buildings first: the props are scattered around them
	const buildings = new Buildings(terrain, visual)
	const out = { x: 0, z: 0 }
	const props = new Props(terrain, (x, z, r) => buildings.collideCircle(x, z, r, out))
	return { terrain, props, buildings, half: WORLD_HALF }
}

export const randomSeed = () => Math.floor(Math.random() * 1e6)
