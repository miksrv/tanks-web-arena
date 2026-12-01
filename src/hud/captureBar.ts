import { CAPTURE } from '../config'
import type { CaptureZone } from '../game/capture'
import { zoneOf } from '../game/messages'
import type { Tank } from '../tank/tank'
import { $, createEl, setClass, setHtml, setStyle, show } from './dom'

const NATION = ['ussr', 'germany'] as const

/**
 * One bar per base being taken, in the colour of the side taking it (the USSR red, Germany blue). A frontline has no
 * such bars: a strip of its five points (base, А, Б, В, base) in their holders' colours
 * instead, each tile with its own capture bar, blinking while the point is being taken.
 */
export class CaptureBar {
	private readonly bars: { el: HTMLElement; label: HTMLElement; fill: HTMLElement }[] = []
	private readonly chips: { el: HTMLElement; fill: HTMLElement }[] = []

	update(zones: readonly CaptureZone[], player: Tank) {
		const root = $('capture')
		const strip = zones.some((z) => z.label)
		while (this.bars.length < zones.length) {
			const el = createEl('div', 'cap-bar', root)
			const label = createEl('span', '', el)
			const fill = createEl('div', 'fill', createEl('div', 'track', el))
			this.bars.push({ el, label, fill })
		}
		this.bars.forEach(({ el, label, fill }, i) => {
			const z = zones[i]
			const on = !!z && z.points > 0 && z.capturing !== null && !strip
			setStyle(el, 'display', on ? '' : 'none')
			if (!on) return
			const pct = Math.floor((z.points / CAPTURE.points) * 100)
			setClass(el, `cap-bar ${z.capturing === null ? '' : NATION[z.capturing]}${z.contested ? ' frozen' : ''}`)
			setHtml(label, `Захват ${zoneOf(z, player.team)} · ${pct}%${z.contested ? ' · заморожен' : ''}`)
			setStyle(fill, 'width', `${pct}%`)
		})
		this.updateStrip(zones)
	}

	/** The frontline's points from the USSR's base to Germany's, as the bars above them run. */
	private updateStrip(zones: readonly CaptureZone[]) {
		const strip = $('zones')
		const points = zones.filter((z) => z.home !== null || z.label)
		const on = zones.some((z) => z.label)
		show(strip, on, 'flex')
		if (!on) return
		const order = [...points].sort((a, b) => rank(a) - rank(b))
		while (this.chips.length < order.length) {
			const el = createEl('div', 'zone', strip)
			createEl('span', '', el)
			createEl('u', '', el)
			this.chips.push({ el, fill: createEl('i', '', el) })
		}
		this.chips.forEach(({ el, fill }, i) => {
			const z = order[i]
			show(el, !!z, 'block')
			if (!z) return
			const taking = z.capturing !== null && z.points > 0
			const side = (s: 0 | 1 | -1 | null) => (s === null || s === -1 ? 'none' : NATION[s])
			setClass(el, `zone ${side(z.owner)}${taking ? ' taking' : ''}${z.contested ? ' frozen' : ''}`)
			setHtml(el.firstElementChild as HTMLElement, z.label || 'База')
			setClass(fill, taking ? side(z.capturing) : '')
			setStyle(fill, 'width', taking ? `${(z.points / CAPTURE.points) * 100}%` : '0')
		})
	}

	reset() {
		for (const b of this.bars) b.el.remove()
		this.bars.length = 0
		for (const c of this.chips) c.el.remove()
		this.chips.length = 0
	}
}

/** Left to right: the USSR's base, the middle points by their letters, Germany's base. */
function rank(z: CaptureZone): number {
	if (z.home !== null) return z.home === 0 ? -Infinity : Infinity
	return z.label.charCodeAt(0)
}
