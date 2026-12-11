import { CAREER_MEDALS, COMBAT, MEDALS, TANKS, type Nation, type Role } from '@game/config'
import { experienceOf, standingAt } from '@game/match/rank'
import { CAREER_MEDAL_IDS, careerMedals, MEDAL_IDS, type CareerMedalId } from '@game/match/medals'
import { careerTotals, type Records, type TankRecord } from '../app/records'
import { lang, num as format, t } from '../i18n'
import { medalName, nationName, rankName, roleName, vehicleName } from '../i18n/names'
import { medalIcon } from './medalIcon'
import { nationFlag } from './nationFlag'
import { rankIcon } from './rankIcon'
import { VehicleSpin } from './vehicleSpin'

const num = (v: number) => format(Math.round(v))
/** A share in the language's way (50 % / 50%). */
const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })
/** A per-battle count with one decimal (1,5 / 1.5). */
const tenths = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const per = (a: number, b: number) => (b ? a / b : 0)
const pct = (a: number, b: number) => (b ? percent.format(a / b) : '—')
const dec = (v: number) => tenths.format(v)

// i18next checks literal keys; these are built from ids
const tr = t as unknown as (key: string, opts?: Record<string, unknown>) => string

const ROLES: readonly Role[] = ['light', 'medium', 'heavy', 'td', 'spg']
const NATIONS: readonly Nation[] = ['ussr', 'germany']

/** The numbers over a vehicle's portrait on its card: battles, win rate and kills. */
export function recordBadge(r: TankRecord): string {
	const row = (label: string, value: string) => `<span>${label} <b>${value}</b></span>`
	return (
		row(t('profile.stats.badge.battles'), num(r.battles)) +
		row(t('profile.stats.badge.wins'), pct(r.wins, r.battles)) +
		row(t('profile.stats.badge.kills'), num(r.kills))
	)
}

/** What it takes to win a medal, in one line (the numbers are the game's own: `MEDALS`). */
function medalHow(id: string): string {
	if (id in CAREER_MEDALS) return tr(`game.medals.${id}.how`, { n: num(CAREER_MEDALS[id as CareerMedalId]) })
	const m = MEDALS
	const count: Record<string, number> = {
		kolobanov: m.kolobanov,
		warrior: m.warrior,
		mainCaliber: m.mainCaliber,
		sniper: m.sniper,
		scout: m.scout,
		support: m.support,
		steelWall: m.steelWall,
		invader: m.invader,
		defender: m.defender,
		critMaster: m.critMaster,
		shoulder: m.shoulder,
	}
	// `count` picks the phrase's plural form, `n` is the number as written
	return tr(`game.medals.${id}.how`, {
		count: count[id] ?? 0,
		n: num(count[id] ?? 0),
		hits: m.steelWallHits,
		range: COMBAT.longShot,
	})
}

/** A summed record over `list`: its medals are those of the battles and those of a career, counted from the totals. */
function total(list: TankRecord[]) {
	const sum = (pick: (r: TankRecord) => number) => list.reduce((s, r) => s + pick(r), 0)
	const medals: Record<string, number> = {}
	for (const r of list) for (const [id, n] of Object.entries(r.medals)) medals[id] = (medals[id] ?? 0) + n
	Object.assign(medals, careerMedals(careerTotals(list)))
	return {
		battles: sum((r) => r.battles),
		wins: sum((r) => r.wins),
		kills: sum((r) => r.kills),
		shots: sum((r) => r.shots),
		hits: sum((r) => r.hits),
		medals,
		medalCount: Object.values(medals).reduce((s, n) => s + n, 0),
	}
}

