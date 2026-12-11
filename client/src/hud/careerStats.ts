import { TANKS } from '@game/config'
import type { Records, TankRecord } from '../app/records'
import { lang, num as format, t } from '../i18n'
import { medalName, roleName, vehicleName } from '../i18n/names'
import { $ } from './dom'
import { Modal } from './modal'

const num = (v: number) => format(Math.round(v))
/** A share in the language's way (50 % / 50%). */
const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })
/** A per-battle count with one decimal (1,5 / 1.5). */
const tenths = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const per = (a: number, b: number) => (b ? a / b : 0)
const pct = (a: number, b: number) => (b ? percent.format(a / b) : '—')
const dec = (v: number) => tenths.format(v)

/** The numbers over a vehicle's portrait on its card: battles, win rate and kills. */
export function recordBadge(r: TankRecord): string {
	const row = (label: string, value: string) => `<span>${label} <b>${value}</b></span>`
	return (
		row(t('profile.stats.badge.battles'), num(r.battles)) +
		row(t('profile.stats.badge.wins'), pct(r.wins, r.battles)) +
		row(t('profile.stats.badge.kills'), num(r.kills))
	)
}

const tile = (value: string, label: string) => `<div class="tile"><b>${value}</b><span>${label}</span></div>`
const cell = (label: string, value: string, note = '') =>
	`<div class="cell"><span>${label}</span><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`

/** The totals over every vehicle played. */
function summaryHtml(list: TankRecord[]): string {
	const sum = (pick: (r: TankRecord) => number) => list.reduce((s, r) => s + pick(r), 0)
	const battles = sum((r) => r.battles)
	return (
		`<div class="tiles">` +
		tile(num(battles), t('profile.stats.summary.battles')) +
		tile(
			pct(
				sum((r) => r.wins),
				battles,
			),
			t('profile.stats.summary.wins'),
		) +
		tile(
			num(
				per(
					sum((r) => r.score),
					battles,
				),
			),
			t('profile.stats.summary.avgScore'),
		) +
		tile(
			num(
				per(
					sum((r) => r.damage),
					battles,
				),
			),
			t('profile.stats.summary.avgDamage'),
		) +
		tile(num(sum((r) => r.kills)), t('profile.stats.summary.kills')) +
		tile(num(list.length), t('profile.stats.summary.vehicles')) +
		`</div>`
	)
}

function tableHtml(ids: string[], records: Records, selected: string): string {
	const rows = ids.map((id) => {
		const r = records[id]
		const d = TANKS[id]
		return (
			`<tr data-id="${id}" class="${d.nation}${id === selected ? ' on' : ''}">` +
			`<td>${vehicleName(d)} <small>${roleName(d.role)}</small></td><td>${num(r.battles)}</td>` +
			`<td>${pct(r.wins, r.battles)}</td>` +
			`<td>${num(per(r.score, r.battles))}</td><td>${num(per(r.damage, r.battles))}</td><td>${dec(per(r.kills, r.battles))}</td>` +
			`<td>${pct(r.hits, r.shots)}</td><td>${num(r.bestDamage)}</td></tr>`
		)
	})
	return (
		`<table><tr><th>${t('profile.stats.table.vehicle')}</th><th>${t('profile.stats.table.battles')}</th>` +
		`<th>${t('profile.stats.table.wins')}</th><th>${t('profile.stats.table.avgScore')}</th>` +
		`<th>${t('profile.stats.table.avgDamage')}</th><th>${t('profile.stats.table.killsPerBattle')}</th>` +
		`<th>${t('profile.stats.table.accuracy')}</th><th>${t('profile.stats.table.bestDamage')}</th></tr>` +
		`${rows.join('')}</table>`
	)
}

