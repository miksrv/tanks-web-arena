import { DEFAULT_TANK, TANKS } from '@game/config'
import { readChoice, type MapChoice } from '@game/world/choice'

// What the garage remembers between visits, in the browser: the last battle choices and the last vehicle.

const STORE_KEY = 'tanks-web-arena.battle'

/** The last map and mode choice (per browser; an empty or blocked storage gives the defaults). */
export function loadChoice(): MapChoice {
	try {
		return readChoice(JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}'))
	} catch {
		return readChoice(null)
	}
}

export function saveChoice(c: MapChoice) {
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(c))
	} catch {
		/* storage blocked: the choice lasts for the session */
	}
}

const TANK_KEY = 'tanks-web-arena.tank'

/** The vehicle selected last time (per browser), if the game still has it. */
export function loadTank(): string {
	try {
		const id = localStorage.getItem(TANK_KEY)
		return id && Object.hasOwn(TANKS, id) ? id : DEFAULT_TANK.ussr
	} catch {
		return DEFAULT_TANK.ussr
	}
}

export function saveTank(id: string) {
	try {
		localStorage.setItem(TANK_KEY, id)
	} catch {
		/* storage blocked: the default vehicle next time */
	}
}
