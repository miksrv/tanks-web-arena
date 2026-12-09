// The game's languages, and which one a browser asks for. No i18next here: the settings read this before it starts.

export const LANGS = ['ru', 'en'] as const
export type Lang = (typeof LANGS)[number]

export const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang)

/** Languages whose speakers read Russian more readily than English. */
const NEAR_RU = ['ru', 'be', 'uk', 'kk']

/** The first of the browser's languages the game has (one near Russian counts as Russian); English otherwise. */
export function browserLang(): Lang {
	const asked = navigator.languages?.length ? navigator.languages : [navigator.language]
	for (const tag of asked) {
		const base = tag.toLowerCase().split('-')[0]
		if (NEAR_RU.includes(base)) return 'ru'
		if (base === 'en') return 'en'
	}
	return 'en'
}