/** Everything kept about one vehicle. */
function detailHtml(id: string, r: TankRecord): string {
	const d = TANKS[id]
	const n = r.battles
	const losses = n - r.wins - r.draws
	const medals = Object.entries(r.medals)
		.sort((a, b) => b[1] - a[1])
		.map(([id, count]) => `<span class="won">${medalName(id)}${count > 1 ? ` <b>×${count}</b>` : ''}</span>`)
	const last = r.lastPlayed ? new Date(r.lastPlayed).toLocaleDateString(lang) : '—'
	return (
		`<h3>${vehicleName(d)} <small>${roleName(d.role)} · ${t('profile.stats.detail.lastBattle', { date: last })}</small></h3>` +
		`<div class="grid">` +
		cell(
			t('profile.stats.detail.battles'),
			num(n),
			t('profile.stats.detail.battlesNote', {
				wins: num(r.wins),
				share: pct(r.wins, n),
				losses: num(losses),
				draws: num(r.draws),
			}),
		) +
		cell(
			t('profile.stats.detail.score'),
			num(per(r.score, n)),
			t('profile.stats.detail.scoreNote', { support: num(per(r.support, n)), best: num(r.bestScore) }),
		) +
		cell(
			t('profile.stats.detail.damage'),
			num(per(r.damage, n)),
			t('profile.stats.detail.damageNote', { best: num(r.bestDamage), total: num(r.damage) }),
		) +
		cell(
			t('profile.stats.detail.kills'),
			num(r.kills),
			t('profile.stats.detail.killsNote', { perBattle: dec(per(r.kills, n)), best: num(r.bestKills) }),
		) +
		cell(
			t('profile.stats.detail.taken'),
			num(per(r.taken, n)),
			t('profile.stats.detail.takenNote', { blocked: num(per(r.blocked, n)) }),
		) +
		cell(
			t('profile.stats.detail.spots'),
			dec(per(r.spots, n)),
			t('profile.stats.detail.spotsNote', { assist: num(per(r.assist, n)) }),
		) +
		cell(
			t('profile.stats.detail.accuracy'),
			pct(r.hits, r.shots),
			t('profile.stats.detail.accuracyNote', { shots: num(r.shots), hits: num(r.hits) }),
		) +
		cell(
			t('profile.stats.detail.pens'),
			pct(r.pens, r.hits),
			t('profile.stats.detail.pensNote', { pens: num(r.pens) }),
		) +
		`</div>` +
		(medals.length ? `<div class="medals">${medals.join('')}</div>` : '')
	)
}

/**
 * The battle history: totals, a table of the vehicles the player has fought on (most played
 * first) and the full record of the selected one. Vehicles without battles are not listed. Shown in the statistics
 * dialog and on the profile page.
 */
export class StatsView {
	records: Records = {}
	private selected = ''

	constructor(private readonly el: HTMLElement) {
		el.addEventListener('click', (e) => {
			const id = (e.target as HTMLElement).closest<HTMLElement>('tr[data-id]')?.dataset.id
			if (id && id !== this.selected) {
				this.selected = id
				this.render()
			}
		})
	}

	/** Show `tankId` if it has battles, otherwise the most played vehicle. */
	select(tankId: string) {
		this.selected = tankId
		this.render()
	}

	render() {
		const ids = Object.keys(this.records).sort((a, b) => this.records[b].battles - this.records[a].battles)
		if (!ids.length) {
			this.el.innerHTML = `<p class="none">${t('profile.stats.none')}</p>`
			return
		}
		if (!this.records[this.selected]) this.selected = ids[0]
		this.el.innerHTML =
			summaryHtml(ids.map((id) => this.records[id])) +
			tableHtml(ids, this.records, this.selected) +
			detailHtml(this.selected, this.records[this.selected])
	}
}

/** The battle history dialog of the garage. */
export class StatsDialog {
	private readonly modal = new Modal('stats')
	private readonly view = new StatsView($('statsBody'))

	set records(records: Records) {
		this.view.records = records
	}

	/** Open on `tankId` if it has battles, otherwise on the most played vehicle. */
	open(tankId: string) {
		this.view.select(tankId)
		this.modal.open()
	}
}
