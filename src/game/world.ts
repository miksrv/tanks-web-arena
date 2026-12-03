import type * as THREE from 'three'
import {
	BREAKTHROUGH,
	WORLD_HALF,
	setWorldHalf,
	type Archetype,
	type BattleMode,
	type SeasonId,
	type Weather,
	type WeatherChoice,
} from '../config'
import type { Hud } from '../hud'
import { Buildings } from '../world/buildings'
import { Props } from '../world/props'
import { Terrain, type MapSpec } from '../world/terrain'

/** Everything generated for one map; built off-screen so the next round can start without a hitch. */
export interface GeneratedMap {
	terrain: Terrain
	props: Props
	buildings: Buildings
	minimap: HTMLCanvasElement
	/** Half the side of the map, m (`WORLD_HALF` while it is generated and played). */
	half: number
	/** The garage choice it was made for (a new choice means a new map). */
	key: string
}

/**
 * The garage's choice for the next battles: a season, a battle mode and a weather, or 'random' for each. The country
 * itself is never chosen: every battle is fought on a new map.
 */
export interface MapChoice {
	season: SeasonId | 'random'
	mode: BattleMode | 'random'
	weather: WeatherChoice | 'random'
}

/** What the next map must be, from the garage choice and the test hooks' forced values (those win). */
export interface MapRequest {
	seed: number | null
	spec: MapSpec
	key: string
}

/** Forced values from the test hooks (null = not forced). */
interface Forced {
	archetype: Archetype | null
	weather: Weather | null
	mode: BattleMode | null
	season: SeasonId | null
}

export function mapRequest(choice: MapChoice, forced: Forced, testSeed: number | null): MapRequest {
	const spec: MapSpec = {
		archetype: forced.archetype ?? undefined,
		season: forced.season ?? (choice.season === 'random' ? undefined : choice.season),
		weather: forced.weather ?? (choice.weather === 'random' ? undefined : choice.weather),
		mode: forced.mode ?? (choice.mode === 'random' ? undefined : choice.mode),
	}
	return { seed: testSeed, spec, key: mapKey(choice) }
}

/** Maps made for the same choice share this key. */
export const mapKey = (c: MapChoice) => `${c.season}|${c.mode}|${c.weather}`

/**
 * Generate a map (~0.2 s). A random seed unless the request names one. The world has the new map's size while it is
 * made and the size of the map in play again afterwards (the next map is made while the last battle still runs).
 */
export function generateMap(hud: Hud, req: MapRequest): GeneratedMap {
	const playing = WORLD_HALF
	setWorldHalf(req.spec.mode === 'breakthrough' ? BREAKTHROUGH.worldHalf : undefined)
	try {
		const terrain = new Terrain(req.seed ?? Math.floor(Math.random() * 1e6), req.spec)
		const minimap = hud.bakeMap(terrain)
		// Buildings first: the props are scattered around them
		const buildings = new Buildings(terrain)
		const out = { x: 0, z: 0 }
		const props = new Props(terrain, (x, z, r) => buildings.collideCircle(x, z, r, out))
		return { terrain, props, buildings, minimap, key: req.key, half: WORLD_HALF }
	} finally {
		setWorldHalf(playing)
	}
}

/** `map` is the one played from now on: the world takes its size. */
export function enterMap(map: GeneratedMap): GeneratedMap {
	setWorldHalf(map.half)
	return map
}

/** Run `work` (a map generation: ~0.1 s on the main thread) a moment later, once the current screen is up. */
export function afterPaint(work: () => unknown) {
	setTimeout(work, 400)
}

export function disposeMap(map: GeneratedMap) {
	map.props.dispose()
	map.buildings.dispose()
	for (const root of [map.terrain.mesh, map.terrain.water]) {
		// The ground carries the road ribbons as a child
		root.traverse((o) => {
			const m = o as THREE.Mesh
			if (!m.isMesh) return
			m.geometry.dispose()
			;(m.material as THREE.Material).dispose()
		})
	}
}
