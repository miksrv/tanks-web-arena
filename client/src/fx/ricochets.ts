import { RICOCHET_SOUND } from '@game/config'
import { type At, rateOf, type Place } from './place'
import { bankTakes, type MakeQueue } from './shotSound'
import { TakePlayer } from './takePlayer'

// Ricochets, played from their recipes (`RICOCHET_SOUND.set`): one at random for each shell that glances off.

export class Ricochets {
	private readonly takes: TakePlayer

	constructor(ctx: AudioContext, mix: AudioNode, place: Place, queue: MakeQueue) {
		this.takes = new TakePlayer(ctx, mix, () => bankTakes(RICOCHET_SOUND.set), place, queue)
	}

	/** A shell of `caliber` mm glances off armour at `at`. */
	play(at: At, caliber: number) {
		const R = RICOCHET_SOUND
		this.takes.play(at, R.reach, R.level, rateOf(R.refCaliber, caliber, R.caliberPitch, R.pitchRange, R.vary))
	}
}
