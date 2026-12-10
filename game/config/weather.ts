// Weather and time of day: rolled per map; the look lives in WEATHER_LOOK (render.ts).

import { SKY } from './render'
import type { SeasonId } from './world'

export type Weather = 'clear' | 'overcast' | 'dawn' | 'dusk' | 'fog' | 'rain' | 'snow'

export interface WeatherDef {
	/** View range multiplier for every vehicle. */
	view: number
	/** Fog distance multiplier for the ground view (the satellite view gets `artyFog`). */
	fog: number
	artyFog: number
}

export const WEATHER: Record<Weather, WeatherDef> = {
	clear: { view: 1, fog: 1, artyFog: 1 },
	overcast: { view: 0.95, fog: 0.85, artyFog: 0.9 },
	dawn: { view: 0.9, fog: 0.8, artyFog: 0.85 },
	dusk: { view: 0.85, fog: 0.75, artyFog: 0.8 },
	fog: { view: 0.4, fog: 0.22, artyFog: 0.4 },
	rain: { view: 0.8, fog: 0.6, artyFog: 0.7 },
	snow: { view: 0.8, fog: 0.55, artyFog: 0.65 },
}

/**
 * Share of the way to where the ground view's haze turns solid (`SKY.fogFar` × `WEATHER.fog`) that a crew sees
 * at most: beyond it a vehicle is a grey shape in the haze at best. Only fog brings it under the view ranges
 * (≈ 135–155 m by season); in the other weathers the haze ends far beyond them.
 */
export const HAZE_SIGHT = 0.85

/** How far any crew sees in this season and weather, m, whatever its view range: up to the haze's edge. */
export const hazeSight = (season: SeasonId, weather: Weather) => SKY[season].fogFar * WEATHER[weather].fog * HAZE_SIGHT

/** A vehicle's view on a map of `season` and `weather` (its `viewMult` and `viewCap`): `Object.assign` it to the tank. */
export const weatherSight = (season: SeasonId, weather: Weather) => ({
	viewMult: WEATHER[weather].view,
	viewCap: hazeSight(season, weather),
})

/** What a map can be asked for: a weather, or «Осадки» (Precipitation): rain, or snowfall on a winter map. */
export type WeatherChoice = Exclude<Weather, 'rain' | 'snow'> | 'precip'

/** The weathers the garage offers, in the order of its cards. */
export const WEATHER_CHOICES: readonly WeatherChoice[] = ['clear', 'overcast', 'dawn', 'dusk', 'fog', 'precip']

/** Roll weights per season (rain never falls in winter, snow only then). */
export const WEATHER_ODDS: Record<SeasonId, Partial<Record<Weather, number>>> = {
	spring: { clear: 0.34, overcast: 0.16, dawn: 0.1, dusk: 0.1, fog: 0.12, rain: 0.18 },
	summer: { clear: 0.38, overcast: 0.14, dawn: 0.1, dusk: 0.12, fog: 0.1, rain: 0.16 },
	autumn: { clear: 0.22, overcast: 0.22, dawn: 0.08, dusk: 0.1, fog: 0.16, rain: 0.22 },
	winter: { clear: 0.3, overcast: 0.22, dawn: 0.08, dusk: 0.1, fog: 0.12, snow: 0.18 },
}
