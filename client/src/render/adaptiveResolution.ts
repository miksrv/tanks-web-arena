import type * as THREE from 'three'
import { ADAPTIVE_RESOLUTION, RENDER_DETAIL } from '@game/config'

const { windowFrames, step, slowRatio, cleanRatio, cooldownAfterDrop, maxRetry } = ADAPTIVE_RESOLUTION

/**
 * Dynamic resolution. Compares the average frame time of one-second windows with the frame-rate target; a slow
 * window lowers the render scale a notch, a clean one raises it again after a back-off, so the picture is as sharp
 * as the GPU allows without stutter. Averages work on any refresh rate: on a 144 Hz panel paced to 60 fps the gaps
 * alternate between two and three refreshes, which no per-frame threshold could tell from a missed vsync.
 * Still slow at the lowest scale → `onLowestScaleTooSlow` fires once (the game drops the shadow map size).
 */
export class AdaptiveResolution {
	private current: number
	private frames = 0
	private windowSeconds = 0
	private spent = 0
	private budget = 0
	private cooldown = 2
	private retry = 6
	private lowShadow = false

	constructor(
		private readonly renderer: THREE.WebGLRenderer,
		private max: number,
		private readonly min: number,
		/** The detail at the full resolution (`GraphicsDef.detail`). */
		private readonly fullDetail: number,
		private readonly onLowestScaleTooSlow: () => void,
	) {
		this.current = max
	}

	/** Reduce decorative work with each resolution drop, including on devices starting at the floor. */
	get detail() {
		return Math.max(
			RENDER_DETAIL.min,
			this.fullDetail -
				RENDER_DETAIL.step * Math.round((this.max - this.current) / step) -
				(this.lowShadow && this.current <= this.min ? RENDER_DETAIL.floor : 0),
		)
	}
	get scale() {
		return this.current
	}

	/**
	 * Feed the raw (unscaled) time since the previous rendered frame and the frame-rate target, both per frame. The
	 * target is what the display can show: a 30 Hz panel (Safari Low Power Mode, a TV) is not a slow GPU.
	 */
	update(raw: number, targetFps: number) {
		this.frames++
		this.windowSeconds += raw
		// One long frame (a round start, a map upload) is the main thread, not the GPU: it counts as two at most
		this.spent += Math.min(raw, 2 / targetFps)
		this.budget += 1 / targetFps
		this.cooldown -= raw
		// Severe stalls make a fixed 60-frame window last several seconds. Require a run of slow frames.
		if (
			this.frames < windowFrames &&
			(this.frames < 10 || this.windowSeconds < 1.25 || this.spent <= slowRatio * this.budget)
		)
			return
		this.windowSeconds = 0
		const ratio = this.spent / this.budget
		this.frames = this.spent = this.budget = 0
		if (this.cooldown > 0) return
		if (ratio > slowRatio && this.current > this.min) {
			this.setScale(Math.max(this.min, this.current - step))
			this.cooldown = cooldownAfterDrop
			this.retry = Math.min(maxRetry, this.retry * 2)
		} else if (ratio > slowRatio && !this.lowShadow) {
			this.lowShadow = true
			this.cooldown = cooldownAfterDrop
			this.onLowestScaleTooSlow()
		} else if (ratio < cleanRatio && this.current < this.max) {
			this.setScale(Math.min(this.max, this.current + step))
			this.cooldown = this.retry
		}
	}

	/** A new ceiling (the window moved to another monitor, the page was zoomed): a scale at the old one follows it. */
	setMax(max: number) {
		if (max === this.max) return
		const atMax = this.current >= this.max
		this.max = max
		if (atMax || this.current > max) this.setScale(max)
	}

	private setScale(v: number) {
		this.current = v
		this.renderer.setPixelRatio(v)
	}
}
