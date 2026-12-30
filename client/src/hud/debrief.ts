import { TANKS, UNLOCKS } from '@game/config'
import { vehicleStanding } from '@game/match/progress'
import { standingAt } from '@game/match/rank'
import type { ExchangeRow } from '../app/battleReport'
import type { BattleSummary, TankerRow } from '../app/battleSummary'
import { cap, num, pct, t } from '../i18n'
import {
	careerMedalWhy,
	medalName,
	medalWhy,
	modeName,
	nationName,
	rankName,
	roleName,
	tankName,
	vehicleName,
} from '../i18n/names'
import { touchDevice } from '../touch'
import { $, escape } from './dom'
import { medalIcon } from './medalIcon'
import { Modal } from './modal'
import { portraitOf } from './portraits'
import { rankIcon } from './rankIcon'
import { whoMark } from './scoreboard'

// i18next checks literal keys; these are built from ids
const tr = t as unknown as (key: string, opts?: Record<string, unknown>) => string

/**
 * When each part comes in, s from the start (the battle's summary plays like the end of a round in Battlefield:
 * the outcome, then the numbers counting up, the medals one by one, the score part by part, then the rest).
 */
const AT = {
	head: 0,
	numbers: 0.7,
	tileStep: 0.12,
	tileCount: 0.9,
	/** The score's first part, s after its title. */
	scoreRow: 0.3,
	scoreStep: 0.4,
	count: 0.55,
	medalStep: 0.3,
	/** The sides and the exchange, lower on the page: while the score still counts. */
	rest: 0.6,
}

/** An element that comes in at `at` s: `data-at`; a number that counts up to `data-to` over `data-dur` s from then. */
const at = (s: number) => `data-at="${s.toFixed(2)}"`
const counter = (to: number, from: number, dur: number, fmt: 'n' | 'pct' | 'plus' | 'share' = 'n') =>
	`<b class="count" data-at="${from.toFixed(2)}" data-to="${to}" data-dur="${dur}" data-fmt="${fmt}">0</b>`

function format(v: number, fmt: string): string {
	if (fmt === 'pct') return pct(v / 100)
	const sign = v < 0 ? '−' : '+'
	if (fmt === 'share') return `${sign}${pct(Math.abs(Math.round(v)) / 100)}`
	if (fmt === 'plus') return `${sign}${num(Math.abs(Math.round(v)))}`
	return num(Math.round(v))
}

/** The outcome in big letters, why, and what was fought: the mode, the map and the vehicle. */
function headHtml(s: BattleSummary): string {
	const d = TANKS[s.vehicle]
	const result = s.left ? t('debrief.left') : s.reason
	return (
		`<header class="dhead ${s.result}" ${at(AT.head)}>` +
		`<span class="kicker">${cap(modeName(s.mode))} · ${s.map}${s.online ? ` · ${t('debrief.online')}` : ''}</span>` +
		`<h3 class="outcome">${tr(`battle.result.${s.result}`)}</h3><i class="rule"></i>` +
		`<p class="reason">${result}</p>` +
		`<p class="vehicle"><span class="${d.nation}">${nationName(d.nation)}</span> · ${vehicleName(d)} · ${roleName(d.role)}</p>` +
		`</header>`
	)
}

/**
 * The score from `start`, on the page across its width: the total large in the middle, under it a column per part
 * (what was done and the points for it; last, what the battle added to them: for the victory, for a battle with
 * people), the parts coming in one by one while the total counts up with them.
 */
