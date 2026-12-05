import { HUD, NATION_LABEL, SCOREBOARD_HEADER, SCOREBOARD_LOSSES } from '@game/config'
import type { Tank } from '@game/tank/tank'
import { $, show } from './dom'

function rowHtml(t: Tank, player: Tank, losses: boolean): string {
	const cls = `${t === player ? 'me' : ''} ${t.alive ? '' : 'dead'}`
	const cells = [
		`<td class="${t.def.nation}">${NATION_LABEL[t.def.nation]}</td>`,
		`<td>${t.name}${t.alive ? '' : ' †'}</td>`,
		`<td>${t.def.name}</td>`,
		`<td>${Math.round(t.damageDealt)}</td>`,
		`<td>${Math.round(t.stats.assist)}</td>`,
		`<td>${Math.round(t.stats.blocked)}</td>`,
		`<td>${t.kills}</td>`,
		`<td>${t.spots}</td>`,
	]
	if (losses) cells.push(`<td>${t.deaths}</td>`)
	return `<tr class="${cls}">${cells.join('')}</tr>`
}

/** The Tab score table: both teams sorted by damage dealt. A mode with returns adds the vehicles each tanker has lost. */
export class Scoreboard {
	private timer = 0

	update(dt: number, visible: boolean, tanks: Tank[], player: Tank, losses: boolean) {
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
		const rows = [...tanks].sort((a, b) => a.team - b.team || b.damageDealt - a.damageDealt)
		const titles = losses ? [...SCOREBOARD_HEADER, SCOREBOARD_LOSSES] : SCOREBOARD_HEADER
		const head = `<tr>${titles.map((h) => `<th>${h}</th>`).join('')}</tr>`
		el.innerHTML = `<table>${head}${rows.map((t) => rowHtml(t, player, losses)).join('')}</table>`
	}
}
