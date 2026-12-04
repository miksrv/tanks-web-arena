import type * as THREE from 'three'
import { WORLD_HALF, setWorldHalf, type Archetype, type BattleMode, type SeasonId, type Weather } from '@game/config'
import { choiceSpec, type MapChoice } from '@game/world/choice'
import { buildMap, randomSeed, type BattleMap } from '@game/world/map'
import type { MapSpec } from '@game/world/terrain'
import type { Hud } from '../hud'

/** A map generated for the game: built off-screen so the next round can start without a hitch. */
export interface GeneratedMap extends BattleMap {
	minimap: HTMLCanvasElement
	/** The garage choice it was made for (a new choice means a new map). */
	key: string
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
	const picked = choiceSpec(choice)
	const spec: MapSpec = {
		archetype: forced.archetype ?? undefined,
		season: forced.season ?? picked.season,
		weather: forced.weather ?? picked.weather,
		mode: forced.mode ?? picked.mode,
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
	try {
		const map = buildMap(req.seed ?? randomSeed(), req.spec)
		return { ...map, minimap: hud.bakeMap(map.terrain), key: req.key }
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
