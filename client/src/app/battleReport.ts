import type { HitResult } from '@game/combat/armor'
import type { SplashHit } from '@game/combat/shells'
import type { Tank } from '@game/tank/tank'
import { hitPlace } from './messages'
import type { ShotTotals } from '@game/tank/crew'
import { lang, num, t } from '../i18n'
import { tankName, vehicleName } from '../i18n/names'
import { esc } from '../hud/scoreboard'

/** The player's exchange with one enemy vehicle, one way. */
interface Row {
	tank: Tank
	hits: number
	pens: number
	ricochets: number
	/** Hits the armour stopped (no penetration, no ricochet). */
	blocked: number
	damage: number
	/** Module and crew criticals. */
	crits: number
	/** Times it was knocked out (more than once only where tanks come back). */
	kills: number
	/** Where the shells landed: «башня», «нижний лист» (turret, lower plate), … with a count. */
	places: Map<string, number>
}

const r = Math.round
const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 0 })
const pct = (a: number, b: number) => (b ? percent.format(a / b) : '—')

/** After-battle breakdown: every hit the player made and took, per enemy vehicle, and the shot totals. */
export class BattleReport {
	private shots = 0
	private readonly dealt = new Map<Tank, Row>()
	private readonly taken = new Map<Tank, Row>()

	reset() {
		this.shots = 0
		this.dealt.clear()
		this.taken.clear()
	}

	shot() {
		this.shots++
	}

	/** A direct hit by or on the player (friendly fire is left out). */
	hit(target: Tank, by: Tank, player: Tank, hit: HitResult) {
		if (target.team === by.team) return
		const row = by === player ? this.row(this.dealt, target) : target === player ? this.row(this.taken, by) : null
		if (!row) return
		row.hits++
		if (hit.penetrated) row.pens++
		else if (hit.ricochet) row.ricochets++
		else if (hit.damage <= 0) row.blocked++
		row.damage += hit.damage
		if (hit.crew || hit.ammoRack || hit.gunHit || hit.engine || hit.ring || hit.fire || hit.tracked) row.crits++
		const place = hitPlace(hit)
		row.places.set(place, (row.places.get(place) ?? 0) + 1)
	}

	/** HE splash by or on the player: its damage, and what its fragments broke. */
	splash(target: Tank, by: Tank, player: Tank, hit: SplashHit) {
		if (target.team === by.team) return
		const row = by === player ? this.row(this.dealt, target) : target === player ? this.row(this.taken, by) : null
		if (!row) return
		row.damage += hit.dmg
		if (hit.tracked || hit.ring || hit.crew.length) row.crits++
	}

	destroyed(t: Tank, by: Tank | null, player: Tank) {
		if (!by || by.team === t.team) return
		if (by === player) this.row(this.dealt, t).kills++
		else if (t === player) this.row(this.taken, by).kills++
	}

	/** The player's shooting: shots fired, direct hits on enemies and penetrations. */
	totals(): ShotTotals {
		let hits = 0
		let pens = 0
		for (const x of this.dealt.values()) {
			hits += x.hits
			pens += x.pens
		}
		return { shots: this.shots, hits, pens }
	}

	/**
	 * The breakdown for the garage, or '' when the player neither fired nor was hit; `score`: what the battle score is
	 * made of, a line over it.
	 */
	html(score = ''): string {
		if (!this.shots && !this.taken.size) return ''
		const dealt = [...this.dealt.values()]
		const { hits, pens } = this.totals()
		const totals = t('battle.report.totals', {
			shots: num(this.shots),
			hits: num(hits),
			hitShare: pct(hits, this.shots),
			pens: num(pens),
			penShare: pct(pens, hits),
			dealt: num(r(dealt.reduce((s, x) => s + x.damage, 0))),
			taken: num(r([...this.taken.values()].reduce((s, x) => s + x.damage, 0))),
		})
		return (
			(score ? `<div class="totals">${score}</div>` : '') +
			`<div class="totals">${totals}</div>` +
			table(t('battle.report.dealt'), t('battle.report.target'), dealt, 'kill') +
			table(t('battle.report.taken'), t('battle.report.shooter'), [...this.taken.values()], 'killer')
		)
	}

	private row(map: Map<Tank, Row>, tank: Tank): Row {
		let row = map.get(tank)
		if (!row) {
			row = {
				tank,
				hits: 0,
				pens: 0,
				ricochets: 0,
				blocked: 0,
				damage: 0,
				crits: 0,
				kills: 0,
				places: new Map(),
			}
			map.set(tank, row)
		}
		return row
	}
}

/** The table's columns after the vehicle, each a key of `battle.report.col`. */
const COLUMNS = ['hits', 'pens', 'ricochets', 'blocked', 'crits', 'damage', 'where'] as const

/** One side of the exchange; the row of a kill gets `killClass` (our kill, or the one who killed us). */
function table(title: string, who: string, rows: Row[], killClass: string): string {
	if (!rows.length) return `<h3>${title}</h3><div class="none">${t('battle.report.none')}</div>`
	rows.sort((a, b) => b.damage - a.damage)
	const body = rows
		.map((x) => {
			const places = [...x.places].map(([p, n]) => (n > 1 ? `${p} ×${n}` : p)).join(', ')
			return (
				`<tr${x.kills ? ` class="${killClass}"` : ''}><td>${esc(tankName(x.tank.name))} <small>${vehicleName(x.tank.def)}</small></td>` +
				`<td>${x.hits}</td><td>${x.pens}</td><td>${x.ricochets}</td><td>${x.blocked}</td><td>${x.crits}</td>` +
				`<td>${r(x.damage)}</td><td>${places || '—'}</td><td>${x.kills > 1 ? `✕ ×${x.kills}` : x.kills ? '✕' : ''}</td></tr>`
			)
		})
		.join('')
	const cols = COLUMNS.map((c) => `<th>${t(`battle.report.col.${c}`)}</th>`).join('')
	return `<h3>${title}</h3><table><tr><th>${who}</th>${cols}<th></th></tr>${body}</table>`
}