function scoreHtml(s: BattleSummary, record: boolean, start: number): string {
	const first = start + AT.scoreRow
	const parts = s.parts.map((p, i) => {
		const from = first + i * AT.scoreStep
		// What the battle added (a victory, a battle with people) or took (left): its share in place of a count
		const bonus = p.key === 'win' || p.key === 'company' || p.key === 'left'
		return (
			`<div class="spart${p.points ? '' : ' zero'}${p.points < 0 ? ' minus' : ''}" ${at(from)}><span>${tr(`debrief.score.${p.key}`)}</span>` +
			`${counter(p.count, from, AT.count, bonus ? 'share' : 'n')}${counter(p.points, from, AT.count, 'plus')}</div>`
		)
	})
	const end = first + s.parts.length * AT.scoreStep
	return (
		`<section class="dscore" ${at(start)}><h2><span>${t('debrief.score.title')}</span></h2>` +
		`<div class="total">${counter(s.score, first, end - first + AT.count)}` +
		(record ? `<em class="best" ${at(end + AT.count)}>${t('debrief.record')}</em>` : '') +
		`</div><div class="sparts">${parts.join('')}</div></section>`
	)
}

/**
 * The player's rank after the battle: the badge, the rank and the level, and the level's bar filling from where it
 * stood by what the battle brought; a new level or rank is called out. Nothing for a battle that does not count.
 */
function rankHtml(s: BattleSummary, start: number): string {
	if (s.xpBefore === null) return ''
	const was = standingAt(s.xpBefore)
	const now = standingAt(s.xpBefore + s.score)
	const share = (into: number, need: number) => (need ? Math.round((into / need) * 100) : 100)
	const up = now.level > was.level
	const news = now.rank !== was.rank ? t('debrief.rank.newRank') : up ? t('debrief.rank.newLevel') : ''
	const left = now.need ? t('debrief.rank.left', { n: num(now.need - now.into) }) : t('profile.rank.top')
	return (
		`<section class="drank" ${at(start)}>${rankIcon(now)}` +
		`<div class="who"><b>${rankName(now.rank)}</b><small>${t('profile.rank.level', { n: now.level })}</small></div>` +
		`<div class="bar"><div class="track"><i style="--from:${up ? 0 : share(was.into, was.need)}%;--to:${share(now.into, now.need)}%"></i></div>` +
		`<small><span>${t('debrief.rank.gain', { n: num(s.score) })}</span><span>${left}</span></small></div>` +
		(news ? `<em class="best">${news}</em>` : '') +
		`</section>`
	)
}

/**
 * The vehicle's level after the battle, under the rank and drawn the same: its picture, the name and the level, the
 * bar filling by what the battle brought. A new level is called out with what it gives: a point of tuning, and the
 * vehicle it opens when it is the level the next one of the line waits for.
 */
function vehicleHtml(s: BattleSummary, start: number): string {
	if (s.xpBefore === null) return ''
	const xp = s.before?.score ?? 0
	const was = vehicleStanding(xp)
	const now = vehicleStanding(xp + s.score)
	const share = (into: number, need: number) => (need ? Math.round((into / need) * 100) : 100)
	const up = now.level > was.level
	const opened = Object.entries(UNLOCKS.of)
		.filter(([, u]) => 'after' in u && u.after === s.vehicle)
		.map(([id]) => vehicleName(TANKS[id]))
	const opens = was.level < UNLOCKS.lineLevel && now.level >= UNLOCKS.lineLevel && opened.length > 0
	const news = opens
		? t('debrief.vehicle.opened', { vehicles: opened.join(', ') })
		: up
			? t('debrief.vehicle.newLevel', { count: now.level - was.level })
			: ''
	const left = now.need ? t('debrief.rank.left', { n: num(now.need - now.into) }) : t('debrief.vehicle.top')
	const picture = portraitOf(s.vehicle)
	return (
		`<section class="drank dvehicle" ${at(start)}>` +
		(picture ? `<img class="rankicon" src="${picture}" alt="" />` : '<span class="rankicon"></span>') +
		`<div class="who"><b>${vehicleName(TANKS[s.vehicle])}</b><small>${t('garage.tuning.level', { n: num(now.level) })}</small></div>` +
		`<div class="bar"><div class="track"><i style="--from:${up ? 0 : share(was.into, was.need)}%;--to:${share(now.into, now.need)}%"></i></div>` +
		`<small><span>${t('debrief.rank.gain', { n: num(s.score) })}</span><span>${left}</span></small></div>` +
		(news ? `<em class="best">${news}</em>` : '') +
		`</section>`
	)
}

