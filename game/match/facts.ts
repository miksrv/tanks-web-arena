import type { ShotTotals } from '../tank/crew'
import type { Tank } from '../tank/tank'
import type { Match } from './match'
import type { Medal } from './medals'

/** One person's finished battle as the API stores it (`battles` in api/): the only numbers statistics are made from. */
export interface BattleFacts extends ShotTotals {
	/** 1 win, 0 draw, −1 loss. */
	result: 1 | 0 | -1
	outcome: string
	survived: boolean
	kills: number
	damage: number
	/** Damage taken. */
	taken: number
	assist: number
	blocked: number
	spots: number
	/** Medal names. */
	medals: string[]
}

/**
 * `t`'s battle for the statistics. `left`: its player has left a battle under way, which is a loss whatever their
 * side goes on to do, without medals; and neither that nor coming back after a loss is surviving it.
 */
export function battleFacts(
	t: Tank,
	match: Match,
	shooting: ShotTotals,
	medals: readonly Medal[],
	left = match.outcome === 'left',
): BattleFacts {
	const { winner } = match
	return {
		result: left ? -1 : winner === t.team ? 1 : winner === -1 ? 0 : -1,
		outcome: left ? 'left' : match.outcome,
		survived: !left && t.deaths === 0,
		kills: t.kills,
		damage: Math.round(t.damageDealt),
		taken: Math.round(t.damageTaken),
		assist: Math.round(t.stats.assist),
		blocked: Math.round(t.stats.blocked),
		spots: t.spots,
		...shooting,
		medals: left ? [] : medals.map((m) => m.name),
	}
}