/** The icons of the totals, in a 24 × 24 box, flat; holes by the even-odd rule. */
const ICON = {
	// Two sabres crossed
	battles:
		'M2.5,2.5 H5 L15,12.5 L12.5,15 L2.5,5 Z M11,16.5 L16.5,11 L18,12.5 L12.5,18 Z M15.5,17 L17,15.5 L21,19.5 L19.5,21 Z M21.5,2.5 H19 L9,12.5 L11.5,15 L21.5,5 Z M13,16.5 L7.5,11 L6,12.5 L11.5,18 Z M8.5,17 L7,15.5 L3,19.5 L4.5,21 Z',
	// A cup
	wins: 'M6,2 H18 V8 C18,11.5 15.5,14 12,14 C8.5,14 6,11.5 6,8 Z M2,3.5 H6 V5.5 H4 C4,7.5 5,9 6.6,9.6 L6.2,11.4 C3.6,10.6 2,8.4 2,5.5 Z M22,3.5 H18 V5.5 H20 C20,7.5 19,9 17.4,9.6 L17.8,11.4 C20.4,10.6 22,8.4 22,5.5 Z M10.5,14 H13.5 V18 H10.5 Z M7,18.5 H17 V22 H7 Z',
	// A tank: the turret with its gun over the hull, the tracks with their wheels
	kills: 'M7.5,6.5 H14 L15.6,10.5 H6.5 Z M14.6,7.6 H23.5 V9.2 H15.2 Z M3.5,11 H20 L22,14 H1.5 Z M1.5,15 H22.5 L20.5,19.5 H3.5 Z M5,17.2 a1.2,1.2 0 1 0 2.4,0 a1.2,1.2 0 1 0 -2.4,0 Z M8.8,17.2 a1.2,1.2 0 1 0 2.4,0 a1.2,1.2 0 1 0 -2.4,0 Z M12.6,17.2 a1.2,1.2 0 1 0 2.4,0 a1.2,1.2 0 1 0 -2.4,0 Z M16.4,17.2 a1.2,1.2 0 1 0 2.4,0 a1.2,1.2 0 1 0 -2.4,0 Z',
	// A sight
	accuracy:
		'M3,12 a9,9 0 1 0 18,0 a9,9 0 1 0 -18,0 Z M5.2,12 a6.8,6.8 0 1 0 13.6,0 a6.8,6.8 0 1 0 -13.6,0 Z M11,6.2 H13 V9.6 H11 Z M11,14.4 H13 V17.8 H11 Z M6.2,11 H9.6 V13 H6.2 Z M14.4,11 H17.8 V13 H14.4 Z M11,0.5 H13 V3 H11 Z M11,21 H13 V23.5 H11 Z M0.5,11 H3 V13 H0.5 Z M21,11 H23.5 V13 H21 Z M10.8,12 a1.2,1.2 0 1 0 2.4,0 a1.2,1.2 0 1 0 -2.4,0 Z',
	// A medal with a star
	medals: 'M6,1 H10.5 L12,4.6 L13.5,1 H18 L14.6,8.4 H9.4 Z M4.5,15.8 a7.5,7.5 0 1 0 15,0 a7.5,7.5 0 1 0 -15,0 Z M12,11.4 L13.3,14.1 L16.3,14.4 L14,16.4 L14.7,19.4 L12,17.8 L9.3,19.4 L10,16.4 L7.7,14.4 L10.7,14.1 Z',
}

/** A total: an icon, the number under it, a short caption under the number. */
const tile = (icon: keyof typeof ICON, value: string) =>
	`<div class="ctile"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[icon]}"/></svg>` +
	`<b>${value}</b><span>${tr(`profile.stats.summary.${icon}`)}</span></div>`

/** The totals over every vehicle played. */
function totalsHtml(list: TankRecord[]): string {
	const s = total(list)
	return (
		`<div class="ctiles">` +
		tile('battles', num(s.battles)) +
		tile('wins', pct(s.wins, s.battles)) +
		tile('kills', num(s.kills)) +
		tile('accuracy', pct(s.hits, s.shots)) +
		tile('medals', num(s.medalCount)) +
		`</div>`
	)
}

/**
 * The player's rank: the badge, the rank and the level, and how far the level has come. A panel of the history, or
 * (`panel` false) a block of the player's card beside it.
 */
export function rankHtml(list: TankRecord[], panel = true): string {
	const s = standingAt(experienceOf(list))
	const progress = s.need
		? t('profile.rank.progress', { into: num(s.into), need: num(s.need) })
		: t('profile.rank.top')
	const left = s.need ? `<span>${t('profile.rank.left', { n: num(s.need - s.into) })}</span>` : ''
	return (
		`<section class="${panel ? 'gpanel ' : ''}crank">${rankIcon(s)}` +
		`<div class="who"><b>${rankName(s.rank)}</b><small>${t('profile.rank.level', { n: s.level })}</small></div>` +
		`<div class="bar"><div class="track"><i style="width:${s.need ? Math.round((s.into / s.need) * 100) : 100}%"></i></div>` +
		`<small><span>${progress}</span>${left}</small></div></section>`
	)
}

