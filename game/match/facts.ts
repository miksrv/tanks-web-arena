import type { ShotTotals } from '../tank/crew'
import type { Tank } from '../tank/tank'
import type { Match } from './match'
import type { Medal } from './medals'
import { scoreBonus, scoreOf, supportOf, withBonus } from './score'

/** One person's finished battle as the API stores it (`battles` in api/): the only numbers statistics are made from. */
export interface BattleFacts extends ShotTotals {
	/** 1 win, 0 draw, −1 loss. */
	result: 1 | 0 | -1
	outcome: string
	kills: number
	damage: number
	/** Damage taken. */
	taken: number
	assist: number
	blocked: number
	spots: number
	/**
	 * The battle score («Очки», `scoreOf`) with what the battle added to it (`scoreBonus`: a victory, a battle with
	 * another person), and the score's support part («Помощь», `supportOf`) as it was earned.
	 */
	score: number
	support: number
	/** Medal ids (`MedalId`): the client names them. */
	medals: string[]
}

/**
 * `t`'s battle for the statistics, among `tanks` (every vehicle of the battle). `left`: its player has left a battle under way, which is a loss whatever their
 * side goes on to do, without medals.
 */
export function battleFacts(
	t: Tank,
	tanks: readonly Tank[],
	match: Match,
	shooting: ShotTotals,
	medals: readonly Medal[],
	left = match.outcome === 'left',
): BattleFacts {
	const { winner } = match
	return {
		result: left ? -1 : winner === t.team ? 1 : winner === -1 ? 0 : -1,
		outcome: left ? 'left' : match.outcome,
		kills: t.kills,
		damage: Math.round(t.damageDealt),
		taken: Math.round(t.damageTaken),
		assist: Math.round(t.stats.assist),
		blocked: Math.round(t.stats.blocked),
		spots: t.spots,
		score: withBonus(scoreOf(t), scoreBonus(t, tanks, winner, left)),
		support: Math.round(supportOf(t)),
		...shooting,
		medals: left ? [] : medals.map((m) => m.id),
	}
}
