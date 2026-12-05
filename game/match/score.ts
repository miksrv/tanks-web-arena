import { SCORE } from '../config'
import type { Tank } from '../tank/tank'

/** Online: the score the server counted for each vehicle (the browser has not the numbers behind it). */
const netScores = new WeakMap<Tank, number>()

/** An online battle's browser: the server's score for `t`; null once the result has brought every number behind it. */
export function setNetScore(t: Tank, score: number | null) {
	if (score === null) netScores.delete(t)
	else netScores.set(t, score)
}

/**
 * «Помощь» (Support): points for helping others knock the enemy out or win the circles (`SCORE.support`). A new
 * kind of help is a term here.
 */
export function supportOf(t: Tank): number {
	const s = t.stats
	const k = SCORE.support
	return s.killAssists * k.killAssist + s.capture * k.capture + s.defense * k.defense + s.artyAssist * k.artyAssist
}

/**
 * The battle score («Очки», Score) of the Tab table: damage, spotting damage, penetrations, kills and support. An
 * online battle's browser takes it from the server (`setNetScore`) until the result brings the numbers behind it.
 */
export function scoreOf(t: Tank): number {
	const net = netScores.get(t)
	if (net !== undefined) return net
	const s = t.stats
	return (
		t.damageDealt * SCORE.damage +
		s.assist * SCORE.spotDamage +
		s.pens * SCORE.pen +
		t.kills * SCORE.kill +
		supportOf(t)
	)
}