/** The best single battles, each with the vehicle it was fought on, and the vehicle fought on most. */
function bestHtml(records: Records): string {
	const best = (pick: (r: TankRecord) => number) => {
		let id = ''
		for (const k of Object.keys(records)) if (!id || pick(records[k]) > pick(records[id])) id = k
		return { value: pick(records[id]), vehicle: vehicleName(TANKS[id]) }
	}
	const row = (label: string, b: { value: number; vehicle: string }) =>
		`<div class="brow"><span>${label}</span><b>${num(b.value)}</b><small>${b.vehicle}</small></div>`
	return (
		`<section class="gpanel best"><h2>${t('profile.stats.best')}</h2>` +
		row(
			t('profile.stats.bestDamage'),
			best((r) => r.bestDamage),
		) +
		row(
			t('profile.stats.bestKills'),
			best((r) => r.bestKills),
		) +
		row(
			t('profile.stats.bestScore'),
			best((r) => r.bestScore),
		) +
		row(
			t('profile.stats.mostPlayed'),
			best((r) => r.battles),
		) +
		`</section>`
	)
}

/** The battles by class and by side: a bar each, with the share won. */
function splitHtml(records: Records): string {
	const ids = Object.keys(records)
	const of = (match: (id: string) => boolean) => total(ids.filter(match).map((id) => records[id]))
	const all = of(() => true).battles
	const bar = (label: string, s: ReturnType<typeof of>, cls = '') =>
		`<div class="split ${cls}"><span>${label}</span><div class="track"><i style="width:${((per(s.battles, all) * 100) | 0) + '%'}"></i></div>` +
		`<b>${num(s.battles)}</b><small>${s.battles ? t('profile.stats.winShare', { share: pct(s.wins, s.battles) }) : ''}</small></div>`
	const roles = ROLES.map((r) =>
		bar(
			roleName(r),
			of((id) => TANKS[id].role === r),
		),
	)
	const nations = NATIONS.map((n) =>
		bar(
			nationName(n),
			of((id) => TANKS[id].nation === n),
			n,
		),
	)
	return (
		`<section class="gpanel splits"><h2>${t('profile.stats.byClass')}</h2>${roles.join('')}` +
		`<h3>${t('profile.stats.byNation')}</h3>${nations.join('')}</section>`
	)
}

/** Every medal the game gives: those won with their count, the rest dimmed, each with what it takes. */
function medalsHtml(list: TankRecord[]): string {
	const won = total(list).medals
	const all = [...MEDAL_IDS, ...CAREER_MEDAL_IDS]
	const cards = all.map((id) => {
		const n = won[id] ?? 0
		const how = medalHow(id)
		return (
			`<div class="mcard${n ? '' : ' none'}" title="${how}">${medalIcon(id)}` +
			`<b>${medalName(id)}</b><small>${how}</small>` +
			`${n ? `<span class="count">×${num(n)}</span>` : ''}</div>`
		)
	})
	return (
		`<section class="gpanel"><h2>${t('profile.stats.medals')} <small>${t('profile.stats.medalsWon', {
			won: all.filter((id) => won[id]).length,
			all: all.length,
		})}</small></h2>` +
		`<div class="mcards">${cards.join('')}</div>` +
		`</section>`
	)
}

/** The vehicles table's columns: how each sorts (a vehicle's name in the language's order, the rest by value). */
const COLUMNS = ['vehicle', 'battles', 'wins', 'kills', 'accuracy', 'bestDamage', 'medals'] as const
type Column = (typeof COLUMNS)[number]

const medalCount = (r: TankRecord) => Object.values(r.medals).reduce((s, n) => s + n, 0)

const SORT: Record<Exclude<Column, 'vehicle'>, (r: TankRecord) => number> = {
	battles: (r) => r.battles,
	wins: (r) => per(r.wins, r.battles),
	kills: (r) => r.kills,
	accuracy: (r) => per(r.hits, r.shots),
	bestDamage: (r) => r.bestDamage,
	medals: medalCount,
}