/** The battle's numbers in a row, counting up; a new best of the vehicle is marked over its number. */
function numbersHtml(s: BattleSummary, start: number): string {
	const b = s.before
	const tiles: [string, number, string, boolean, ('n' | 'pct')?][] = [
		[
			t('debrief.numbers.damage'),
			s.damage,
			t('debrief.numbers.taken', { n: num(s.taken) }),
			!!b && s.damage > b.bestDamage,
		],
		[t('debrief.numbers.kills'), s.kills, '', !!b && s.kills > b.bestKills],
		[t('debrief.numbers.spots'), s.spots, '', false],
		[t('debrief.numbers.assist'), s.assist, '', false],
		[t('debrief.numbers.blocked'), s.blocked, '', false],
		[t('debrief.numbers.accuracy'), s.shots ? Math.round((s.hits / s.shots) * 100) : -1, '', false, 'pct'],
	]
	const html = tiles.map(([label, value, note, best, fmt], i) => {
		const from = start + i * AT.tileStep
		return (
			// −1: nothing to count (no shot fired)
			`<div class="dtile" ${at(from)}>${value < 0 ? '<b class="count">—</b>' : counter(value, from, AT.tileCount, fmt)}` +
			`<span>${label}</span>` +
			(note ? `<small>${note}</small>` : '') +
			(best ? `<em class="best" ${at(from + AT.tileCount)}>${t('debrief.record')}</em>` : '') +
			`</div>`
		)
	})
	return `<div class="dtiles">${html.join('')}</div>`
}

/**
 * The medals of the battle in a row of their own, one after another (nothing without any): the battle's own, then
 * those of a career it brought the player to.
 */
function medalsHtml(s: BattleSummary, start: number): string {
	const medals = [
		...s.medals.map((m) => ({ id: m.id, why: medalWhy(m) })),
		...s.career.map((m) => ({ id: m.id, why: careerMedalWhy(m) })),
	]
	if (!medals.length) return ''
	const cards = medals.map(
		(m, i) =>
			`<div class="dmedal" ${at(start + i * AT.medalStep)}>${medalIcon(m.id)}` +
			`<b>${medalName(m.id)}</b><small>${m.why}</small></div>`,
	)
	return `<div class="dmedals">${cards.join('')}</div>`
}

/** The level of a tanker's vehicle after its name: a bare number, as in the corner of a vehicle's card in the garage. */
const levelMark = (level: number) =>
	`<i class="lvl" title="${t('garage.tuning.level', { n: num(level) })}">${num(level)}</i>`

/** One side of the battle, best score first; the player's row is marked. */
function sideHtml(rows: TankerRow[], team: 0 | 1, won: boolean | null): string {
	const nation = team === 0 ? 'ussr' : 'germany'
	const body = rows
		.filter((r) => r.team === team)
		.map(
			(r, i) =>
				`<tr class="${r.me ? 'me' : ''}${r.alive ? '' : ' dead'}"><td class="place">${i + 1}</td>` +
				`<td>${whoMark(r.human, r.level)}${escape(tankName(r.name))}<small>${vehicleName(TANKS[r.vehicle])}</small>${levelMark(r.vehicleLevel)}</td>` +
				`<td>${num(r.score)}</td><td>${num(r.kills)}</td><td>${num(r.damage)}</td></tr>`,
		)
		.join('')
	const state = won === null ? '' : `<small>${won ? t('battle.result.win') : t('battle.result.loss')}</small>`
	return (
		`<div class="side ${nation}"><h3>${nationName(nation)}${state}</h3><table>` +
		`<tr><th></th><th>${t('debrief.teams.tanker')}</th><th>${t('debrief.teams.score')}</th>` +
		`<th>${t('debrief.teams.kills')}</th><th>${t('debrief.teams.damage')}</th></tr>${body}</table></div>`
	)
}

