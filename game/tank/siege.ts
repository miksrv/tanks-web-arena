import { MORTAR, SIEGE } from '../config'
import type { Tank } from './tank'

/**
 * A siege mortar's state (`gun.siege`, the Karl; numbers in `SIEGE`): the hull let down onto the ground to fire and
 * raised to drive, and the flash of its last shot that shows it to the enemy. Every vehicle has one; only a siege
 * mortar's ever changes.
 */
export class Siege {
	/** 0 ready to drive … 1 set up to fire. */
	setUp = 0
	/** The crew is letting the hull down (true) or raising it to drive (false). */
	want = false
	/** s the enemy still sees the vehicle by the flash of its shot. */
	revealed = 0

	/** Set up, or being set up or raised: the vehicle does not drive. */
	get anchored(): boolean {
		return this.setUp > 0 || this.want
	}

	/** Start letting the hull down, or raising it. False for any vehicle but a siege mortar. */
	toggle(t: Tank): boolean {
		if (!t.alive || !t.def.gun.siege) return false
		this.want = !this.want
		return true
	}

	/**
	 * Why it cannot fire yet: its hull is not down ('setUp'), or the barrel has not reached the elevation of the aim
	 * point ('laying'); null when it can (and for any vehicle but a siege mortar).
	 */
	hold(t: Tank): 'setUp' | 'laying' | null {
		const g = t.def.gun
		if (!g.siege) return null
		if (this.setUp < 1) return 'setUp'
		const want = Math.min(Math.max(t.pitchWant, g.elevMin), g.elevMax)
		return Math.abs(t.gunPitch - want) > SIEGE.laid ? 'laying' : null
	}

	/** Back in the battle (a new life): ready to drive, nothing to give it away. */
	reset(t: Tank) {
		if (!this.anchored && !this.revealed) return
		this.setUp = 0
		this.want = false
		this.revealed = 0
		t.view.setUp(0)
	}

	/** A shot: its flash shows the vehicle to the enemy for a while. */
	fired() {
		this.revealed = SIEGE.reveal
	}

	/** The flash fades; the hull goes down once the vehicle has stopped, and up again, over `SIEGE.setUp` s. */
	tick(t: Tank, dt: number) {
		if (!t.def.gun.siege) return
		this.revealed = Math.max(0, this.revealed - dt)
		const goal = this.want ? 1 : 0
		if (this.setUp === goal || (goal === 1 && Math.abs(t.speed) > MORTAR.standSpeed)) return
		const step = dt / SIEGE.setUp
		this.setUp = goal > this.setUp ? Math.min(1, this.setUp + step) : Math.max(0, this.setUp - step)
		t.view.setUp(this.setUp)
	}
}
