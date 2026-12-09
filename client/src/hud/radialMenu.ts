import { HUD } from '@game/config'
import { SIGNAL_ORDER, type Signal } from '@game/ai/comms'
import { $, createEl, setAttr, setClass, setStyle, setText, show } from './dom'
import { SIGNAL_ICON } from './signalMarks'
import { t } from '../i18n'

/**
 * The menu's choices, clockwise from the top (`SIGNAL_ORDER`): each gets an equal sector of the ring, so a new signal
 * there is a new sector here. The labels come with each opening: they say what the signal means for the aim.
 */
const OPTIONS = SIGNAL_ORDER.map((sig) => ({ sig }))
const R = HUD.radial
const SVG = 'http://www.w3.org/2000/svg'

/** Screen angle (rad, y down) of the middle of sector `i`: the first one points straight up. */
const sectorAngle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / OPTIONS.length

/** SVG path of one sector of the ring, `a0`..`a1` (rad), with a gap of `R.gap` px along both cut edges. */
function sectorPath(a0: number, a1: number): string {
	const point = (r: number, a: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`
	// The same gap in px at both radii: a wider angle at the inner edge
	const go = R.gap / 2 / R.outer
	const gi = R.gap / 2 / R.inner
	const large = a1 - a0 - 2 * go > Math.PI ? 1 : 0
	return [
		`M ${point(R.outer, a0 + go)}`,
		`A ${R.outer} ${R.outer} 0 ${large} 1 ${point(R.outer, a1 - go)}`,
		`L ${point(R.inner, a1 - gi)}`,
		`A ${R.inner} ${R.inner} 0 ${large} 0 ${point(R.inner, a0 + gi)}`,
		'Z',
	].join(' ')
}

/**
 * Hold-to-open ring of team signals (WoT-style): the mouse moves a pointer from the centre, the sector in its
 * direction lights up and the centre says to let go, releasing the key sends it. The camera stands still meanwhile.
 */
export class RadialMenu {
	private readonly sectors: SVGPathElement[]
	private readonly labels: HTMLElement[]
	private readonly texts: HTMLElement[]
	private readonly caption: HTMLElement
	private readonly hint: HTMLElement
	private readonly pointer: HTMLElement
	private x = 0
	private y = 0
	private picked: Signal | null = null
	isOpen = false

	constructor() {
		const root = $('radial')
		const size = R.outer * 2 + 2
		const svg = document.createElementNS(SVG, 'svg')
		svg.setAttribute('viewBox', `${-size / 2} ${-size / 2} ${size} ${size}`)
		svg.setAttribute('width', String(size))
		svg.setAttribute('height', String(size))
		root.append(svg)
		const span = (2 * Math.PI) / OPTIONS.length
		this.sectors = OPTIONS.map((_o, i) => {
			const path = document.createElementNS(SVG, 'path')
			path.setAttribute('d', sectorPath(sectorAngle(i) - span / 2, sectorAngle(i) + span / 2))
			svg.append(path)
			return path
		})
		const hub = document.createElementNS(SVG, 'circle')
		hub.setAttribute('r', String(R.inner - R.gap))
		hub.setAttribute('class', 'hub')
		svg.append(hub)

		const mid = (R.inner + R.outer) / 2
		this.texts = []
		this.labels = OPTIONS.map((o, i) => {
			const el = createEl('div', 'opt', root)
			el.innerHTML = SIGNAL_ICON[o.sig]
			this.texts.push(createEl('span', '', el))
			const a = sectorAngle(i)
			setStyle(el, 'transform', `translate(${Math.cos(a) * mid}px, ${Math.sin(a) * mid}px)`)
			return el
		})
		const centre = createEl('div', 'centre', root)
		this.caption = createEl('b', '', centre)
		this.hint = createEl('span', '', centre)
		this.pointer = createEl('div', 'pointer', root)
	}

	/** Open on these labels (what each signal means for the aim the player has now). */
	open(labels: Record<Signal, string>) {
		OPTIONS.forEach((o, i) => setText(this.texts[i], labels[o.sig]))
		this.isOpen = true
		this.x = this.y = 0
		this.picked = null
		show($('radial'), true)
		this.draw()
	}

	/** Mouse deltas move the pointer; the sector in its direction is picked once it leaves the dead zone. */
	move(dx: number, dy: number) {
		this.x += dx
		this.y += dy
		const d = Math.hypot(this.x, this.y)
		// The pointer stays inside the hub: the direction is all that counts
		const max = R.inner - R.gap - 8
		if (d > max) {
			this.x *= max / d
			this.y *= max / d
		}
		this.picked = null
		if (d >= R.deadZone) {
			const a = Math.atan2(this.y, this.x)
			let best = Infinity
			OPTIONS.forEach((o, i) => {
				const off = Math.abs(Math.atan2(Math.sin(a - sectorAngle(i)), Math.cos(a - sectorAngle(i))))
				if (off < best) {
					best = off
					this.picked = o.sig
				}
			})
		}
		this.draw()
	}

	/** Hide the menu; returns the option picked (null: released in the centre, or cancelled). */
	close(): Signal | null {
		const sig = this.isOpen ? this.picked : null
		this.isOpen = false
		this.picked = null
		show($('radial'), false)
		return sig
	}

	private draw() {
		OPTIONS.forEach((o, i) => {
			const on = o.sig === this.picked
			setAttr(this.sectors[i], 'class', on ? 'on' : '')
			setClass(this.labels[i], on ? 'opt on' : 'opt')
		})
		// The sector already names the command: the hub only says how to send it
		const on = this.picked !== null
		setText(this.caption, on ? t('hud.radial.release') : t('hud.radial.commands'))
		setClass(this.caption, on ? 'go' : '')
		setText(this.hint, on ? '' : t('hud.radial.hint'))
		setStyle(this.pointer, 'transform', `translate(${Math.round(this.x)}px, ${Math.round(this.y)}px)`)
	}
}
