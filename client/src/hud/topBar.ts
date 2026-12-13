import { CAPTURE, HUD } from '@game/config'
import type { CaptureZone } from '@game/match/capture'
import type { Tank } from '@game/tank/tank'
import { clock } from '../i18n'
import { $, createEl, setAttr, setClass, setStyle, setText, show } from './dom'

const NATION = ['ussr', 'germany'] as const
const SIDES = [
	['teamA', 0],
	['teamB', 1],
] as const

/**
 * The reserves: each side's and what it started with. A breakthrough's: the attackers' reserves,
 * and none for the defenders (Infinity: drawn as «∞»).
 */
export interface FrontScore {
	reserves: readonly [number, number]
	full: readonly [number, number]
	/** A breakthrough's overtime: the clock is out, the battle goes on without returns (the clock blinks). */
	overtime?: boolean
}

/**
 * A point of the strip: a plain disc in its holder's colour with the circle's letter; the capture is an arc around it in
 * the colour of the side taking it (r = 20 of a 48 box, drawn from the top clockwise).
 */
const POINT_SVG =
	'<svg viewBox="0 0 48 48" aria-hidden="true">' +
	'<circle class="track" cx="24" cy="24" r="20"/>' +
	'<circle class="arc" cx="24" cy="24" r="20" pathLength="100" transform="rotate(-90 24 24)"/>' +
	'<circle class="disc" cx="24" cy="24" r="16"/>' +
	'</svg><b></b>'

/**
 * The top of the battle screen, the same in every mode. The clock hangs from the edge of the screen; a bar runs
 * from it to either side (the USSR on the left, Germany on the right) and shrinks toward it, with its number at the
 * far end: the reserves, in a skirmish the vehicles a side has left, one segment each. Under the clock,
 * the battle's capture circles by their letters, each in its holder's colour, with the capture going on around it.
 */
export class TopBar {
	private readonly points: { el: HTMLElement; arc: Element; letter: HTMLElement }[] = []
	private sides: { bar: HTMLElement; num: HTMLElement; team: 0 | 1 }[] | null = null
	/** The round's circles by their letters, sorted once per round (the array is the round's own). */
	private order: CaptureZone[] = []
	private orderOf: readonly CaptureZone[] | null = null

	update(tanks: readonly Tank[], roundLeft: number, front: FrontScore | null, zones: readonly CaptureZone[]) {
		const timer = $('timer')
		setText(timer, clock(Math.floor(roundLeft))) // whole seconds gone, as a clock counts down
		setClass(timer, front?.overtime ? 'overtime' : '')
		this.sides ??= SIDES.map(([id, team]) => {
			const el = $(id)
			return {
				bar: el.querySelector<HTMLElement>('.bar') ?? el,
				num: el.querySelector<HTMLElement>('b') ?? el,
				team,
			}
		})
		for (const { bar, num, team } of this.sides) {
			if (front) this.reserves(bar, num, front.reserves[team], front.full[team])
			else this.vehicles(bar, num, tanks, team)
		}
		this.strip(zones)
	}

	/** One fill that runs down toward the clock; the bar blinks when little is left. */
	private reserves(bar: HTMLElement, num: HTMLElement, left: number, full: number) {
		if (bar.childElementCount !== 1) bar.innerHTML = '<i></i>'
		// A side that is not counted (a breakthrough's defenders: they come back for as long as the battle lasts)
		if (left === Infinity) {
			setStyle(bar.firstElementChild as HTMLElement, 'width', '100%')
			setClass(bar, 'bar endless')
			setText(num, '∞')
			return
		}
		setStyle(bar.firstElementChild as HTMLElement, 'width', `${((left / full) * 100).toFixed(1)}%`)
		setClass(bar, Math.ceil(left) <= full * HUD.top.lowShare ? 'bar low' : 'bar')
		setText(num, String(Math.ceil(left)))
	}

	/** One segment per vehicle of the side: the ones still in the battle are lit from the clock outward. */
	private vehicles(bar: HTMLElement, num: HTMLElement, tanks: readonly Tank[], team: 0 | 1) {
		let total = 0
		let alive = 0
		for (const t of tanks) {
			if (t.team !== team) continue
			total++
			if (t.alive) alive++
		}
		if (bar.childElementCount !== total) bar.innerHTML = '<i></i>'.repeat(total)
		setClass(bar, 'bar pips')
		for (let i = 0; i < total; i++) setClass(bar.children[i] as HTMLElement, i < alive ? '' : 'out')
		setText(num, String(alive))
	}

	private strip(zones: readonly CaptureZone[]) {
		const root = $('zones')
		if (this.orderOf !== zones) {
			// A base nobody can take («Рубеж», Line) is not on the strip: there is nothing to take or lose
			this.order = zones.filter((z) => !z.fixed).sort((a, b) => a.label.localeCompare(b.label))
			this.orderOf = zones
		}
		const order = this.order
		while (this.points.length < order.length) {
			const el = createEl('div', 'zone', root)
			el.innerHTML = POINT_SVG
			const arc = el.querySelector('.arc') ?? el
			this.points.push({ el, arc, letter: el.querySelector<HTMLElement>('b') ?? el })
		}
		this.points.forEach(({ el, arc, letter }, i) => {
			const z = order[i]
			show(el, !!z)
			if (!z) return
			const taking = z.capturing !== null && z.points > 0
			const owner = z.owner === -1 ? 'none' : NATION[z.owner]
			const by = taking && z.capturing !== null ? ` taking by-${NATION[z.capturing]}` : ''
			setClass(el, `zone ${owner}${by}${z.contested ? ' frozen' : ''}${z.locked ? ' locked' : ''}`)
			setText(letter, z.label)
			setAttr(arc, 'stroke-dasharray', `${((z.points / CAPTURE.points) * 100).toFixed(1)} 100`)
		})
	}

	reset() {
		for (const p of this.points) p.el.remove()
		this.points.length = 0
		this.orderOf = null
	}
}
