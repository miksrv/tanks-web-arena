import { GUN_SOUND, type ShotTake } from '@game/config'
import { airCutoff, type At, type Place } from './place'
import { type MakeQueue, ShotMaker } from './shotSound'

/**
 * A few measured one-shots of one kind (`ShotTake`: ricochets, hits), all made between frames as the battle starts
 * (`MakeQueue`), then one at random each time, never the same twice running: placed on the map, darker and later
 * with distance (it comes at the speed of sound).
 */
export class TakePlayer {
	private readonly made: (ShotMaker | AudioBuffer)[]
	private last = -1

	constructor(
		private readonly ctx: AudioContext,
		private readonly out: AudioNode,
		takes: readonly ShotTake[],
		/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
		private readonly place: Place,
		private readonly queue: MakeQueue,
	) {
		this.made = takes.map((take) => {
			const maker = new ShotMaker(take, ctx.sampleRate)
			queue.add(maker)
			return maker
		})
	}

	private buffer(i: number): AudioBuffer {
		const got = this.made[i]
		if (!(got instanceof ShotMaker)) return got
		const buf = this.queue.finish(this.ctx, got)
		this.made[i] = buf
		return buf
	}

	private isReady(i: number): boolean {
		const got = this.made[i]
		return !(got instanceof ShotMaker) || got.done
	}

	/** Some of them are made already. */
	ready(): boolean {
		return this.made.some((_, i) => this.isReady(i))
	}

	/**
	 * The one to play next: any made already but the last one (one still being made would be made on the spot, a
	 * stall); when none is made yet, any.
	 */
	choose(): number {
		const n = this.made.length
		const ready: number[] = []
		for (let i = 0; i < n; i++) if (i !== this.last && this.isReady(i)) ready.push(i)
		if (ready.length) return ready[Math.floor(Math.random() * ready.length)]
		if (this.last >= 0 && this.isReady(this.last)) return this.last
		return n > 1 ? (this.last + 1 + Math.floor(Math.random() * (n - 1))) % n : 0
	}

	/**
	 * One of them (`take`, or `choose()`'s) at `at`, heard up to `reach` m, × `level`, played `rate` × as fast (higher
	 * and shorter).
	 */
	play(at: At, reach: number, level: number, rate: number, take = this.choose()) {
		if (!this.made.length) return
		const [v, pan, d] = this.place(at, reach)
		if (v <= 0.01) return
		const i = take
		this.last = i
		const { ctx } = this
		const src = ctx.createBufferSource()
		src.buffer = this.buffer(i)
		src.playbackRate.value = rate
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.frequency.value = airCutoff(d, reach)
		const gain = ctx.createGain()
		gain.gain.value = v * level
		const nodes: AudioNode[] = [src, air, gain]
		src.connect(air).connect(gain)
		if (Math.abs(pan) < 0.01) gain.connect(this.out)
		else {
			const p = ctx.createStereoPanner()
			p.pan.value = pan
			gain.connect(p).connect(this.out)
			nodes.push(p)
		}
		src.onended = () => nodes.forEach((x) => x.disconnect())
		const lag = Math.min(GUN_SOUND.maxLag, d / GUN_SOUND.sound)
		src.start(ctx.currentTime + (lag < 0.05 ? 0 : lag))
	}
}
