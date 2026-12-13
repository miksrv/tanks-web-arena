// The game's text in the player's language (i18next). The language: `?lang=` for this visit, else the one chosen in
// the garage (`settings.lang`), else the browser's. Changing it reloads the page: nothing has to redraw in place.
//
// Text lives in `locales/<lang>/<area>.json`; code asks for it by key: `t('garage.server.down')`. What the simulation
// names by id (vehicles, modes, medals, signals) is put into words by `names.ts`.

import i18next from 'i18next'
import { saveSettings, settings } from '../settings'
import { browserLang, isLang, type Lang } from './langs'
import { en, ru } from './resources'

export { LANGS, type Lang } from './langs'

const asked = new URLSearchParams(location.search).get('lang')

/** The language of this page. */
export const lang: Lang = isLang(asked) ? asked : (settings.lang ?? browserLang())

void i18next.init({
	lng: lang,
	fallbackLng: 'ru',
	resources: { ru: { translation: ru }, en: { translation: en } },
	initAsync: false,
	// The HUD builds markup from these strings itself and escapes what a player typed (names) where it puts it
	interpolation: { escapeValue: false },
})

export const t = i18next.t.bind(i18next)

/** A number as the language writes it (1 234 / 1,234). */
const numbers = new Intl.NumberFormat(lang)
export const num = (n: number) => numbers.format(n)

/** A share (0…1) in the language's way (50 % / 50%). */
const percents = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })
export const pct = (share: number) => percents.format(share)

/** Seconds as a clock, m:ss: rounded to the second first (never «1:60»), none below 0:00. */
export function clock(seconds: number): string {
	const s = Math.max(0, Math.round(seconds))
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** A string with its first letter capital (the names of modes and seasons are kept in small letters). */
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * The page's own text: an element with `data-i18n="key"` gets the key's text, `data-i18n-title`, `data-i18n-aria-label`
 * and `data-i18n-placeholder` the attribute of that name. Called once on start; markup added later calls `t` itself.
 */
export function translatePage(root: ParentNode = document) {
	document.documentElement.lang = lang
	document.documentElement.classList.remove('i18n-wait')
	document.title = t('page.title')
	const each = (attr: string, put: (el: HTMLElement, text: string) => void) => {
		for (const el of root.querySelectorAll<HTMLElement>(`[data-i18n${attr ? `-${attr}` : ''}]`)) {
			const key = el.getAttribute(`data-i18n${attr ? `-${attr}` : ''}`) ?? ''
			put(el, (t as (k: string) => string)(key))
		}
	}
	each('', (el, s) => (el.textContent = s))
	each('title', (el, s) => (el.title = s))
	each('aria-label', (el, s) => el.setAttribute('aria-label', s))
	each('placeholder', (el, s) => el.setAttribute('placeholder', s))
}

/**
 * Switches the game to `to` for good (kept in the settings) and reloads the page in it; with the storage blocked,
 * for this visit (`?lang=`).
 */
export function setLang(to: Lang) {
	const kept = saveSettings({ lang: to })
	const url = new URL(location.href)
	if (kept) url.searchParams.delete('lang')
	else url.searchParams.set('lang', to)
	location.replace(url)
}
