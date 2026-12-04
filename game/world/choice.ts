import {
	MODE_LABEL,
	SEASON_LABEL,
	WEATHER_CHOICES,
	type BattleMode,
	type SeasonId,
	type WeatherChoice,
} from '../config'
import type { MapSpec } from './terrain'

/**
 * The garage's choice for the next battles: a season, a battle mode and a weather, or 'random' for each. The country
 * itself is never chosen: every battle is fought on a new map.
 */
export interface MapChoice {
	season: SeasonId | 'random'
	mode: BattleMode | 'random'
	weather: WeatherChoice | 'random'
}

const KNOWN: { [K in keyof MapChoice]: object } = { season: SEASON_LABEL, mode: MODE_LABEL, weather: WEATHER_CHOICES }

/** A choice out of anything (a browser's storage, a message from a browser): whatever is not a known value is 'random'. */
export function readChoice(from: unknown): MapChoice {
	const raw = (typeof from === 'object' && from ? from : {}) as Record<string, unknown>
	const pick = (key: keyof MapChoice) => {
		const v = raw[key]
		return typeof v === 'string' && Object.hasOwn(KNOWN[key], v) ? v : 'random'
	}
	return { season: pick('season'), mode: pick('mode'), weather: pick('weather') } as MapChoice
}

/** The choice as a map's specification: a random pick is left out, for the map to roll from its seed. */
export function choiceSpec(c: MapChoice): MapSpec {
	return {
		season: c.season === 'random' ? undefined : c.season,
		mode: c.mode === 'random' ? undefined : c.mode,
		weather: c.weather === 'random' ? undefined : c.weather,
	}
}
