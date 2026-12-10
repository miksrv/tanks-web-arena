import { GUN_SOUND, SHOT_SOUND, type GunSoundId } from '@game/config'
import { airCutoff, type At, type Place } from './place'
import { gunShot, type MakeQueue, ShotMaker } from './shotSound'

/** Where a sound comes from on the map; `null` is the listener's own tank. */
export type { At } from './place'

// The guns' shots (`GUN_SOUNDS`), played from their recipes. Each gun's shot is made once, between frames
// (`MakeQueue`), as soon as the gun is in the battle (`prepare`). A shot fired before its gun's is made is finished on
// the spot.

export class GunShots {
	/** Per gun: its shot being made, then made; null: the gun has none. */
	private readonly made = new Map<GunSoundId, ShotMaker | AudioBuffer | null>()
	private readonly out: GainNode

	constructor(
		private readonly ctx: AudioContext,
		mix: AudioNode,
		/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
		private readonly place: Place,
		/** The player's own shot: the engines drop under it for a moment. */
		private readonly duck: () => void,
		private readonly queue: MakeQueue,
	) {
		this.out = ctx.createGain()
		this.out.gain.value = SHOT_SOUND.level
		this.out.connect(mix)
	}

	/** The gun is in the battle: its shot is made between frames, if it is not yet. */
	prepare(id: GunSoundId) {
		if (this.made.has(id)) return
		const take = gunShot(id)
		if (!take) {
			this.made.set(id, null)
			return
		}
		const maker = new ShotMaker(take, this.ctx.sampleRate)
		this.made.set(id, maker)
		// Before the rest: a gun of the battle may fire any moment
		this.queue.add(maker, true)
	}

	private buffer(id: GunSoundId): AudioBuffer | null {
		this.prepare(id)
		const got = this.made.get(id)
		if (!(got instanceof ShotMaker)) return got ?? null
		const buf = this.queue.finish(this.ctx, got)
		this.made.set(id, buf)
		return buf
	}

	/**
	 * A gun of `caliber` mm goes off at `at`: as loud as its size (`SHOT_SOUND.size`), a rocket of a salvo at its own
	 * level (`SHOT_SOUND.salvo`), darker and later with distance (it comes at the speed of sound).
	 */
	fire(id: GunSoundId, caliber: number, at: At, salvo: boolean) {
		const S = SHOT_SOUND
		const [v, pan, d] = this.place(at, S.reach)
		if (v <= 0.01) return
		const buf = this.buffer(id)
		if (!buf) return
		const { ctx } = this
		const size = Math.min(1, S.size[0] + ((1 - S.size[0]) * caliber) / S.size[1])
		const far = Math.min(1, d / S.reach)
		const lag = Math.min(GUN_SOUND.maxLag, d / GUN_SOUND.sound)
		const t = ctx.currentTime + (lag < 0.05 ? 0 : lag)
		const src = ctx.createBufferSource()
		src.buffer = buf
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.frequency.value = airCutoff(far, 1)
		const gain = ctx.createGain()
		// A rocket of a salvo: brought to its level, whatever its recording's
		const take = salvo ? gunShot(id) : null
		gain.gain.value = v * (take ? Math.pow(10, (S.salvo - take.rms) / 20) : size)
		const nodes: AudioNode[] = [src, air, gain]
		src.connect(air).connect(gain)
		if (Math.abs(pan) < 0.01) gain.connect(this.out)
		else {
			const p = ctx.createStereoPanner()
			p.pan.value = pan
			gain.connect(p).connect(this.out)
			nodes.push(p)
		}
		src.onended = () => nodes.forEach((n) => n.disconnect())
		src.start(t)
		if (!at) this.duck()
	}
}
