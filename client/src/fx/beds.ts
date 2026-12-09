import { AMBIENCE } from '@game/config'
import type { NoiseKind } from './engineSound'

export type BedId = 'fire' | 'river'

interface Bed {
	gain: GainNode
	pan: StereoPannerNode
	level: number
	side: number
}

/**
 * The sounds of a place, always running and silent until the listener is near one (`AMBIENCE.fire`, `.river`): a
 * vehicle on fire and running water. One voice of each, for the nearest; `set` says how loud and from which side.
 */
export class Beds {
	private readonly beds: Record<BedId, Bed>

	constructor(ctx: BaseAudioContext, out: AudioNode, noise: Record<NoiseKind, AudioBuffer>) {
		const loop = (buffer: AudioBuffer, rate = 1) => {
			const src = ctx.createBufferSource()
			src.buffer = buffer
			src.loop = true
			src.playbackRate.value = rate
			src.start(0, Math.random() * buffer.duration)
			return src
		}
		const filter = (type: BiquadFilterType, freq: number, q = 0.7) => {
			const f = ctx.createBiquadFilter()
			f.type = type
			f.frequency.value = freq
			f.Q.value = q
			return f
		}
		const gain = (value: number) => {
			const g = ctx.createGain()
			g.gain.value = value
			return g
		}
		const bed = (): Bed => {
			const pan = ctx.createStereoPanner()
			const g = gain(0)
			g.connect(pan).connect(out)
			return { gain: g, pan, level: 0, side: 0 }
		}
		// Noise played very slowly is a level that wanders at random: it shakes the flames and the water
		const wander = (rate: number) => loop(noise.white, rate)
		const sharp = ctx.createWaveShaper()
		const curve = new Float32Array(257)
		for (let i = 0; i < curve.length; i++) curve[i] = Math.pow((i / 128 - 1) * 1.6, 5)
		sharp.curve = curve

		// Fire: the roar of the flames under a crackle that snaps at random
		const fire = bed()
		const F = AMBIENCE.fire
		const roar = gain(0.7)
		wander(F.flutter).connect(gain(0.35)).connect(roar.gain)
		loop(noise.brown).connect(filter('lowpass', F.roar)).connect(roar).connect(fire.gain)
		const crackle = gain(0.04)
		wander(F.snap).connect(sharp).connect(gain(F.crackle)).connect(crackle.gain)
		loop(noise.white, 1.3)
			.connect(filter('bandpass', 3200, 0.5))
			.connect(crackle)
			.connect(fire.gain)

		// River: the wash of the water, a brighter burble over it and the low run of the stream under it
		const river = bed()
		const R = AMBIENCE.river
		loop(noise.white, 0.9)
			.connect(filter('bandpass', R.wash, 0.6))
			.connect(gain(0.5))
			.connect(river.gain)
		const burble = gain(0.25)
		wander(R.burble).connect(gain(0.6)).connect(burble.gain)
		loop(noise.white, 1.1)
			.connect(filter('bandpass', R.wash * 2.4, 1.6))
			.connect(burble)
			.connect(river.gain)
		loop(noise.brown).connect(filter('lowpass', 240)).connect(gain(0.45)).connect(river.gain)
		this.beds = { fire, river }
	}

	/** How loud the place is heard (0 = not at all) and from which side (−1 left … 1 right), from `t` on. */
	set(id: BedId, level: number, side: number, t: number) {
		const b = this.beds[id]
		if (Math.abs(level - b.level) > 0.002) b.gain.gain.setTargetAtTime((b.level = level), t, 0.35)
		if (Math.abs(side - b.side) > 0.02) b.pan.pan.setTargetAtTime((b.side = side), t, 0.2)
	}
}
