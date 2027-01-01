import {
	ARCHETYPES,
	BREAKTHROUGH,
	MATCH,
	BATTLE_MODES,
	SEASONS,
	TANKS,
	WEATHER,
	type Archetype,
	type BattleMode,
	type SeasonId,
	type Weather,
} from '@game/config'
import type { SampleBattle } from './sampleBattle'

/**
 * Test hooks read from the URL:
 * - `?autostart` skips the garage (and restarts after each result)
 * - `&seed=N` fixes the first map, `&tank=id` picks the player's vehicle
 * - `&round=N` shortens the round, `&speed=K` scales game time
 * - `&weather=fog` forces the weather of every map, `&season=spring` its season, `&mode=encounter` the battle mode, `&map=steppe` the archetype
 * - `&view=top` puts the satellite camera over the map centre (screenshots of the whole map)
 * - `&debug` logs the match state every 5 s to the console
 * - `&lang=en` shows the game in that language for this visit (`client/src/i18n`), whatever the settings say
 * - `&level=N` counts every vehicle as at least level N (its points of tuning, and the vehicles that level opens)
 * - `?locks` keeps the vehicles' locks as the players have them (on the dev server every vehicle is open without it)
 * - `?debrief` (`=loss`, `=draw`) opens the garage with the summary of a made-up battle over it (`sampleBattle.ts`)
 *
 * A round or speed override makes the run a test: its battles stay out of the history.
 *
 * Only on the dev server (`npm run dev`): the build reads none of them (every option at its default) and puts no
 * handle on `window`. (`?lang=` is not a test hook: `client/src/i18n` reads it in the build too.)
 */
export interface TestOptions {
	autostart: boolean
	/** Nobody at the controls (`?autostart`) or changed rules (`?round`, `?speed`): battles are not recorded. */
	unrecorded: boolean
	seed: number | null
	tankId: string | null
	timeScale: number
	overviewTop: boolean
	debug: boolean
	weather: Weather | null
	mode: BattleMode | null
	archetype: Archetype | null
	season: SeasonId | null
	/** Every vehicle counts as at least this level in the garage (`TUNING.levels`); null: as the history has it. */
	level: number | null
	/** Every vehicle is open in the garage, whatever its lock. */
	openAll: boolean
	/** A made-up battle's summary to show over the garage on load. */
	debrief: SampleBattle | null
}

export function readTestOptions(search = location.search): TestOptions {
	const params = new URLSearchParams(import.meta.env.DEV ? search : '')
	// A positive finite number, or null (drops `?speed=abc`, `?round=-1`, `?round=Infinity`)
	const positive = (name: string) => {
		const v = params.has(name) ? Number(params.get(name)) : NaN
		return Number.isFinite(v) && v > 0 ? v : null
	}
	// Own keys only: `?tank=constructor` must not pass for a vehicle
	const key = <T extends string>(name: string, table: object) => {
		const v = params.get(name)
		return v !== null && Object.hasOwn(table, v) ? (v as T) : null
	}
	const oneOf = <T extends string>(name: string, list: readonly T[]) => {
		const v = params.get(name)
		return list.find((x) => x === v) ?? null
	}
	const seed = params.has('seed') ? Number(params.get('seed')) : NaN
	const round = positive('round')
	const speed = positive('speed')
	if (round !== null) MATCH.roundTime = BREAKTHROUGH.roundTime = round
	return {
		autostart: params.has('autostart'),
		unrecorded: params.has('autostart') || round !== null || (speed !== null && speed !== 1),
		seed: Number.isFinite(seed) ? seed : null,
		tankId: key<string>('tank', TANKS),
		timeScale: speed ?? 1,
		overviewTop: params.get('view') === 'top',
		debug: params.has('debug'),
		weather: key<Weather>('weather', WEATHER),
		mode: oneOf<BattleMode>('mode', BATTLE_MODES),
		archetype: key<Archetype>('map', ARCHETYPES),
		season: oneOf<SeasonId>('season', SEASONS),
		level: positive('level'),
		openAll: import.meta.env.DEV && !params.has('locks'),
		debrief: params.has('debrief') ? (oneOf<SampleBattle>('debrief', ['loss', 'draw']) ?? 'win') : null,
	}
}

/** Puts a debugging handle on `window` (for the browser console and automated tests), on the dev server only. */
export function exposeOnWindow(name: string, value: unknown) {
	if (!import.meta.env.DEV) return
	;(window as unknown as Record<string, unknown>)[name] = value
}
