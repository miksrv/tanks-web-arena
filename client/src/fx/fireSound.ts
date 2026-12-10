import { FIRE_SOUND } from '@game/config'
import { airCutoff, type At, type Place } from './place'
import { lazyRecipe, type MakeQueue, ShotMaker } from './shotSound'

/**
 * The nearest burning vehicle's fire (`FIRE_SOUND`): the measured recording loaded at the first fire and made once off
 * the main thread, its steady
 * middle turned into a seamless loop, one voice that follows the nearest fire's distance and side. Once started the
 * loop runs on, silent between fires (a loop stopped and started again would be heard twice while it dies away).
 */
export class FireSound {
	private maker: ShotMaker | null = null
	private loop: AudioBuffer | null = null
	private src: AudioBufferSourceNode | null = null
	private readonly gain: GainNode
	private readonly pan: StereoPannerNode
	private readonly air: BiquadFilterNode

	constructor(
		private readonly ctx: AudioContext,
		out: AudioNode,
		private readonly place: Place,
		private readonly queue: MakeQueue,
	) {
		this.air = ctx.createBiquadFilter()
		this.air.type = 'lowpass'
		this.gain = ctx.createGain()
		this.gain.gain.value = 0
		this.pan = ctx.createStereoPanner()
		this.air.connect(this.gain).connect(this.pan).connect(out)
	}

	/** The loop: the recording without `trim` s at each end, its last `seam` s crossfaded into its first. */
	private made(): AudioBuffer | null {
		// Not before it is loaded and made (never made on the spot: a stall); the fire is heard a moment later
		if (this.loop) return this.loop
		if (!this.maker) {
			const take = lazyRecipe(FIRE_SOUND.load)?.shots[0]
			if (!take) return null
			this.maker = new ShotMaker(take, this.ctx.sampleRate)
			this.queue.add(this.maker)
		}
		if (!this.maker.done) return null
		const x = this.queue.finish(this.ctx, this.maker).getChannelData(0)
		this.maker = null
		const sr = this.ctx.sampleRate
		const trim = Math.min(Math.round(FIRE_SOUND.trim * sr), Math.floor(x.length / 4))
		const body = x.subarray(trim, x.length - trim)
		const seam = Math.min(Math.round(FIRE_SOUND.seam * sr), Math.floor(body.length / 3))
		const n = body.length - seam
		const buf = this.ctx.createBuffer(1, n, sr)
		const y = buf.getChannelData(0)
		y.set(body.subarray(0, n))
		// Equal power: the start rises as the end it follows dies away
		for (let i = 0; i < seam; i++) {
			const k = i / seam
			y[i] = body[i] * Math.sqrt(k) + body[n + i] * Math.sqrt(1 - k)
		}
		this.loop = buf
		return buf
	}

	/** The nearest fire at `at`, burning at `strength` (0..1); `null`: none near. */
	set(at: At | null, strength = 1) {
		const F = FIRE_SOUND
		const t = this.ctx.currentTime
		const [v, pan, d] = at ? this.place(at, F.reach) : [0, 0, F.reach]
		const level = v * F.level * strength
		if (level > 0.001 && !this.src) {
			const loop = this.made()
			if (!loop) return
			const src = this.ctx.createBufferSource()
			src.buffer = loop
			src.loop = true
			src.connect(this.air)
			src.start(t, Math.random() * loop.duration)
			this.src = src
		}
		this.gain.gain.setTargetAtTime(level, t, F.glide)
		this.pan.pan.setTargetAtTime(pan, t, F.glide)
		this.air.frequency.setTargetAtTime(airCutoff(d, F.reach), t, F.glide)
	}
}