/** The vehicles in the table's order: by `column`, largest first (`up`: smallest first; names A to Z). */
function sorted(records: Records, column: Column, up: boolean): string[] {
	const ids = Object.keys(records)
	const by =
		column === 'vehicle'
			? (a: string, b: string) => vehicleName(TANKS[a]).localeCompare(vehicleName(TANKS[b]), lang)
			: (a: string, b: string) =>
					SORT[column](records[b]) - SORT[column](records[a]) || records[b].battles - records[a].battles
	ids.sort(by)
	return column === 'vehicle' ? (up ? ids : ids.reverse()) : up ? ids.reverse() : ids
}

/** The vehicles fought on, a row each (a click picks one); the header sorts. */
function tableHtml(ids: string[], records: Records, selected: string, column: Column, up: boolean): string {
	const rows = ids.map((id) => {
		const r = records[id]
		const d = TANKS[id]
		const medals = medalCount(r)
		return (
			`<tr data-id="${id}" tabindex="0" class="${d.nation}${id === selected ? ' on' : ''}">` +
			`<td>${nationFlag(d.nation)}${vehicleName(d)} <small>${roleName(d.role)}</small></td><td>${num(r.battles)}</td>` +
			`<td>${pct(r.wins, r.battles)}</td><td>${num(r.kills)}</td><td>${pct(r.hits, r.shots)}</td>` +
			`<td>${num(r.bestDamage)}</td><td>${medals ? num(medals) : '—'}</td></tr>`
		)
	})
	const th = (key: Column) =>
		`<th data-sort="${key}"${key === column ? ` class="${up ? 'up' : 'down'}"` : ''}>` +
		`${tr(`profile.stats.table.${key}`)}<i></i></th>`
	return `<table class="vtable"><thead><tr>${COLUMNS.map(th).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

/** One of a vehicle's numbers: the value, what it is, and a dim line about it. */
const cell = (label: string, value: string, note = '') =>
	`<div class="vtile"><b>${value}</b><span>${label}</span>${note ? `<small>${note}</small>` : ''}</div>`

/**
 * Everything kept about one vehicle in a panel: on the left its model turning under its name (nation, class and last
 * battle under it), on the right its numbers.
 */
function detailHtml(id: string, r: TankRecord): string {
	const d = TANKS[id]
	const n = r.battles
	const losses = n - r.wins - r.draws
	const last = r.lastPlayed ? new Date(r.lastPlayed).toLocaleDateString(lang) : '—'
	return (
		`<div class="vbody"><div class="vmodel"><div class="vname"><h2>${vehicleName(d)}</h2>` +
		`<small>${nationName(d.nation)} · ${roleName(d.role)} · ${t('profile.stats.detail.lastBattle', { date: last })}</small></div></div>` +
		`<div class="vstats"><div class="vtiles">` +
		cell(
			t('profile.stats.detail.battles'),
			num(n),
			t('profile.stats.detail.battlesNote', { losses: num(losses), draws: num(r.draws) }),
		) +
		cell(
			t('profile.stats.detail.wins'),
			pct(r.wins, n),
			t('profile.stats.detail.winsNote', { wins: num(r.wins), battles: num(n) }),
		) +
		cell(
			t('profile.stats.detail.kills'),
			num(r.kills),
			t('profile.stats.detail.killsNote', { perBattle: dec(per(r.kills, n)), best: num(r.bestKills) }),
		) +
		cell(
			t('profile.stats.detail.damage'),
			num(r.damage),
			t('profile.stats.detail.damageNote', { best: num(r.bestDamage) }),
		) +
		cell(
			t('profile.stats.detail.score'),
			num(r.bestScore),
			t('profile.stats.detail.scoreNote', { support: num(r.support) }),
		) +
		cell(
			t('profile.stats.detail.taken'),
			num(r.taken),
			t('profile.stats.detail.takenNote', { blocked: num(r.blocked) }),
		) +
		cell(
			t('profile.stats.detail.spots'),
			num(r.spots),
			t('profile.stats.detail.spotsNote', { assist: num(r.assist) }),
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
		`</div></div></div>`
	)
}

/**
 * The player's battle history on the statistics page: the totals, the best battles, the
 * battles by class and side, every medal (won or not, with what it takes) and the vehicles fought on (most played
 * first) with the full record of the selected one. Vehicles without battles are not listed.
 */
export class StatsView {
	records: Records = {}
	/** The rank's panel over the totals (off where the player's card beside the history has it). */
	rank = true
	private selected = ''
	private column: Column = 'battles'
	private up = false
	private readonly spin = new VehicleSpin()

	constructor(private readonly el: HTMLElement) {
		el.addEventListener('click', (e) => {
			const target = e.target as HTMLElement
			const sort = target.closest<HTMLElement>('th[data-sort]')?.dataset.sort as Column | undefined
			if (sort) return this.sortBy(sort)
			const id = target.closest<HTMLElement>('tr[data-id]')?.dataset.id
			if (id) this.pick(id)
		})
		el.addEventListener('keydown', (e) => {
			const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-id]')
			if (!row) return
			if (e.code === 'Enter' || e.code === 'Space') {
				e.preventDefault()
				this.pick(row.dataset.id ?? '')
			} else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
				// Up and down the table: the next vehicle is picked and kept in sight under the header
				e.preventDefault()
				const next = (
					e.code === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling
				) as HTMLElement | null
				if (!next?.dataset.id) return
				next.focus({ preventScroll: true })
				this.keepInSight(next)
				this.pick(next.dataset.id)
			}
		})
	}

	/** Show `tankId` if it has battles, otherwise the most played vehicle. */
	select(tankId: string) {
		this.selected = tankId
		this.render()
	}

	/** The page closed: the turning model goes. */
	stop() {
		this.spin.stop()
	}

	render() {
		const ids = Object.keys(this.records).sort((a, b) => this.records[b].battles - this.records[a].battles)
		if (!ids.length) {
			this.spin.stop()
			this.el.innerHTML = `<section class="gpanel"><p class="none">${t('profile.stats.none')}</p></section>`
			return
		}
		if (!this.records[this.selected]) this.selected = ids[0]
		const list = ids.map((id) => this.records[id])
		this.el.innerHTML =
			(this.rank ? rankHtml(list) : '') +
			totalsHtml(list) +
			`<div class="ccols">${bestHtml(this.records)}${splitHtml(this.records)}</div>` +
			medalsHtml(list) +
			`<section class="vehicles"><h2>${t('profile.stats.vehicles')} <small>${tr('profile.stats.vehicleCount', { count: ids.length })}</small></h2>` +
			`<div class="vscroll"></div></section><section class="gpanel vcard"></section>`
		this.table()
		this.detail()
		// The picked vehicle in sight within the table
		const box = this.el.querySelector<HTMLElement>('.vscroll')
		const row = box?.querySelector<HTMLElement>('tr.on')
		if (box && row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2)
	}

	/** Scroll the table just enough for `row` to show below its header. */
	private keepInSight(row: HTMLElement) {
		const box = row.closest<HTMLElement>('.vscroll')
		if (!box) return
		const head = box.querySelector('thead')?.offsetHeight ?? 0
		if (row.offsetTop - head < box.scrollTop) box.scrollTop = row.offsetTop - head
		else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight)
			box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight
	}

	private sortBy(column: Column) {
		// The same column again turns the order over; a new one starts with the largest (names with A)
		this.up = column === this.column ? !this.up : column === 'vehicle'
		this.column = column
		this.table()
	}

	private pick(id: string) {
		if (id === this.selected || !this.records[id]) return
		this.selected = id
		for (const tr of this.el.querySelectorAll('tr[data-id]'))
			tr.classList.toggle('on', (tr as HTMLElement).dataset.id === id)
		this.detail()
	}

	private table() {
		const box = this.el.querySelector<HTMLElement>('.vscroll')
		if (box)
			box.innerHTML = tableHtml(
				sorted(this.records, this.column, this.up),
				this.records,
				this.selected,
				this.column,
				this.up,
			)
	}

	private detail() {
		const box = this.el.querySelector<HTMLElement>('.vcard')
		if (!box) return
		box.innerHTML = detailHtml(this.selected, this.records[this.selected])
		box.querySelector('.vmodel')?.append(this.spin.canvas)
		this.spin.show(TANKS[this.selected])
	}
}
