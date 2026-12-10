import { HIT_SOUND, type HitKind } from '@game/config'
import type { At, Place } from './place'
import { bankTakes, type MakeQueue } from './shotSound'
import { TakePlayer } from './takePlayer'

// Where a shell lands or strikes, played from the recipes of its kind (`HIT_SOUND`): one at random, made for the
// gun's calibre by the speed it is played at (a larger gun's lower and longer, as `scaleShot` does to a shot).

export class HitSounds {
	private readonly takes: Record<HitKind, TakePlayer>

	constructor(ctx: AudioContext, mix: AudioNode, place: Place, queue: MakeQueue) {
		const out = ctx.createGain()
		out.gain.value = HIT_SOUND.level
		out.connect(mix)
		this.takes = {
			hard: new TakePlayer(ctx, out, () => bankTakes(HIT_SOUND.hard.set), place, queue),
			soft: new TakePlayer(ctx, out, () => bankTakes(HIT_SOUND.soft.set), place, queue),
		}
	}

	/** A shell of a gun of `kind` and `caliber` mm lands or strikes at `at`. */
	play(kind: HitKind, caliber: number, at: At) {
		const H = HIT_SOUND
		const rate = Math.pow(H[kind].caliber / Math.max(1, caliber), H.scale)
		const size = Math.min(1, H.size[0] + ((1 - H.size[0]) * caliber) / H.size[1])
		const vary = 1 + H.vary * (Math.random() * 2 - 1)
		this.takes[kind].play(at, H.reach, size, Math.min(H.rate[1], Math.max(H.rate[0], rate)) * vary)
	}
}
