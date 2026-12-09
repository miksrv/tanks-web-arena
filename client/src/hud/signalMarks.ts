import * as THREE from 'three'
import type { Sent, Signal, TeamComms } from '@game/ai/comms'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import { $, createEl, ndcToScreen, setHtml, setStyle, show } from './dom'
import { t } from '../i18n'

const svg = (body: string) =>
	`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`

/** Each signal's icon: in its sector of the ring, in the feed's marks over the tanks and on the ground. */
export const SIGNAL_ICON: Record<Signal, string> = {
	attack: svg('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'),
	arty: svg('<path d="M4 18c3-9 9-13 16-13"/><path d="M16 3l4 2-2 4"/><circle cx="6" cy="19" r="2.5"/>'),
	help: svg('<path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.01"/>'),
	defend: svg('<path d="M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6z"/>'),
	yes: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
	no: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
}

/** The short word on a mark. */
function markWord(s: Sent): string {
	switch (s.kind) {
		case 'focus':
			return t('hud.marks.focus')
		case 'arty':
		case 'artyPoint':
			return t('hud.marks.arty')
		case 'capture':
			return t('hud.marks.capture')
		case 'move':
			return t('hud.marks.move')
		case 'help':
		case 'helpCapture':
			return s.answered.length ? t('hud.marks.helpComing', { n: s.answered.length }) : t('hud.marks.help')
		case 'defend':
			return s.zone ? t('hud.marks.defend') : t('hud.marks.toBase')
		case 'reply':
			return s.replyTo?.kind.startsWith('help') ? t('hud.marks.coming') : t('hud.marks.roger')
		case 'yes':
			return t('hud.marks.yes')
		case 'no':
			return t('hud.marks.no')
	}
}

/** The badge a tank carries for its mark: the icon and the word (`help` pulses). */
export function markHtml(s: Sent): string {
	return `${SIGNAL_ICON[s.sig]}<span>${markWord(s)}</span>`
}

interface GroundEl {
	root: HTMLElement
}

/**
 * The side's marks on the ground (a circle to take or hold, a spot to go to or for the artillery to watch), with the
 * distance from the player. The marks over tanks are drawn by `TankLabels` (`markOver`).
 */
export class SignalMarks {
	comms: TeamComms | null = null
	private readonly els = new Map<Sent, GroundEl>()
	private readonly tmp = new THREE.Vector3()

	reset() {
		for (const e of this.els.values()) e.root.remove()
		this.els.clear()
	}

	/** The newest mark over `t`, if the side has one. */
	markOver(t: Tank): Sent | null {
		return this.comms?.markOver(t) ?? null
	}

	update(player: Tank, camera: THREE.Camera, terrain: Terrain) {
		const marks = this.comms?.marks ?? []
		for (const [s, e] of this.els) {
			if (marks.includes(s)) continue
			e.root.remove()
			this.els.delete(s)
		}
		for (const s of marks) {
			if (s.on || !s.at) continue
			let e = this.els.get(s)
			if (!e) {
				e = { root: createEl('div', `gmark ${s.sig}`, $('labels')) }
				this.els.set(s, e)
			}
			const { x, z } = s.at
			const p = this.tmp.set(x, terrain.height(x, z) + 4, z).project(camera)
			const on = p.z <= 1 && Math.abs(p.x) <= 1.05 && Math.abs(p.y) <= 1.05
			show(e.root, on, 'flex')
			if (!on) continue
			const d = Math.round(Math.hypot(x - player.pos.x, z - player.pos.z) / 10) * 10
			setHtml(e.root, `${markHtml(s)}<em>${t('hud.meters', { n: d })}</em>`)
			const sp = ndcToScreen(p.x, p.y)
			setStyle(
				e.root,
				'transform',
				`translate(${Math.round(sp.x)}px, ${Math.round(sp.y)}px) translate(-50%, -100%)`,
			)
		}
	}
}
