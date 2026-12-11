// Every translation, by language: one JSON file per area of the game in `locales/<lang>/`, the same files in each.
// A new area is a file in every language and a line in each list below.

import enBattle from './locales/en/battle.json'
import enDebrief from './locales/en/debrief.json'
import enGame from './locales/en/game.json'
import enGarage from './locales/en/garage.json'
import enHud from './locales/en/hud.json'
import enPage from './locales/en/page.json'
import enProfile from './locales/en/profile.json'
import ruBattle from './locales/ru/battle.json'
import ruDebrief from './locales/ru/debrief.json'
import ruGame from './locales/ru/game.json'
import ruGarage from './locales/ru/garage.json'
import ruHud from './locales/ru/hud.json'
import ruPage from './locales/ru/page.json'
import ruProfile from './locales/ru/profile.json'

/** Russian is the source: its keys are the ones the code is checked against. */
export const ru = {
	battle: ruBattle,
	debrief: ruDebrief,
	game: ruGame,
	garage: ruGarage,
	hud: ruHud,
	page: ruPage,
	profile: ruProfile,
}

export const en = {
	battle: enBattle,
	debrief: enDebrief,
	game: enGame,
	garage: enGarage,
	hud: enHud,
	page: enPage,
	profile: enProfile,
}
