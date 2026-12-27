import { SCORE, type BattleMode } from '@game/config'
import type { Match } from '@game/match/match'
import type { CareerMedal, Medal } from '@game/match/medals'
import { scoreOf, supportOf } from '@game/match/score'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import type { BattleReport, ExchangeRow } from './battleReport'
import { mapTitle, outcomeOf } from './messages'
import type { TankRecord } from '../records'

/** One line of the battle score: what was done, how much, and the points it brought. */
interface ScorePart {
	key: 'damage' | 'assist' | 'pens' | 'kills' | 'support'
	count: number
	points: number
}

/** One tanker of the battle, for the summary's table of both sides. */
export interface TankerRow {
	name: string
	vehicle: string
	team: 0 | 1
	score: number
	kills: number
	damage: number
	alive: boolean
	/** The player. */
	me: boolean
	/** A person at the controls (online), not a bot. */
	human: boolean
	/** The level of their rank, for its badge (0: none). */
	level: number
}

/**
 * The player's finished battle, everything the statistics page shows of it once on the return to the garage: the
 * outcome, the score and what it is made of, the battle's numbers, the medals, both sides and the exchange of hits.
 */
export interface BattleSummary {
	result: 'win' | 'loss' | 'draw'
	/** Why, in one line. */
	reason: string
	mode: BattleMode
	/** The map in one line: the land, the season and the weather. */
	map: string
	/** Vehicle id. */
	vehicle: string
	team: 0 | 1
	online: boolean
	/** The player left the battle under way. */
	left: boolean
	score: number
	parts: ScorePart[]
	damage: number
	kills: number
	spots: number
	assist: number
	blocked: number
	taken: number
	shots: number
	hits: number
	medals: Medal[]
	/** The medals of a career this battle brought the player to (none when the battle does not count). */
	career: CareerMedal[]
	/**
	 * The vehicle's record before this battle, to tell a new best; null when the battle does not count (an automated
	 * run) or is the vehicle's first.
	 */
	before: TankRecord | null
	/** The player's experience (`experienceOf`) before this battle; null when the battle does not count. */
	xpBefore: number | null
	tankers: TankerRow[]
	dealt: ExchangeRow[]
	received: ExchangeRow[]
}

/** The summary of the battle that has just ended, as `player` fought it. */
export function summarize(
	player: Tank,
	tanks: readonly Tank[],
	match: Match,
	terrain: Terrain,
	medals: readonly Medal[],
	career: readonly CareerMedal[],
	report: BattleReport,
	before: TankRecord | null,
	xpBefore: number | null,
	online: boolean,
): BattleSummary {
	const s = player.stats
	const { result, reason } = outcomeOf(match.winner, match.outcome, player.team)
	const left = match.outcome === 'left'
	const { shots, hits } = report.totals()
	const { dealt, taken } = report.exchange()
	const r = Math.round
	return {
		result: left ? 'loss' : result,
		reason,
		mode: match.mode,
		map: mapTitle(terrain),
		// [no-air] begin
		vehicle: player.def.id,
		// [no-air] end
		// [air] vehicle: player.homeDef.id,
		team: player.team,
		online,
		left,
		score: r(scoreOf(player)),
		parts: [
			{ key: 'damage', count: r(player.damageDealt), points: r(player.damageDealt * SCORE.damage) },
			{ key: 'assist', count: r(s.assist), points: r(s.assist * SCORE.spotDamage) },
			{ key: 'pens', count: s.pens, points: r(s.pens * SCORE.pen) },
			{ key: 'kills', count: player.kills, points: r(player.kills * SCORE.kill) },
			{ key: 'support', count: r(supportOf(player)), points: r(supportOf(player)) },
		],
		damage: r(player.damageDealt),
		kills: player.kills,
		spots: player.spots,
		assist: r(s.assist),
		blocked: r(s.blocked),
		taken: r(player.damageTaken),
		shots,
		hits,
		medals: left ? [] : [...medals],
		career: left ? [] : [...career],
		before,
		xpBefore,
		tankers: tanks
			.map((t) => ({
				name: t.name,
				// [no-air] begin
				vehicle: t.def.id,
				// [no-air] end
				// [air] vehicle: t.homeDef.id,
				team: t.team,
				score: r(scoreOf(t)),
				kills: t.kills,
				damage: r(t.damageDealt),
				alive: t.alive,
				me: t === player,
				human: t.human || t.isPlayer,
				level: t.level,
			}))
			.sort((a, b) => b.score - a.score),
		dealt,
		received: taken,
	}
}
