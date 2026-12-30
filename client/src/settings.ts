// The player's settings in this browser: one record in `localStorage`, which the settings to come join.

import { GRAPHICS, type GraphicsId } from '@game/config'
import { isLang, type Lang } from './i18n/langs'

const STORE_KEY = 'tanks-web-arena.settings'

export interface Settings {
	/** The sound switch (M, and the speaker in the garage): off silences the battle, the garage and the music. */
	sound: boolean
	/** How loud the music and the battle's sounds are, 0…1 of the slider in the settings (`loudness`). */
	music: number
	effects: number
	/** The language the player chose in the garage; null: the browser's (`client/src/i18n`). */
	lang: Lang | null
	/** How the picture is drawn (`GRAPHICS`); read once on start, a change reloads the page. */
	graphics: GraphicsId
}

/** The settings that are a volume. */
export type Volume = 'music' | 'effects'

const DEFAULTS: Settings = { sound: true, music: 1, effects: 1, lang: null, graphics: 'standard' }

/** The stored record over the defaults: a missing, broken or blocked storage gives the defaults. */
function load(): Settings {
	const s = { ...DEFAULTS }
	try {
		const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Partial<Settings> | null
		if (raw && typeof raw === 'object') {
			if (typeof raw.sound === 'boolean') s.sound = raw.sound
			for (const k of ['music', 'effects'] as const) {
				const v = raw[k]
				if (typeof v === 'number' && v >= 0 && v <= 1) s[k] = v
			}
			if (isLang(raw.lang)) s.lang = raw.lang
			if (raw.graphics && Object.hasOwn(GRAPHICS, raw.graphics)) s.graphics = raw.graphics
		}
	} catch {
		/* blocked or broken: the defaults */
	}
	return s
}

/** The settings now; changed only through `saveSettings`. */
export const settings: Readonly<Settings> = load()

/** The gain of a volume: squared, so that the middle of the slider sounds about half as loud. */
export const loudness = (kind: Volume) => settings[kind] ** 2

/** What the chosen graphics mean for this page. */
export const graphics = GRAPHICS[settings.graphics]

/**
 * Change some settings and keep the whole record; false when the browser keeps nothing (a blocked storage: they last
 * the session).
 */
export function saveSettings(patch: Partial<Settings>): boolean {
	Object.assign(settings, patch)
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(settings))
		return true
	} catch {
		return false
	}
}
