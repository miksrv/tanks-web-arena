import { BOT_AI } from '../config'
import type { Tank } from '../tank/tank'

/**
 * A bot's burst from an anti-aircraft gun at a ground target (`BOT_AI.gunner.aaBurst`): longer the closer the target,
 * then a pause. A burst belongs to one target, and it counts the rounds actually fired, so a blocked barrel never
 * spends one.
 */
export class GroundBurst {
	private target: Tank | null = null
	private left = 0
	private gap = 0
	private pause = 0
	constructor(private readonly rate: number) {}

	/** A burst is under way. */
	get active() {
		return this.left > 0
	}

	/** Between bursts: the gun waits. */
	get paused() {
		return this.pause > 0
	}

	/** The pause runs down; a burst with no round for `interruption` s is over. */
	tick(dt: number) {
		this.pause = Math.max(0, this.pause - dt)
		if (!this.active) return
		this.gap -= dt
		if (this.gap <= 0) this.cancel()
	}

	/** Another target ends the burst at the old one. */
	track(target: Tank) {
		if (target !== this.target) this.cancel()
	}

	cancel() {
		this.target = null
		this.left = 0
	}

	/** A new round of the battle: no burst, no pause. */
	reset() {
		this.cancel()
		this.pause = 0
	}

	/** A round went at `target`, `d` m off; an empty magazine ends the burst too. */
	fired(target: Tank, d: number, magLeft: number) {
		const cfg = BOT_AI.gunner.aaBurst
		if (!this.active) {
			this.target = target
			const seconds = d < cfg.close ? cfg.long : d < cfg.far ? cfg.medium : cfg.short
			this.left = Math.max(2, Math.round(seconds * this.rate))
		}
		this.gap = cfg.interruption
		this.left--
		if (this.left === 0 || !magLeft) {
			this.cancel()
			this.pause = cfg.pause
		}
	}
}
