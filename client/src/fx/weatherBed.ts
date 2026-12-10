import type { BedSound } from '@game/config'
import { lazyRecipe, makerBuffer, type MakeQueue, ShotMaker } from './shotSound'

/** s ahead the next recording is laid on the context's clock (the calls come with the frames). */
const AHEAD = 0.5

/**
 * A bed of the weather or the season (`BedSound`: the rain, the winter), heard everywhere on the map: one of its
 * measured recordings at random after another, each fading in over the last seconds of the one before. Its recordings
 * are loaded and made only when it is first wanted (a map without rain never fetches the rain), off the main thread.
 */
export class WeatherBed {
	private made: (ShotMaker | AudioBuffer)[] | null = null
	private readonly gain: GainNode
	private on = false
	/** When, on the context's clock, the next recording comes in (0: as soon as it is wanted). */
	private next = 0
	private last = -1
	/** × each recording's level: brought to the set's mean RMS (they were recorded at levels 8 to 10 dB apart). */
	private levels: number[] = []

	constructor(
		private readonly ctx: AudioContext,
		out: AudioNode,
		private readonly spec: BedSound,
		private readonly queue: MakeQueue,
	) {
		this.gain = ctx.createGain()
		this.gain.gain.value = 0
		this.gain.connect(out)
	}

	/** Heard or not: call it as often as the frames come (it lays the next recording when the time comes). */
	set(on: boolean) {
		const t = this.ctx.currentTime
		if (on !== this.on) {
			this.on = on
			this.gain.gain.setTargetAtTime(on ? this.spec.level : 0, t, this.spec.glide)
		}
		if (on && !this.made) this.make()
		if (!on) {
			// Gone quiet: what is laid dies away with the gain, and the next time it starts afresh
			if (this.next && t > this.next) this.next = 0
			return
		}
		if (this.next && t < this.next - AHEAD) return
		const i = this.pick()
		if (i >= 0) this.lay(i, Math.max(t, this.next))
	}

	/** Its recordings set to be made, once their recipe has come (`lazyRecipe`; until then the bed is silent). */
	private make() {
		const takes = lazyRecipe(this.spec.load)?.shots
		if (!takes) return
		const mean = takes.reduce((a, s) => a + s.rms, 0) / Math.max(1, takes.length)
		this.levels = takes.map((s) => Math.pow(10, (mean - s.rms) / 20))
		this.made = takes.map((take) => {
			const maker = new ShotMaker(take, this.ctx.sampleRate)
			this.queue.add(maker)
			return maker
		})
	}

	/**
	 * A recording made already, at random, not the last one when another is made. Its index, or −1 while none is made
	 * (never made on the spot: a stall; the bed comes in a moment later).
	 */
	private pick(): number {
		const made = this.made
		if (!made?.length) return -1
		const ready = made.map((m, i) => (m instanceof ShotMaker ? (m.done ? i : -1) : i)).filter((i) => i >= 0)
		if (!ready.length) return -1
		const others = ready.filter((i) => i !== this.last)
		const choice = others.length ? others : ready
		const i = choice[Math.floor(Math.random() * choice.length)]
		const got = made[i]
		if (got instanceof ShotMaker) made[i] = makerBuffer(this.ctx, got)
		this.last = i
		return i
	}

	/** Recording `i` from `at` on the context's clock, at the set's level, without its ends, faded over the seam. */
	private lay(i: number, at: number) {
		const buf = this.made?.[i]
		if (!(buf instanceof AudioBuffer)) return
		const { trim, seam } = this.spec
		const level = this.levels[i]
		const cut = Math.min(trim, buf.duration / 4)
		const length = buf.duration - 2 * cut
		const fade = Math.min(seam, length / 3)
		const src = this.ctx.createBufferSource()
		src.buffer = buf
		const env = this.ctx.createGain()
		env.gain.setValueAtTime(0, at)
		env.gain.linearRampToValueAtTime(level, at + fade)
		env.gain.setValueAtTime(level, at + length - fade)
		env.gain.linearRampToValueAtTime(0, at + length)
		src.connect(env).connect(this.gain)
		src.onended = () => env.disconnect()
		src.start(at, cut, length)
		this.next = at + length - fade
	}
}
