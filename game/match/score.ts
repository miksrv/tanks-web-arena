import { SCORE } from '../config'
import type { Tank } from '../tank/tank'

/** Online: the score the server counted for each vehicle (the browser has not the numbers behind it). */
const netScores = new WeakMap<Tank, number>()

/** An online battle's browser: the server's score for `t`; null once the result has brought every number behind it. */
export function setNetScore(t: Tank, score: number | null) {
	if (score === null) netScores.delete(t)
	else netScores.set(t, score)
}

/** Online: the parts of the player's own score as the server counted them (`OwnSnap.parts`). */
const netParts = new WeakMap<Tank, readonly number[]>()

/** An online battle's browser: the server's parts of `t`'s score (`SCORE_PARTS`); null: count them here again. */
export function setNetParts(t: Tank, parts: readonly number[] | null) {
	if (parts === null) netParts.delete(t)
	else netParts.set(t, parts)
}

/**
 * What the score is made of, in the order of `scoreParts`; from `SUPPORT_FROM` on, the parts of «Помощь» (Support).
 * A new way to earn points is an id here, a term in `scoreParts` and a name in the translations (`hud.gain`).
 */
export const SCORE_PARTS = [
	'damage',
	'assist',
	'pen',
	'kill',
	'killAssist',
	'capture',
	'taken',
	'defense',
	'pointAttack',
	'pointDefense',
	'artyAssist',
] as const
export type ScorePart = (typeof SCORE_PARTS)[number]
const SUPPORT_FROM = SCORE_PARTS.indexOf('killAssist')

/** The points `t` has for each of `SCORE_PARTS`, counted from its own numbers. */
export function scoreParts(t: Tank): number[] {
	const s = t.stats
	const k = SCORE.support
	return [
		t.damageDealt * SCORE.damage,
		s.assist * SCORE.spotDamage,
		s.pens * SCORE.pen,
		t.kills * SCORE.kill,
		s.killAssists * k.killAssist,
		s.capture * k.capture,
		s.taken * k.taken,
		s.defense * k.defense,
		s.pointAttack,
		s.pointDefense,
		s.artyAssist * k.artyAssist,
	]
}

/** The same for the battle screen: an online battle's own vehicle has them from the server. */
export const scorePartsOf = (t: Tank): readonly number[] => netParts.get(t) ?? scoreParts(t)

/**
 * «Помощь» (Support): points for helping others knock the enemy out or win the circles (`SCORE.support`).
 */
export function supportOf(t: Tank): number {
	return scoreParts(t)
		.slice(SUPPORT_FROM)
		.reduce((a, b) => a + b, 0)
}

/**
 * The shares a finished battle adds to `t`'s score (`SCORE.bonus`): each 0 where it is not earned; `left`, under 0,
 * is what leaving the battle takes.
 */
export interface ScoreBonus {
	win: number
	company: number
	left: number
}

/**
 * What the battle adds to `t`'s score once it is over: for its side's victory, and for another person in the battle
 * (`tanks`: someone else's vehicle a person drives at the end). `left`: its player left the battle, which takes a
 * share and brings neither.
 */
export function scoreBonus(t: Tank, tanks: readonly Tank[], winner: number | null, left = false): ScoreBonus {
	if (left) return { win: 0, company: 0, left: SCORE.bonus.left }
	const company = tanks.some((o) => o !== t && (o.isPlayer || o.human))
	return { win: winner === t.team ? SCORE.bonus.win : 0, company: company ? SCORE.bonus.company : 0, left: 0 }
}

/** × the score: all the shares of `b` together. */
const bonusTimes = (b: ScoreBonus) => 1 + b.win + b.company + b.left

/** The score a battle is recorded with: `score` and what the battle added to it. */
export const withBonus = (score: number, b: ScoreBonus) => Math.round(score * bonusTimes(b))

/**
 * The battle score («Очки», Score) of the Tab table: damage, spotting damage, penetrations, kills and support. An
 * online battle's browser takes it from the server (`setNetScore`) until the result brings the numbers behind it.
 */
export function scoreOf(t: Tank): number {
	return netScores.get(t) ?? scoreParts(t).reduce((a, b) => a + b, 0)
}
