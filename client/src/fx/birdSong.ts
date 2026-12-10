import { BIRDSONG_SOUND } from '@game/config'
import type { Place } from './place'
import { lazyRecipe, type MakeQueue } from './shotSound'
import { TakePlayer } from './takePlayer'

/**
 * Birds singing around the listener (`BIRDSONG_SOUND`): a call at random now and then, somewhere on any side. Its
 * recordings are loaded and made only when it is first wanted (a winter or a rainy map never fetches them), off the
 * main thread.
 */
export class BirdSong {
	private takes: TakePlayer | null = null
	/** When, on the context's clock, the next call comes (0: a gap from now). */
	private next = 0
	/** × each call's level: the set's recordings brought to their mean RMS. */
	private levels: number[] = []

	constructor(
		private readonly ctx: AudioContext,
		private readonly out: AudioNode,
		private readonly place: Place,
		private readonly queue: MakeQueue,
	) {}

	/** The calls, set to be made once their recipe has come (`lazyRecipe`): null until then. */
	private made(): TakePlayer | null {
		if (this.takes) return this.takes
		const takes = lazyRecipe(BIRDSONG_SOUND.load)?.shots
		if (!takes) return null
		const mean = takes.reduce((a, s) => a + s.rms, 0) / Math.max(1, takes.length)
		this.levels = takes.map((s) => Math.pow(10, (mean - s.rms) / 20))
		this.takes = new TakePlayer(this.ctx, this.out, takes, this.place, this.queue)
		return this.takes
	}

	/**
	 * Called with the frames: `share` 1 sings as set, less in fog (`birdsongShare`: as many times as seldom, and
	 * softer), 0 not at all; `ear` where the listener is.
	 */
	update(share: number, ear: { x: number; z: number }) {
		const B = BIRDSONG_SOUND
		const t = this.ctx.currentTime
		if (share <= 0) {
			this.next = 0
			return
		}
		const gap = () => (B.gap[0] + Math.random() * (B.gap[1] - B.gap[0])) / share
		if (!this.next) this.next = t + gap()
		// Made as soon as birds are wanted, heard once some are made (never made on the spot: a stall)
		const takes = this.made()
		if (!takes || t < this.next || !takes.ready()) return
		this.next = t + gap()
		const a = Math.random() * Math.PI * 2
		const d = B.near[0] + Math.random() * (B.near[1] - B.near[0])
		const at = { x: ear.x + Math.sin(a) * d, z: ear.z + Math.cos(a) * d }
		const i = takes.choose()
		const soft = share < 1 ? B.fog.level : 1
		takes.play(at, B.reach, B.level * soft * this.levels[i], 1 + B.vary * (Math.random() * 2 - 1), i)
	}
}
