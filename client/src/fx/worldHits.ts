import { ARMOR_HIT_SOUND, FALL_SOUND, WALL_HIT_SOUND, WATER_HIT_SOUND } from '@game/config'
import { type At, type Place, rateOf } from './place'
import { bankTakes, type MakeQueue } from './shotSound'
import { TakePlayer } from './takePlayer'

/**
 * Shells striking things and things coming down, from the user's recordings: a vehicle's armour gone through
 * (`ARMOR_HIT_SOUND`, AP and HE apart), a building or a bridge (`WALL_HIT_SOUND`), a tree or a pole falling
 * (`FALL_SOUND`), a shell in water (`WATER_HIT_SOUND`).
 */
export class WorldHits {
	private readonly ap: TakePlayer
	private readonly he: TakePlayer
	private readonly wall: TakePlayer
	private readonly fall: TakePlayer
	private readonly water: TakePlayer

	constructor(ctx: AudioContext, out: AudioNode, place: Place, queue: MakeQueue) {
		const A = ARMOR_HIT_SOUND
		const take = (file: string) => () => bankTakes(A.set)?.filter((s) => s.file === file) ?? null
		this.ap = new TakePlayer(ctx, out, take(A.ap), place, queue)
		this.he = new TakePlayer(ctx, out, take(A.he), place, queue)
		this.wall = new TakePlayer(ctx, out, () => bankTakes(WALL_HIT_SOUND.set), place, queue)
		this.fall = new TakePlayer(ctx, out, () => bankTakes(FALL_SOUND.set), place, queue)
		this.water = new TakePlayer(ctx, out, () => bankTakes(WATER_HIT_SOUND.set), place, queue)
	}

	/** A shell of `caliber` mm goes through a vehicle's armour at `at`: an HE one (`he`) or an AP one. */
	armour(at: At, caliber: number, he: boolean) {
		const A = ARMOR_HIT_SOUND
		;(he ? this.he : this.ap).play(at, A.reach, A.level, rateOf(A.caliber, caliber, A.pitch, A.rate, A.vary))
	}

	/** A shell of `caliber` mm strikes a building or a bridge at `at`. */
	building(at: At, caliber: number) {
		const W = WALL_HIT_SOUND
		this.wall.play(at, W.reach, W.level, rateOf(W.caliber, caliber, W.pitch, W.rate, W.vary))
	}

	/** Lower, slower debris layer. Never force unfinished audio synthesis during a collapse. */
	collapse(at: At, strength: number, wood: boolean) {
		const sound = wood ? this.fall : this.wall
		const bank = wood ? FALL_SOUND : WALL_HIT_SOUND
		if (sound.ready()) sound.play(at, bank.reach, bank.level * strength * 0.75, 0.85 - 0.23 * strength)
	}
	/** A shell of `caliber` mm comes down in water at `at`. */
	splash(at: At, caliber: number) {
		const W = WATER_HIT_SOUND
		this.water.play(at, W.reach, W.level, rateOf(W.caliber, caliber, W.pitch, W.rate, W.vary))
	}

	/** A tree or a pole of scale `scale` comes down at `at`. */
	felled(at: At, scale: number) {
		const F = FALL_SOUND
		this.fall.play(at, F.reach, F.level, rateOf(1, scale, F.pitch, F.rate, F.vary))
	}
}
