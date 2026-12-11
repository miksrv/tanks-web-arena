import { HUD } from '@game/config'
import { scoreOf } from '@game/match/score'
import type { Tank } from '@game/tank/tank'
import { $, escape, show } from './dom'
import { levelIcon } from './rankIcon'
import { t as tr } from '../i18n'
import { nationName, tankName, vehicleName } from '../i18n/names'

/** The table's columns, in order. */
const HEADER = () => [
	tr('hud.scores.team'),
	tr('hud.scores.tanker'),
	tr('hud.scores.vehicle'),
	tr('hud.scores.score'),
	tr('hud.scores.kills'),
	tr('hud.scores.deaths'),
]

/** A person at the controls, not a bot: a head and shoulders before the name. */
const PERSON =
	`<svg class="person" viewBox="0 0 12 12" aria-label="${tr('hud.scores.person')}"><circle cx="6" cy="3.6" r="2.6"/>` +
	'<path d="M1 12 C1 8.4 3 7 6 7 S11 8.4 11 12 Z"/></svg>'

/**
 * The mark before a tanker's name: the badge of their rank when it is known (`level`), the person for anyone else at
 * the controls, nothing for a bot.
 */
export const whoMark = (human: boolean, level: number) => (level > 0 ? levelIcon(level) : human ? PERSON : '')

function rowHtml(t: Tank, player: Tank, score: number): string {
	const cls = `${t === player ? 'me' : ''} ${t.alive ? '' : 'dead'}`
	const cells = [
		`<td class="${t.def.nation}">${nationName(t.def.nation)}</td>`,
		`<td>${whoMark(t.human || t.isPlayer, t.level)}${escape(tankName(t.name))}${t.alive ? '' : ' †'}</td>`,
		`<td>${vehicleName(t.def)}</td>`,
		`<td>${Math.round(score)}</td>`,
		`<td>${t.kills}</td>`,
		`<td>${t.deaths}</td>`,
	]
	return `<tr class="${cls}">${cells.join('')}</tr>`
}

/**
 * The Tab score table, kept short: each tanker's battle score (damage, spotting damage, penetrations, kills and
 * support in one number, `scoreOf`), the enemies they knocked out and how many times they were knocked out; each
 * team sorted by score. A person at the controls (online: everyone connected) has a mark before the name. The
 * detail is on the result screen and in the statistics.
 */
export class Scoreboard {
	private timer = 0

	update(dt: number, visible: boolean, tanks: Tank[], player: Tank) {
		this.timer -= dt
		if (!visible) {
			show($('scores'), false)
			this.timer = 0
			return
		}
		if (this.timer > 0) return
		this.timer = HUD.scoreboard.refresh
		const el = $('scores')
		show(el, true)
		const rows = tanks.map((t) => ({ t, score: scoreOf(t) }))
		rows.sort((a, b) => a.t.team - b.t.team || b.score - a.score)
		const head = `<tr>${HEADER()
			.map((h) => `<th>${h}</th>`)
			.join('')}</tr>`
		el.innerHTML = `<table>${head}${rows.map((r) => rowHtml(r.t, player, r.score)).join('')}</table>`
	}
}
