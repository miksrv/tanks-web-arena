import { MEDALS } from '../config'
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
	| 'unbreakable'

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
	add(won && stand >= 3, 'kolobanov', stand)
	add(player.kills >= 3 * k, 'warrior', player.kills)
	add(player.damageDealt >= 1000 * k && player.damageDealt >= top, 'mainCaliber', null)
	add(s.longPens >= 4 * k, 'sniper', s.longPens)
	add(player.spots >= 4 * k, 'scout', player.spots)
	add(s.assist >= 800 * k, 'support', Math.round(s.assist))
	add(s.blocked >= 1200 * k && s.blockedHits >= 6 * k, 'steelWall', Math.round(s.blocked))
	// A base taken says it all: no count
	if (match.outcome === 'capture') add(s.capture >= 50 && won, 'invader', null)
	else if (front) add(s.capture >= MEDALS.returnsCapture && won, 'invader', Math.round(s.capture))
	add(s.defense >= 40 * k, 'defender', Math.round(s.defense))
	add(s.crits >= 4 * k, 'critMaster', s.crits)
	add(front && won && player.deaths === 0 && player.damageDealt > 0, 'unbreakable', null)
	return out
}
