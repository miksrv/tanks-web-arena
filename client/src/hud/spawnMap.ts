import * as THREE from 'three'
import { CAMERA, CAPTURE } from '@game/config'
import type { RespawnTicket, SpawnOption } from '@game/match/reserves'
import type { Terrain } from '@game/world/terrain'
import { cap, t } from '../i18n'
import { $, createEl, ndcToScreen, setClass, setHtml, setStyle, setText, show, viewport } from './dom'

/**
 * The places to come back on, over the camera's view high above the field (`CameraRig` 'overview'): every place a
 * ring the size of its circle on the ground, with its letter and its key; the chosen one in khaki, a closed one
 * (an enemy in its circle, its capture past half, or not ours) dimmed and struck out. The captured mouse moves a
 * cursor over them (the place under it lights up, a click picks it) and the field moves with the cursor at the
 * screen's edge; a finger drags the field and taps a place. The caption under it: the count, the place chosen, the keys.
 */
const place = (o: SpawnOption) => {
	if (o.start) return t('hud.respawn.start')
	if (!o.zone) return o.label ? t('hud.respawn.baseNamed', { label: o.label }) : t('hud.respawn.base')
	return o.zone.home !== null
		? t('hud.respawn.enemyBase', { label: o.label })
		: t('hud.respawn.point', { label: o.label })
}
const short = (o: SpawnOption) => (o.start ? t('hud.respawn.shortStart') : o.label || t('hud.respawn.shortBase'))
const when = (pick: RespawnTicket) => {
	if (pick.nowhere) return pick.blocked ? t('hud.respawn.blocked') : t('hud.respawn.nowhere')
	const at = pick.options[pick.chosen]
	const s = Math.ceil(pick.timer)
	return at ? t('hud.respawn.backAt', { s, place: place(at) }) : t('hud.respawn.back', { s })
}

/** The slim lines while the player watches a teammate between looks at the map. */
// [no-air] begin
export function respawnFoldedHtml(pick: RespawnTicket): string {
	// [no-air] end
	// [air] export function respawnFoldedHtml(pick: RespawnTicket, air = ''): string {
	return (
		`<small>${cap(when(pick))}</small>` +
		`<small class="keys">${t('hud.respawn.foldedKeys', { n: pick.options.length })}</small>` +
		// [air] air +
		`<small class="keys">${t('hud.respawn.end')}</small>`
	)
}

const isShown = (el: HTMLElement) => el.style.display !== 'none'
const tmp = new THREE.Vector3()
const right = new THREE.Vector3()

interface Mark {
	root: HTMLElement
	letter: HTMLElement
	key: HTMLElement
}

export class SpawnMap {
	/** A place was tapped (a finger, or the mouse while it is free): its index in the ticket. */
	onPick: ((i: number) => void) | null = null
	/** A finger drags the field: screen pixels it moved by this time (the field follows it). */
	onDrag: ((dx: number, dy: number) => void) | null = null
	/** A finger came down on the field (a paused battle comes back on any touch). */
	onTouch: (() => void) | null = null
	/** What is shown (null: nothing), and the open place under the cursor as last drawn (−1: none). */
	private pick: RespawnTicket | null = null
	private over = -1
	private readonly root = $('spawnMap')
	private readonly caption = $('spawnCaption')
	private readonly marks: Mark[] = []
	private readonly cursor = $('spawnCursor')
	/** The cursor, in screen pixels (−1: put it in the middle when the map comes up). */
	private px = -1
	private py = -1
	/** The mouse's move past the screen's edge this frame, px: the field moves on by it (`push`). */
	private pushX = 0
	private pushY = 0
	/** The finger dragging the field and where it was last (null: none). */
	private drag: { id: number; x: number; y: number } | null = null

	constructor() {
		const root = this.root
		root.addEventListener('pointerdown', (e) => {
			this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
			this.onTouch?.()
		})
		root.addEventListener('pointermove', (e) => {
			const d = this.drag
			if (d?.id !== e.pointerId) return
			this.onDrag?.(e.clientX - d.x, e.clientY - d.y)
			d.x = e.clientX
			d.y = e.clientY
		})
		const end = (e: PointerEvent) => {
			if (this.drag?.id === e.pointerId) this.drag = null
		}
		root.addEventListener('pointerup', end)
		root.addEventListener('pointercancel', end)
	}

