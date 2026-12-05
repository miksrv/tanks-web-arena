import {
	MODE_LABEL,
	MODE_NOTE,
	SEASON_LABEL,
	WEATHER,
	WEATHER_CHOICES,
	type BattleMode,
	type SeasonId,
	type WeatherChoice,
} from '@game/config'
import type { ChoiceItem } from './choiceDialog'

// The cards of the garage's «Время года» (Season), «Режим боя» (Battle mode) and «Погода» (Weather) dialogs. Their
// pictures are shots of the game's own maps, made by `scripts/map-previews.mjs`.

const SHOTS = import.meta.glob<string>('../assets/{maps,weather}/*.webp', {
	eager: true,
	query: '?url',
	import: 'default',
})
const img = (path: string) => `<img src="${SHOTS[`../assets/${path}.webp`] ?? ''}" alt="" loading="lazy" />`
/** Several shots side by side as vertical strips: the picture of a random pick, or of rain and snow together. */
const strips = (paths: string[]) => `<div class="strips">${paths.map(img).join('')}</div>`

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const SEASONS = Object.keys(SEASON_LABEL) as SeasonId[]

/** The seasons: an aerial shot and a name each; a random one shows a strip of every season. */
export const MAP_ITEMS: ChoiceItem[] = [
	{ id: 'random', name: 'Случайная', art: strips(SEASONS.map((s) => `maps/${s}`)) },
	...SEASONS.map((s) => ({ id: s, name: cap(SEASON_LABEL[s]), art: img(`maps/${s}`) })),
]

/** A weather's shot: the same map in that weather; «Осадки» (Precipitation) is rain and snowfall side by side. */
const WEATHER_ART: Record<WeatherChoice, string> = {
	clear: img('weather/clear'),
	overcast: img('weather/overcast'),
	dawn: img('weather/dawn'),
	dusk: img('weather/dusk'),
	fog: img('weather/fog'),
	precip: strips(['weather/rain', 'weather/snow']),
}

/** The weather a card stands for, for its numbers (rain and snowfall share them). */
const weatherOf = (c: WeatherChoice) => WEATHER[c === 'precip' ? 'rain' : c]
const WEATHERS = Object.keys(WEATHER_CHOICES) as WeatherChoice[]

export const WEATHER_ITEMS: ChoiceItem[] = [
	{
		id: 'random',
		name: 'Случайная',
		note: 'Погода и время суток выпадают перед боем: чаще ясно, реже туман или осадки.',
		art: strips(['clear', 'overcast', 'dawn', 'dusk', 'fog', 'rain'].map((w) => `weather/${w}`)),
	},
	...WEATHERS.map((w) => ({
		id: w,
		name: WEATHER_CHOICES[w].name,
		note: `${WEATHER_CHOICES[w].note} Обзор ${Math.round(weatherOf(w).view * 100)} %.`,
		art: WEATHER_ART[w],
	})),
]

/**
 * Battle mode diagrams over a map as the minimap draws it: bases as rings in the team colours (neutral ones in
 * khaki), dashed arrows for the push.
 */
const base = (x: number, y: number, team: string, r = 8) =>
	`<circle cx="${x}" cy="${y}" r="${r}" class="base ${team}"/>`
const arrow = (x1: number, y1: number, x2: number, y2: number, team: string) =>
	`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="push ${team}"/>` +
	`<circle cx="${x2}" cy="${y2}" r="2.4" class="tip ${team}"/>`
const plan = (body: string) => `<div class="plan">${img('maps/plan')}<svg viewBox="0 0 100 75">${body}</svg></div>`
const MODE_ART: Record<BattleMode, string> = {
	skirmish: plan([24, 50].map((y) => arrow(10, y, 40, y + 3, 'a') + arrow(90, y + 3, 60, y, 'b')).join('')),
	standard: plan(base(16, 37, 'a') + base(84, 37, 'b') + arrow(29, 30, 64, 30, 'a') + arrow(71, 45, 36, 45, 'b')),
	encounter: plan(base(50, 37, 'n') + arrow(10, 37, 37, 37, 'a') + arrow(90, 37, 63, 37, 'b')),
	assault: plan(
		base(78, 37, 'b') +
			'<path d="M62,17 A26,26 0 0 0 62,57" class="wall"/>' +
			[15, 37, 59].map((y) => arrow(10, y, 50, 37 + (y - 37) * 0.5, 'a')).join(''),
	),
	frontline: plan(
		base(12, 37, 'a') +
			base(88, 37, 'b') +
			[13, 37, 61].map((y) => base(50, y, 'n', 6.5)).join('') +
			[13, 37, 61]
				.map((y) => arrow(22, 37 + (y - 37) * 0.4, 40, y, 'a') + arrow(78, 37 + (y - 37) * 0.4, 60, y, 'b'))
				.join(''),
	),
	breakthrough: plan(
		base(10, 37, 'a') +
			[34, 56, 78].map((x) => base(x, 37, 'b')).join('') +
			[34, 56, 78].map((x) => arrow(x - 16, 37, x - 11, 37, 'a')).join(''),
	),
}
const MODES = Object.keys(MODE_LABEL) as BattleMode[]

export const MODE_ITEMS: ChoiceItem[] = [
	{
		id: 'random',
		name: 'Случайный',
		note: 'Режим выпадает перед боем: рубеж, встречный, штурм или линия фронта.',
		art: plan('<text x="50" y="50" text-anchor="middle" class="q">?</text>'),
	},
	...MODES.map((m) => ({ id: m, name: cap(MODE_LABEL[m]), note: MODE_NOTE[m], art: MODE_ART[m] })),
]