/** Both sides: the player's on the left. */
function teamsHtml(s: BattleSummary, start: number): string {
	const ours = s.team
	const winner = s.result === 'draw' ? null : s.result === 'win' ? ours : 1 - ours
	const won = (team: number) => (winner === null ? null : winner === team)
	return (
		`<section class="gpanel dteams" ${at(start)}><h2>${t('debrief.teams.title')}</h2><div class="sides">` +
		sideHtml(s.tankers, ours, won(ours)) +
		sideHtml(s.tankers, (1 - ours) as 0 | 1, won(1 - ours)) +
		`</div></section>`
	)
}

/** One side of the exchange of hits with the enemy: a card per vehicle, the most damage first. */
function exchangeHtml(title: string, rows: ExchangeRow[], dealt: boolean): string {
	const top = Math.max(1, ...rows.map((r) => r.damage))
	const sum = rows.reduce((a, r) => a + r.damage, 0)
	const hits = rows.reduce((a, r) => a + r.hits, 0)
	const chip = (key: string, n: number) =>
		n ? `<span class="xchip">${tr(`debrief.exchange.${key}`)} <b>${n}</b></span>` : ''
	const cards = rows.map((r) => {
		const places = r.places.map(([p, n]) => (n > 1 ? `${p} ×${n}` : p)).join(', ')
		const kill = r.kills
			? `<em class="kill">${dealt ? t('debrief.exchange.killed') : t('debrief.exchange.killedYou')}${r.kills > 1 ? ` ×${r.kills}` : ''}</em>`
			: ''
		return (
			`<div class="xcard${r.kills ? ' killed' : ''}"><div class="xtop"><span class="who">${escape(tankName(r.name))}` +
			`<small>${vehicleName(TANKS[r.vehicle])}</small></span>${kill}<b>${num(r.damage)}</b></div>` +
			`<div class="xbar"><i style="width:${Math.round((r.damage / top) * 100)}%"></i></div>` +
			`<div class="chips">${chip('hits', r.hits)}${chip('pens', r.pens)}${chip('ricochets', r.ricochets)}` +
			`${chip('blocked', r.blocked)}${chip('crits', r.crits)}</div>` +
			(places ? `<small class="places">${places}</small>` : '') +
			`</div>`
		)
	})
	return (
		`<div class="xside ${dealt ? 'dealt' : 'taken'}"><h3>${title}` +
		`<small>${t('debrief.exchange.total', { damage: num(sum), hits: num(hits) })}</small></h3>` +
		(cards.length ? cards.join('') : `<p class="none">${t('debrief.exchange.none')}</p>`) +
		`</div>`
	)
}

/**
 * The battle that has just ended, a screen of its own over the garage on the return from it (no address, no top bar):
 * the outcome, the battle's numbers, the medals, the score, both sides and the exchange of hits. It
 * plays in like the end of a round in Battlefield; a click, Space or Enter shows the rest at once, then Esc, Enter or
 * the big «В меню» (To menu) at the very bottom leaves it for the garage.
 */
export class Debrief {
	/** The screen was opened or closed: the garage under it rests while it is covered. */
	onShow: ((on: boolean) => void) | null = null
	private readonly page = $('debriefPage')
	private readonly el = $('debrief')
	private frame = 0
	private start = 0
	private items: HTMLElement[] = []
	private counters: HTMLElement[] = []

	constructor() {
		this.el.addEventListener('click', (e) => {
			if ((e.target as HTMLElement).closest('[data-go]')) this.hide()
			else this.skip()
		})
		window.addEventListener('keydown', (e) => {
			// A key held down (Enter from the result over the field) is one press
			if (!this.isOpen || e.repeat || e.defaultPrevented || Modal.anyOpen()) return
			const enter = e.code === 'Enter' || e.code === 'NumpadEnter'
			if (this.playing && (e.code === 'Space' || enter)) {
				e.preventDefault()
				this.skip()
			} else if (e.code === 'Escape' || (enter && !(e.target as HTMLElement).closest?.('button'))) {
				e.preventDefault()
				this.hide()
			}
		})
	}

