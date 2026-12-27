import { HUD, MATCH, MUSIC } from '@game/config'
import countdownUrl from '../assets/music/countdown.m4a?url'
import garageUrl from '../assets/music/garage.m4a?url'

/**
 * The game's two pieces of music. The garage's loop is streamed by a media element (three minutes decoded would hold
 * some 70 MB); the count's piece is short and decoded whole, so it can start at the second the count is at.
 */
export class Music {
	private readonly garage: HTMLAudioElement
	private readonly garageGain: GainNode
	private garageOn = false
	/** `performance.now()` before which a refused play is not tried again. */
	private retryAt = 0
	private pauseTimer = 0
	private readonly countGain: GainNode
	private count: AudioBuffer | null = null
	private countSrc: AudioBufferSourceNode | null = null
	/** A piece left and still fading out: stopped at once if a new count begins before it is quiet. */
	private fading: AudioBufferSourceNode | null = null
	/** This count has had its piece started (cleared outside a count). */
	private counted = false

	constructor(
		private readonly ctx: AudioContext,
		out: AudioNode,
	) {
		this.garage = document.createElement('audio')
		this.garage.src = garageUrl
		this.garage.loop = true // the piece fades out at its end: the loop needs no seam of its own
		this.garage.preload = 'auto'
		// The first play skips the piece's quiet opening (the loop comes back round to it). Set again once the length
		// is known, in case the browser dropped it before
		this.garage.currentTime = MUSIC.garageStart
		this.garage.addEventListener(
			'loadedmetadata',
			() => {
				if (this.garage.currentTime < MUSIC.garageStart) this.garage.currentTime = MUSIC.garageStart
			},
			{ once: true },
		)
		this.garageGain = ctx.createGain()
		this.garageGain.gain.value = 0
		ctx.createMediaElementSource(this.garage).connect(this.garageGain).connect(out)
		this.countGain = ctx.createGain()
		this.countGain.gain.value = MUSIC.countdown
		this.countGain.connect(out)
		fetch(countdownUrl)
			.then((r) => r.arrayBuffer())
			.then((b) => ctx.decodeAudioData(b))
			.then((b) => (this.count = b))
			.catch(() => undefined) // no piece: the count goes by in silence
	}

	/** The garage's loop fades in, or out as the screen goes black on the way to a battle; out of hearing it is paused. */
	garageMusic(on: boolean) {
		if (on === this.garageOn || (on && performance.now() < this.retryAt)) return
		this.garageOn = on
		const t = this.ctx.currentTime
		const g = this.garageGain.gain
		g.cancelScheduledValues(t)
		g.setValueAtTime(g.value, t)
		const fade = on ? MUSIC.fade : HUD.transition.out
		g.linearRampToValueAtTime(on ? MUSIC.garage : 0, t + fade)
		clearTimeout(this.pauseTimer)
		if (on)
			this.garage.play().catch(() => {
				// Refused (no gesture yet, no network): tried again a little later
				this.garageOn = false
				this.retryAt = performance.now() + MUSIC.retry * 1000
			})
		else this.pauseTimer = window.setTimeout(() => this.garage.pause(), fade * 1000)
	}

	/** The tab is hidden: the loop stops at once (the context is suspended, the element would play on). */
	hide() {
		this.garageOn = false
		clearTimeout(this.pauseTimer)
		this.garageGain.gain.cancelScheduledValues(this.ctx.currentTime)
		this.garageGain.gain.value = 0
		this.garage.pause()
	}

	/**
	 * Per frame: seconds left of the count, or `null` outside one. The piece starts with the count, at the second the
	 * count is at (an online count may be joined late, or the piece decoded late); once started it plays to its end.
	 */
	countdown(left: number | null) {
		if (left === null) {
			this.counted = false
			return
		}
		if (this.counted || !this.count) return
		this.counted = true
		const at = Math.max(0, MATCH.countdown - left)
		if (at > this.count.duration - 0.5) return
		this.fading?.stop()
		this.fading = null
		this.countGain.gain.cancelScheduledValues(this.ctx.currentTime)
		this.countGain.gain.value = MUSIC.countdown
		const src = this.ctx.createBufferSource()
		src.buffer = this.count
		src.connect(this.countGain)
		src.start(0, at)
		src.onended = () => {
			if (this.countSrc === src) this.countSrc = null
			if (this.fading === src) this.fading = null
		}
		this.countSrc = src
	}

	/** The count was left (back to the garage, sound off): its piece fades out quickly. */
	stopCount() {
		const src = this.countSrc
		if (!src) return
		this.countSrc = null
		this.fading = src
		const t = this.ctx.currentTime
		this.countGain.gain.setTargetAtTime(0, t, 0.08)
		src.stop(t + 0.5)
	}
}
