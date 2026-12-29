import { TOUCH } from '@game/config'
import { FULLSCREEN_ICON, wireFullscreenButton } from './fullscreen'
import { t } from './i18n'
import { LEAVE_KEY, type Input } from './input'
import { wireRotateScreen } from './orientation'

/** Touch controls are wanted: the main pointer is a finger (a tablet), or `?touch` asks for them on a desktop. */
export function touchDevice(search = location.search): boolean {
	return new URLSearchParams(search).has('touch') || matchMedia('(hover: none) and (pointer: coarse)').matches
}

/** What the controls show this frame. */
interface TouchFrame {
	/** A battle (countdown or fight) with nothing over it: no garage, room or dialog. */
	active: boolean
	alive: boolean
}

/** A finger that turns the camera (and, on the ring of signals, moves its pointer). */
interface Drag {
	x: number
	y: number
	/** When it touched, ms. */
	at: number
	/** Path so far, px. */
	moved: number
}

const STICK_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD'] as const

const markup = () =>
	'<div class="stick"><div class="knob"></div></div>' +
	`<button class="tbtn fire" data-act="fire">${t('garage.touch.fire')}</button>` +
	`<button class="tbtn zoom" data-act="zoom" aria-label="${t('garage.touch.zoom')}">` +
	'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M12,1 V7 M12,17 V23 M1,12 H7 M17,12 H23" /></svg></button>' +
	`<button class="tbtn signal" data-act="signal">${t('garage.touch.signals')}</button>` +
	`<button class="tbtn next" data-act="next">${t('garage.touch.next')}</button>` +
	`<button class="tbtn leave" data-act="leave">${t('garage.touch.leave')}</button>` +
	'<div class="corner">' +
	`<button class="tbtn small" data-act="pause" aria-label="${t('garage.touch.pause')}">` +
	'<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4,2 H7.5 V16 H4 Z M10.5,2 H14 V16 H10.5 Z" /></svg></button>' +
	`<button class="tbtn small" data-act="scores" aria-label="${t('garage.touch.scores')}">` +
	'<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M1,2 H17 V5 H1 Z M1,7.5 H17 V10.5 H1 Z M1,13 H17 V16 H1 Z" /></svg></button>' +
	`<button class="tbtn small" data-full>${FULLSCREEN_ICON}</button>` +
	'</div>'

/**
 * A tablet's controls, laid over the battle (`#touch`, the first child of `#hud`, so every HUD element with its own
 * pointer events stays above it). They feed the same `Input` the keyboard and the mouse do, so the game reads them as
 * keys and mouse movement: a stick on the left (W, A, S, D), a finger anywhere else turns the camera, buttons for the
 * trigger, the sniper view, the ring of signals (Q held), the scores (Tab held) and the pause. The ammo chips, the
 * consumables are tapped where they are on the HUD (their `data-key`); the places to come back on are tapped on their
 * own map, which lies over these controls (`SpawnMap`).
 */
export class TouchControls {
	private readonly root: HTMLElement
	private readonly stick: HTMLElement
	private readonly knob: HTMLElement
	/** The finger on the stick and where it touched. */
	private stickId: number | null = null
	private stickX = 0
	private stickY = 0
	private readonly drags = new Map<number, Drag>()
	/** Keys a finger holds down (the signal and score buttons). */
	private readonly held = new Map<number, string>()
	private fireId: number | null = null
	/** The buttons fingers are on, lit while held. */
	private readonly pressed = new Map<number, HTMLElement>()
	private alive = true

