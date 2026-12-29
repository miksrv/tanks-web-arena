import { TANKS, UNLOCKS } from '@game/config'
import { unlockOf } from '@game/match/progress'
import { standingOf } from '@game/match/rank'
import { num, t } from '../i18n'
import { rankName, vehicleName } from '../i18n/names'
import { $ } from './dom'
import type { Tuning } from './tuning'

// The garage's card of the selected vehicle: its level and the way to its tuning, or what opens it.

/** The padlock on the card of a vehicle not opened yet. */
export const LOCK_ICON =
	'<svg class="lock" viewBox="0 0 11 13" aria-hidden="true"><path fill-rule="evenodd" d="M2.5,5.5 V4 a3,3 0 0 1 6,0 V5.5 H10 V13 H1 V5.5 Z M4.1,5.5 H6.9 V4 a1.4,1.4 0 0 0 -2.8,0 Z" /></svg>'

/** The vehicle's level, how far it is into it, and the points of tuning waiting to be spent. */
export function showLevel(tuning: Tuning, id: string) {
	const s = tuning.standing(id)
	const free = tuning.free(id)
	$('pickLevelName').textContent = t('garage.tuning.level', { n: num(s.level) })
	$('pickLevelBar').style.width = `${s.need ? Math.round((s.into / s.need) * 100) : 100}%`
	const note = $('pickLevelNote')
	note.classList.toggle('free', free > 0)
	note.textContent = free > 0 ? t('garage.tuning.freePoints', { count: free }) : t('garage.tuning.open')
	showProgress(tuning, id)
}

/** The same in the garage's own screen, where the points are beside the axes: the level and what is left to the next. */
function showProgress(tuning: Tuning, id: string) {
	const s = tuning.standing(id)
	$('tuneLevelName').textContent = t('garage.tuning.level', { n: num(s.level) })
	$('tuneLevelBar').style.width = `${s.need ? Math.round((s.into / s.need) * 100) : 100}%`
}

/** What opens a vehicle the player does not have yet. */
export function lockLine(id: string): string {
	const u = unlockOf(id)
	if (!u) return ''
	if ('after' in u)
		return t('garage.tuning.lock.after', { vehicle: vehicleName(TANKS[u.after]), level: num(UNLOCKS.lineLevel) })
	return t('garage.tuning.lock.rank', { rank: rankName(standingOf(u.rank).rank), level: num(u.rank) })
}
