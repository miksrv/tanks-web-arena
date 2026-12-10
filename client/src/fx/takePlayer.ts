import type { ShotTake } from '@game/config'
import { airCutoff, type At, type Place, playOnce } from './place'
import { type MakeQueue, ShotMaker, whenSoundBank } from './shotSound'

/**
 * A few measured one-shots of one kind (`ShotTake`: ricochets, hits), all made off the main thread as soon as they
 * are there (`MakeQueue`), then one at random each time, never the same twice running: placed on the map, darker and
 * later with distance (it comes at the speed of sound). Given as a call, they are asked for until they come (the
 * sound bank, `bankTakes`): silent until then.
 */
export class TakePlayer {
	private made: (ShotMaker | AudioBuffer)[] | null = null
	private last = -1

	constructor(
		private readonly ctx: AudioContext,
		private readonly out: AudioNode,
		private readonly takes: readonly ShotTake[] | (() => readonly ShotTake[] | null),
		/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
		private readonly place: Place,
		private readonly queue: MakeQueue,
	) {
		// Set to be made as soon as they are there, not at the first one played (made on the spot, a stall)
		if (typeof takes === 'function') whenSoundBank(() => this.all())
		else this.all()
	}

	/** Them all, set to be made once they are there: none until then. */
	private all(): (ShotMaker | AudioBuffer)[] {
		if (this.made) return this.made
		const takes = typeof this.takes === 'function' ? this.takes() : this.takes
		if (!takes) return []
		this.made = takes.map((take) => {
			const maker = new ShotMaker(take, this.ctx.sampleRate)
			this.queue.add(maker)
			return maker
		})
		return this.made
	}

	private buffer(i: number): AudioBuffer {
		const made = this.all()
		const got = made[i]
		if (!(got instanceof ShotMaker)) return got
		const buf = this.queue.finish(this.ctx, got)
		made[i] = buf
		return buf
	}

	private isReady(i: number): boolean {
		const got = this.all()[i]
		return !(got instanceof ShotMaker) || got.done
	}

	/** Some of them are made already. */
	ready(): boolean {
		return this.all().some((_, i) => this.isReady(i))
	}

	/**
	 * The one to play next: any made already but the last one (one still being made would be made on the spot, a
	 * stall); when none is made yet, any.
	 */
	choose(): number {
		const n = this.all().length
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
		if (!this.all().length) return
		const [v, pan, d] = this.place(at, reach)
		if (v <= 0.01) return
		const i = take
		this.last = i
		playOnce(this.ctx, this.out, this.buffer(i), { rate, level: v * level, pan, cutoff: airCutoff(d, reach), d })
	}
}
