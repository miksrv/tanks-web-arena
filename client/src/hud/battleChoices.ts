import {
	BATTLE_MODES,
	SEASONS,
	WEATHER,
	WEATHER_CHOICES,
	type BattleMode,
	type GraphicsId,
	type WeatherChoice,
} from '@game/config'
import { cap, num, t } from '../i18n'
import { modeName, modeNote, seasonName, weatherChoiceName, weatherChoiceNote } from '../i18n/names'
import type { ChoiceItem } from './choiceDialog'

// The cards of the garage's «Время года» (Season), «Режим боя» (Battle mode) and «Погода» (Weather) dialogs. Their
// pictures are shots of the game's own maps, made by `scripts/map-previews.mjs`. The two of «Графика» (Graphics) are
// drawings.

const SHOTS = import.meta.glob<string>('../assets/{maps,weather}/*.webp', {
	eager: true,
	query: '?url',
	import: 'default',
})
const img = (path: string) => `<img src="${SHOTS[`../assets/${path}.webp`] ?? ''}" alt="" loading="lazy" />`
/** Several shots side by side as vertical strips: the picture of a random pick, or of rain and snow together. */
const strips = (paths: string[]) => `<div class="strips">${paths.map(img).join('')}</div>`

/** The seasons: an aerial shot and a name each; a random one shows a strip of every season. */
export const MAP_ITEMS: ChoiceItem[] = [
	{ id: 'random', name: t('garage.choices.season.random'), art: strips(SEASONS.map((s) => `maps/${s}`)) },
	...SEASONS.map((s) => ({ id: s, name: cap(seasonName(s)), art: img(`maps/${s}`) })),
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

export const WEATHER_ITEMS: ChoiceItem[] = [
	{
		id: 'random',
		name: t('garage.choices.weather.random'),
		note: t('garage.choices.weather.randomNote'),
		art: strips(['clear', 'overcast', 'dawn', 'dusk', 'fog', 'rain'].map((w) => `weather/${w}`)),
	},
	...WEATHER_CHOICES.map((w) => ({
		id: w,
		name: weatherChoiceName(w),
		note: t('garage.choices.weather.note', {
			note: weatherChoiceNote(w),
			view: num(Math.round(weatherOf(w).view * 100)),
		}),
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
export const MODE_ITEMS: ChoiceItem[] = [
	{
		id: 'random',
		name: t('garage.choices.mode.random'),
		note: t('garage.choices.mode.randomNote'),
		art: plan('<text x="50" y="50" text-anchor="middle" class="q">?</text>'),
	},
	...BATTLE_MODES.map((m) => ({ id: m, name: cap(modeName(m)), note: modeNote(m), art: MODE_ART[m] })),
]

/** A tree and a tank on a hill: with their shadows and the grass, or without. */
const view = (full: boolean) =>
	'<svg viewBox="0 0 100 75" class="view"><rect width="100" height="75" class="sky"/>' +
	'<path d="M0,46 Q50,34 100,46 V75 H0 Z" class="field"/>' +
	(full
		? '<path d="M27,57 L48,62 L40,66 L24,60 Z M58,58 H84 L94,64 H66 Z" class="shade"/>' +
			'<path d="M6,70 l2,-7 M12,72 l1,-8 M38,72 l2,-7 M44,71 l1,-6 M72,72 l2,-7 M80,71 l1,-7 M92,72 l2,-8" class="blades"/>'
		: '') +
	'<path d="M24,58 V44 H27 V58 Z" class="trunk"/><path d="M25.5,14 L38,46 H13 Z" class="crown"/>' +
	'<path d="M54,51 H84 L80,59 H58 Z M62,44 H75 L77,51 H60 Z M75,46 H94 V48 H75 Z" class="tank"/></svg>'

export const GRAPHICS_ITEMS: (ChoiceItem & { id: GraphicsId })[] = [
	{
		id: 'standard',
		name: t('garage.choices.graphics.standard'),
		note: t('garage.choices.graphics.standardNote'),
		art: view(true),
	},
	{
		id: 'light',
		name: t('garage.choices.graphics.light'),
		note: t('garage.choices.graphics.lightNote'),
		art: view(false),
	},
]