	constructor(private readonly input: Input) {
		const hud = document.getElementById('hud')
		if (!hud) throw new Error('#hud is missing')
		input.touch = true
		document.body.classList.add('touch')
		const root = (this.root = document.createElement('div'))
		root.id = 'touch'
		root.hidden = true
		root.innerHTML = markup()
		hud.prepend(root)
		this.stick = root.querySelector<HTMLElement>('.stick') ?? root
		this.knob = root.querySelector<HTMLElement>('.knob') ?? root
		const full = root.querySelector<HTMLElement>('[data-full]')
		if (full) wireFullscreenButton(full)
		root.addEventListener('pointerdown', (e) => this.down(e))
		root.addEventListener('pointermove', (e) => this.move(e))
		root.addEventListener('pointerup', (e) => this.up(e))
		root.addEventListener('pointercancel', (e) => this.up(e, true))
		// The HUD's own tappable bits: ammo, consumables
		hud.addEventListener('pointerdown', (e) => {
			const key = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-key]')?.dataset.key : null
			if (!key || root.hidden) return
			e.preventDefault()
			if (input.locked) input.pressed.add(key)
			else input.lock()
		})
		// Another app or tab: the battle pauses, as it does when a desktop's mouse is released
		document.addEventListener('visibilitychange', () => {
			if (document.hidden) input.unlock()
		})
		// A phone turned upright: the «Поверните телефон» (Turn your phone) screen covers the battle, which pauses too
		wireRotateScreen(() => input.unlock())
	}

	update(f: TouchFrame) {
		if (this.root.hidden !== !f.active) this.root.hidden = !f.active
		// Hidden or paused (the keys are cleared with the pause): nothing a finger held stays held
		if (!f.active || !this.input.locked) this.releaseAll()
		this.alive = f.alive
		if (!f.alive && this.stickId !== null) this.endStick()
		this.root.classList.toggle('dead', !f.alive)
		this.root.classList.toggle('paused', !this.input.locked)
	}

	private down(e: PointerEvent) {
		const act = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-act]')?.dataset.act : undefined
		// The full-screen button wants its click (the gesture the browser asks for): no capture, no preventDefault
		if (e.target instanceof Element && e.target.closest('[data-full]')) return
		e.preventDefault()
		this.root.setPointerCapture(e.pointerId)
		const btn = e.target instanceof Element ? e.target.closest<HTMLElement>('.tbtn') : null
		if (btn) {
			btn.classList.add('down')
			this.pressed.set(e.pointerId, btn)
		}
		const { input } = this
		// Paused: any touch brings the battle back
		if (!input.locked) {
			input.lock()
			return
		}
		const id = e.pointerId
		switch (act) {
			case 'fire':
				// The trigger, and the same finger can drag to aim, as in most shooters on a tablet
				input.leftClicked = input.leftDown = true
				this.fireId = id
				this.drag(e)
				break
			case 'zoom':
				input.pressed.add('ShiftLeft')
				break
			case 'signal':
				// Held, as Q: the finger drags to the signal and lets go
				this.hold(id, 'KeyQ')
				this.drag(e)
				break
			case 'scores':
				this.hold(id, 'Tab')
				break
			case 'pause':
				input.unlock()
				break
			case 'next':
				input.pressed.add('Space')
				break
			case 'leave':
				input.pressed.add(LEAVE_KEY)
				break
			default:
				if (this.alive && this.stickId === null && e.clientX < window.innerWidth * TOUCH.stickArea)
					this.startStick(e)
				else this.drag(e)
		}
	}

	private move(e: PointerEvent) {
		if (e.pointerId === this.stickId) {
			this.moveStick(e)
			return
		}
		const d = this.drags.get(e.pointerId)
		if (!d) return
		const dx = e.clientX - d.x
		const dy = e.clientY - d.y
		this.input.mouseDx += dx * TOUCH.look
		this.input.mouseDy += dy * TOUCH.look
		d.moved += Math.abs(dx) + Math.abs(dy)
		d.x = e.clientX
		d.y = e.clientY
	}

	private up(e: PointerEvent, cancelled = false) {
		const id = e.pointerId
		this.pressed.get(id)?.classList.remove('down')
		this.pressed.delete(id)
		const fire = id === this.fireId
		if (id === this.stickId) this.endStick()
		if (fire) {
			this.fireId = null
			this.input.leftDown = false
		}
		const key = this.held.get(id)
		if (key) {
			this.input.keys.delete(key)
			this.held.delete(id)
		}
		const d = this.drags.get(id)
		this.drags.delete(id)
		// After death a tap is the mouse's click: with a teammate, it brings the map of places to come back on
		const tap = d && performance.now() - d.at < TOUCH.tapTime * 1000 && d.moved < TOUCH.tapMove
		if (tap && !cancelled && !fire && !this.alive) this.input.leftClicked = true
	}

	private drag(e: PointerEvent) {
		this.drags.set(e.pointerId, { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 })
	}

	private hold(id: number, key: string) {
		const { input } = this
		if (!input.keys.has(key)) input.pressed.add(key)
		input.keys.add(key)
		this.held.set(id, key)
	}

	/** The stick comes to the finger: wherever the left side is touched is its centre. */
	private startStick(e: PointerEvent) {
		this.stickId = e.pointerId
		this.stickX = e.clientX
		this.stickY = e.clientY
		this.stick.classList.add('on')
		this.stick.style.left = `${e.clientX}px`
		this.stick.style.top = `${e.clientY}px`
		this.stick.style.bottom = 'auto'
	}

	private moveStick(e: PointerEvent) {
		const r = TOUCH.stickRadius
		let dx = e.clientX - this.stickX
		let dy = e.clientY - this.stickY
		const len = Math.hypot(dx, dy)
		if (len > r) {
			dx *= r / len
			dy *= r / len
		}
		this.knob.style.transform = `translate(${dx}px, ${dy}px)`
		// Eight sectors of 45°, as a pad's: a push a little off straight ahead is still straight ahead, not a turn
		const on = Math.hypot(dx, dy) > r * TOUCH.stickDead
		const sector = on ? (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8 : -1
		this.setKey('KeyW', sector === 7 || sector === 0 || sector === 1)
		this.setKey('KeyD', sector >= 1 && sector <= 3)
		this.setKey('KeyS', sector >= 3 && sector <= 5)
		this.setKey('KeyA', sector >= 5 && sector <= 7)
	}

	private endStick() {
		this.stickId = null
		for (const k of STICK_KEYS) this.input.keys.delete(k)
		this.stick.classList.remove('on')
		this.stick.style.cssText = ''
		this.knob.style.transform = ''
	}

	private setKey(code: string, on: boolean) {
		const { keys, pressed } = this.input
		if (on && !keys.has(code)) {
			pressed.add(code)
			keys.add(code)
		} else if (!on) keys.delete(code)
	}

	/** The controls are gone from the screen: nothing a finger held stays held. */
	private releaseAll() {
		if (this.stickId !== null) this.endStick()
		for (const btn of this.pressed.values()) btn.classList.remove('down')
		this.pressed.clear()
		for (const key of this.held.values()) this.input.keys.delete(key)
		this.held.clear()
		this.drags.clear()
		if (this.fireId !== null) this.input.leftDown = false
		this.fireId = null
	}
}
