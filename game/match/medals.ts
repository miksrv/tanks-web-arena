import { CAREER_MEDALS, MEDALS } from '../config'
import type { Tank } from '../tank/tank'
import type { Match } from './match'

/** The medals a battle may bring; the client names them (and the API keeps them by these ids). */
export type MedalId =
	| 'kolobanov'
	| 'warrior'
	| 'mainCaliber'
	| 'sniper'
	| 'scout'
	| 'support'
	| 'steelWall'
	| 'invader'
	| 'defender'
	| 'critMaster'
	| 'shoulder'
	| 'unbreakable'

/** Every medal, in the order the statistics show them. */
export const MEDAL_IDS: readonly MedalId[] = [
	'kolobanov',
	'warrior',
	'mainCaliber',
	'sniper',
	'scout',
	'support',
	'steelWall',
	'invader',
	'defender',
	'critMaster',
	'shoulder',
	'unbreakable',
]

export interface Medal {
	id: MedalId
	/** What it was for, shown under the name: the count it was given for, or null where the medal says it all. */
	count: number | null
}

/** Battle medals for the player, WoT-style, from the battle's stats (scaled to 7 × 7). */
export function awardMedals(player: Tank, tanks: readonly Tank[], match: Match): Medal[] {
	const s = player.stats
	const won = match.winner === player.team
	const top = Math.max(...tanks.map((t) => t.damageDealt))
	const out: Medal[] = []
	const add = (on: boolean, id: MedalId, count: number | null) => on && out.push({ id, count })
	// In a mode with returns tanks come back and so do their targets: every count there is worth half
	const front = match.returns
	const k = front ? MEDALS.returnsScale : 1
	const stand = match.lastStand(player)
	const m = MEDALS
	add(won && stand >= m.kolobanov, 'kolobanov', stand)
	add(player.kills >= m.warrior * k, 'warrior', player.kills)
	add(player.damageDealt >= m.mainCaliber * k && player.damageDealt >= top, 'mainCaliber', null)
	add(s.longPens >= m.sniper * k, 'sniper', s.longPens)
	add(player.spots >= m.scout * k, 'scout', player.spots)
	add(s.assist >= m.support * k, 'support', Math.round(s.assist))
	add(s.blocked >= m.steelWall * k && s.blockedHits >= m.steelWallHits * k, 'steelWall', Math.round(s.blocked))
	// A base taken says it all: no count
	if (match.outcome === 'capture') add(s.capture >= m.invader && won, 'invader', null)
	else if (front) add(s.capture >= m.returnsCapture && won, 'invader', Math.round(s.capture))
	add(s.defense >= m.defender * k, 'defender', Math.round(s.defense))
	add(s.crits >= m.critMaster * k, 'critMaster', s.crits)
	add(s.killAssists >= m.shoulder * k, 'shoulder', s.killAssists)
	add(front && won && player.deaths === 0 && player.damageDealt > 0, 'unbreakable', null)
	return out
}

/**
 * The medals of a career: not for one battle but for the totals of all of them, given again each time a total grows
 * by another step (`CAREER_MEDALS`). They are counted from the totals and kept nowhere.
 */
export type CareerMedalId = 'hunter' | 'victor' | 'veteran' | 'devastator' | 'ironclad' | 'marksman'

/** Every medal of a career, in the order the statistics show them (after the battle medals). */
export const CAREER_MEDAL_IDS: readonly CareerMedalId[] = [
	'hunter',
	'victor',
	'veteran',
	'devastator',
	'ironclad',
	'marksman',
]

/** The totals the medals of a career count, over all the player's vehicles (or the numbers of one battle). */
export interface CareerTotals {
	battles: number
	wins: number
	kills: number
	damage: number
	blocked: number
	pens: number
}

/** The total each medal of a career counts. */
const COUNTED: Record<CareerMedalId, keyof CareerTotals> = {
	hunter: 'kills',
	victor: 'wins',
	veteran: 'battles',
	devastator: 'damage',
	ironclad: 'blocked',
	marksman: 'pens',
}

export interface CareerMedal {
	id: CareerMedalId
	/** The total it was given at: a whole number of the medal's steps (100, 200… knocked out). */
	count: number
}

/** How many times each medal of a career has been given with these totals. */
export function careerMedals(totals: CareerTotals): Record<CareerMedalId, number> {
	const times = (id: CareerMedalId) => Math.floor(totals[COUNTED[id]] / CAREER_MEDALS[id])
	return {
		hunter: times('hunter'),
		victor: times('victor'),
		veteran: times('veteran'),
		devastator: times('devastator'),
		ironclad: times('ironclad'),
		marksman: times('marksman'),
	}
}

/** The medals of a career a battle brought: those whose total passed another step with the battle's numbers. */
export function careerEarned(before: CareerTotals, battle: CareerTotals): CareerMedal[] {
	const after: CareerTotals = { ...before }
	for (const key of Object.keys(after) as (keyof CareerTotals)[]) after[key] += battle[key]
	const [was, now] = [careerMedals(before), careerMedals(after)]
	return CAREER_MEDAL_IDS.filter((id) => now[id] > was[id]).map((id) => ({ id, count: now[id] * CAREER_MEDALS[id] }))
}