	/**
	 * Before the camera moves: `pick` null hides the map; `dx, dy`: the captured mouse's move this frame, which moves
	 * the cursor (null: no cursor, a finger or the free mouse taps the places). Returns the open place under the
	 * cursor as the last frame drew it, or −1.
	 */
	update(pick: RespawnTicket | null, dx: number | null, dy: number): number {
		this.pushX = this.pushY = 0
		if (!pick !== !this.pick) {
			show(this.root, !!pick)
			// The names over the tanks would cover the places: the minimap shows where the teammates are
			$('hud').classList.toggle('spawning', !!pick)
		}
		this.pick = pick
		if (!pick) {
			this.drag = null
			this.px = -1
			return (this.over = -1)
		}
		const aiming = dx !== null
		if (aiming) this.moveCursor(dx, dy)
		show(this.cursor, aiming)
		return this.over
	}

	/**
	 * Once the camera stands where this frame is drawn from: the places laid over the ground they are on (drawn
	 * before the camera moved, they would trail the field while it is dragged).
	 */
	// [air] /** The line of the choice of the side's aircraft (`airHtml`), empty in a battle without them. */
	// [air] airLine = ''
	// [air]
	draw(camera: THREE.Camera, terrain: Terrain) {
		const pick = this.pick
		if (!pick) return
		const aiming = isShown(this.cursor)
		const cx = aiming ? this.px : -1e4
		const cy = aiming ? this.py : -1e4
		right.setFromMatrixColumn(camera.matrixWorld, 0)
		let over = -1
		for (let i = 0; i < pick.options.length; i++) {
			const o = pick.options[i]
			const m = this.mark(i)
			const y = terrain.height(o.x, o.z)
			const c = tmp.set(o.x, y, o.z).project(camera)
			const shown = c.z < 1
			show(m.root, shown, 'flex')
			if (!shown) continue
			const s = ndcToScreen(c.x, c.y)
			const r = o.zone?.radius ?? CAPTURE.radius
			tmp.set(o.x + right.x * r, y, o.z + right.z * r).project(camera)
			const e = ndcToScreen(tmp.x, tmp.y)
			const d = Math.max(30, Math.round(2 * Math.hypot(e.x - s.x, e.y - s.y)))
			if (o.open && Math.hypot(cx - s.x, cy - s.y) < d / 2 + 6) over = i
			setStyle(m.root, '--d', `${d}px`)
			setStyle(m.root, 'transform', `translate(${Math.round(s.x - d / 2)}px, ${Math.round(s.y - d / 2)}px)`)
			const cls = !o.open ? 'smark off' : i === pick.chosen ? 'smark sel' : i === over ? 'smark over' : 'smark'
			setClass(m.root, cls)
			setText(m.letter, short(o))
			setText(m.key, String(i + 1))
		}
		this.over = over
		for (let i = pick.options.length; i < this.marks.length; i++) show(this.marks[i].root, false)
		setHtml(
			this.caption,
			// [no-air] begin
			`<b>${t('hud.respawn.destroyed')}</b> · ${when(pick)}<small class="keys">${t('hud.respawn.keys')}</small>`,
			// [no-air] end
			// [air] `<b>${t('hud.respawn.destroyed')}</b> · ${when(pick)}<small class="keys">${t('hud.respawn.keys')}</small>` +
			// [air] this.airLine,
		)
	}

	/** The cursor on by the mouse's move, kept on the screen; what went past the edge pushes the field. */
	private moveCursor(dx: number, dy: number) {
		const { w, h } = viewport
		if (this.px < 0) {
			this.px = w / 2
			this.py = h / 2
		}
		const x = this.px + dx
		const y = this.py + dy
		this.px = Math.max(0, Math.min(w - 1, x))
		this.py = Math.max(0, Math.min(h - 1, y))
		this.pushX = x - this.px
		this.pushY = y - this.py
		setStyle(this.cursor, 'transform', `translate(${Math.round(this.px)}px, ${Math.round(this.py)}px)`)
	}

	/** The mouse's move past the screen's edge this frame, px (the field moves on by it, as the mouse goes). */
	push(): [number, number] {
		return [this.pushX, this.pushY]
	}

	/**
	 * The cursor near the screen's edge (`CAMERA.overview.edgeScroll` px) moves the field that way, the faster the
	 * nearer: −1…1 to the right and to the bottom.
	 */
	edge(): [number, number] {
		if (this.px < 0 || !isShown(this.cursor)) return [0, 0]
		const m = CAMERA.overview.edgeScroll
		const side = (v: number, max: number) => (v < m ? -(m - v) / m : v > max - 1 - m ? (v - (max - 1 - m)) / m : 0)
		return [side(this.px, viewport.w), side(this.py, viewport.h)]
	}

	private mark(i: number): Mark {
		let m = this.marks[i]
		if (m) return m
		const root = createEl('div', 'smark', this.root)
		root.addEventListener('pointerdown', (e) => {
			e.stopPropagation()
			this.onPick?.(i)
		})
		m = { root, letter: createEl('b', '', root), key: createEl('kbd', '', root) }
		this.marks[i] = m
		return m
	}
}