	get isOpen(): boolean {
		return this.page.classList.contains('on')
	}

	get playing(): boolean {
		return this.frame !== 0
	}

	/** Show `s` and play it in (at once where the player asks for less motion). */
	show(s: BattleSummary) {
		const record = !!s.before && s.score > s.before.bestScore
		const medals = AT.numbers + 6 * AT.tileStep + 0.3
		const won = s.medals.length + s.career.length
		const score = medals + won * AT.medalStep + (won ? 0.3 : 0)
		const rest = score + AT.scoreRow + Math.min(2, s.parts.length) * AT.scoreStep + AT.rest
		this.el.innerHTML =
			headHtml(s) +
			numbersHtml(s, AT.numbers) +
			medalsHtml(s, medals) +
			scoreHtml(s, record, score) +
			rankHtml(s, rest - 0.3) +
			vehicleHtml(s, rest - 0.15) +
			teamsHtml(s, rest) +
			`<section class="gpanel dexchange" ${at(rest + 0.2)}><h2>${t('debrief.exchange.title')}</h2><div class="xsides">` +
			exchangeHtml(t('debrief.exchange.dealt'), s.dealt, true) +
			exchangeHtml(t('debrief.exchange.taken'), s.received, false) +
			`</div></section>` +
			`<div class="dactions" ${at(rest + 0.4)}>` +
			`<button type="button" class="btn" data-go="garage">${t('page.toMenu')}</button></div>` +
			`<p class="dskip">${t(touchDevice() ? 'debrief.skipTouch' : 'debrief.skip')}</p>`
		this.items = [...this.el.querySelectorAll<HTMLElement>('[data-at]')].filter((e) => !e.dataset.to)
		this.counters = [...this.el.querySelectorAll<HTMLElement>('[data-to]')]
		this.el.classList.add('playing')
		if (!this.isOpen) {
			this.page.classList.add('on')
			this.onShow?.(true)
		}
		// Back to the top, once the page is on screen: a hidden one does not scroll, and it was left at its bottom
		// (the way out is there), where the parts come in last
		this.page.scrollTop = 0
		$('debriefScroll').scrollTop = 0
		cancelAnimationFrame(this.frame)
		this.start = performance.now()
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.skip()
		else this.frame = requestAnimationFrame((now) => this.tick(now))
	}

	hide() {
		cancelAnimationFrame(this.frame)
		this.frame = 0
		this.el.innerHTML = ''
		if (!this.isOpen) return
		this.page.classList.remove('on')
		this.onShow?.(false)
	}
	/** Everything at its end now. */
	skip() {
		if (!this.el.classList.contains('playing')) return
		this.step(Infinity)
		cancelAnimationFrame(this.frame)
		this.frame = 0
		this.el.classList.remove('playing')
	}

	private tick(now: number) {
		const done = this.step((now - this.start) / 1000)
		if (done) {
			this.frame = 0
			this.el.classList.remove('playing')
		} else this.frame = requestAnimationFrame((n) => this.tick(n))
	}

	/** The state at `time` s from the start; true when everything is in. */
	private step(time: number): boolean {
		let done = true
		for (const e of this.items) {
			if (time >= Number(e.dataset.at)) e.classList.add('in')
			else done = false
		}
		for (const e of this.counters) {
			const from = Number(e.dataset.at)
			const k = Math.max(0, Math.min(1, (time - from) / Number(e.dataset.dur)))
			if (k < 1) done = false
			const to = Number(e.dataset.to)
			const text = format(to * (1 - (1 - k) ** 3), e.dataset.fmt ?? 'n')
			if (e.textContent !== text) e.textContent = text
			if (k > 0) e.classList.add('in')
		}
		return done
	}
}
