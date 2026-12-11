import * as THREE from 'three'
import { HUD } from '@game/config'
import { Spotting } from '@game/match/spotting'
import type { Tank } from '@game/tank/tank'
import { $, createEl, escape, ndcToScreen, setClass, setHtml, setStyle, show } from './dom'
import { whoMark } from './scoreboard'
import { markHtml, type SignalMarks } from './signalMarks'
import { tankName, vehicleName } from '../i18n/names'

interface LabelEl {
	root: HTMLDivElement
	/** The side's signal mark over this tank (help, a target for the artillery…). */
	mark: HTMLDivElement
	name: HTMLSpanElement
	bar: HTMLDivElement
	last: string
}

/** Name and health bar floating over every visible tank except the player's own, and the side's signal mark over it. */
export class TankLabels {
	private readonly labels = new Map<Tank, LabelEl>()
	private readonly tmp = new THREE.Vector3()

	reset() {
		for (const l of this.labels.values()) l.root.remove()
		this.labels.clear()
	}

	constructor(private readonly marks: SignalMarks) {}

	update(player: Tank, tanks: Tank[], camera: THREE.Camera, time: number) {
		// A vehicle that has left the battle (an online battle: a person took a bot's place) takes its label with it
		if (this.labels.size > tanks.length) {
			for (const [t, l] of this.labels) {
				if (tanks.includes(t)) continue
				l.root.remove()
				this.labels.delete(t)
			}
		}
		for (const t of tanks) {
			const el = this.labelOf(t)
			const visible = t !== player && t.alive && Spotting.visibleTo(player.team, t, time)
			const p = visible ? this.project(t, camera) : null
			show(el.root, !!p)
			if (p) this.fill(el, t, p)
		}
	}

	private labelOf(t: Tank): LabelEl {
		let el = this.labels.get(t)
		if (el) return el
		const root = createEl('div', 'label', $('labels'))
		const mark = createEl('div', 'tmark', root)
		const name = createEl('span', '', root)
		const bar = createEl('div', '', createEl('div', 'lbar', root))
		el = { root, mark, name, bar, last: '' }
		this.labels.set(t, el)
		return el
	}

	/** Screen point over the turret, or null when it is behind the camera or off screen. */
	private project(t: Tank, camera: THREE.Camera): { x: number; y: number } | null {
		const p = this.tmp
			.set(t.pos.x, t.pos.y + t.view.hullTop + t.def.shape.tH + HUD.labels.aboveTurret, t.pos.z)
			.project(camera)
		if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null
		return ndcToScreen(p.x, p.y)
	}

	private fill(el: LabelEl, t: Tank, s: { x: number; y: number }) {
		setStyle(el.root, 'transform', `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(-50%, -100%)`)
		// A person at the controls (online), ally or enemy, has the score table's mark before the name
		const txt = `${whoMark(t.human, t.level)}${escape(`${tankName(t.name)} · ${vehicleName(t.def)}`)}`
		if (el.last !== txt) {
			el.name.innerHTML = txt
			el.last = txt
			el.name.style.color = HUD.labels.colors.name[t.team]
		}
		setStyle(el.bar, 'width', `${(t.hpFrac * 100).toFixed(0)}%`)
		setStyle(el.bar, 'background', HUD.labels.colors.bar[t.team])
		const m = this.marks.markOver(t)
		show(el.mark, !!m, 'flex')
		if (m) {
			setHtml(el.mark, markHtml(m))
			setClass(el.mark, `tmark ${m.sig}`)
		}
	}
}
