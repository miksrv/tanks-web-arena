/** An aircraft's engine as the listener hears it: where it is, its throttle and speed, and whether it is their own. */
export interface PlaneVoice {
	key: object
	x: number
	y: number
	z: number
	throttle: number
	speed: number
	own: boolean
}

/** Volume and pan of an engine `d` m off, `side` (−1 left … 1 right) of the listener. */
type Placer = (x: number, z: number) => { side: number; d: number }

/** The level of the player's own engine, and of another's at the listener; m at which another's fades out. */
const OWN = 0.22
const NEAR = 0.3
const REACH = 650
/** The engine's note: Hz at idle, more with the throttle and the speed; its harmonics. */
const BASE = 46
const HARMONICS = [1, 2.01, 3.02, 4.5]

interface Voice {
	/** The engine's harmonics (`HARMONICS`), and the propeller's beat. */
	oscs: OscillatorNode[]
	lfo: OscillatorNode
	gain: GainNode
	pan: StereoPannerNode
	tone: BiquadFilterNode
}

/**
 * The battle's aircraft engines (at most one per side is up): saws a little out of tune through a dark filter, its
 * pitch with the throttle and the speed, beating with the propeller. Procedural, until the aircraft get a recipe.
 */
export class PlaneEngines {
	private readonly voices = new Map<object, Voice>()

	constructor(
		private readonly ctx: AudioContext,
		private readonly out: AudioNode,
	) {}

	update(list: readonly PlaneVoice[], place: Placer) {
		const t = this.ctx.currentTime
		const heard = new Set<object>()
		for (const p of list) {
			heard.add(p.key)
			let v = this.voices.get(p.key)
			if (!v) this.voices.set(p.key, (v = this.start()))
			const { side, d } = place(p.x, p.z)
			const dist = Math.hypot(d, p.y)
			const level = p.own ? OWN : NEAR * Math.max(0, 1 - dist / REACH) ** 2
			const f = BASE * (1 + 0.35 * p.throttle + p.speed / 160)
			v.gain.gain.setTargetAtTime(level, t, 0.15)
			v.pan.pan.setTargetAtTime(p.own ? 0 : side, t, 0.15)
			v.tone.frequency.setTargetAtTime(p.own ? 1400 : 700 + 600 * (1 - Math.min(1, dist / REACH)), t, 0.2)
			v.oscs.forEach((o, i) => o.frequency.setTargetAtTime(f * HARMONICS[i], t, 0.12))
		}
		for (const [key, v] of this.voices) {
			if (heard.has(key)) continue
			this.voices.delete(key)
			v.gain.gain.setTargetAtTime(0, t, 0.3)
			for (const o of [...v.oscs, v.lfo]) o.stop(t + 1.5)
			setTimeout(() => v.pan.disconnect(), 2000)
		}
	}

	private start(): Voice {
		const { ctx } = this
		const pan = ctx.createStereoPanner()
		pan.connect(this.out)
		const gain = ctx.createGain()
		gain.gain.value = 0
		gain.connect(pan)
		const tone = ctx.createBiquadFilter()
		tone.type = 'lowpass'
		tone.frequency.value = 900
		tone.Q.value = 0.7
		tone.connect(gain)
		// The propeller's beat: the level swings a few times a second
		const beat = ctx.createGain()
		beat.gain.value = 0.75
		beat.connect(tone)
		const lfo = ctx.createOscillator()
		lfo.frequency.value = 7
		const depth = ctx.createGain()
		depth.gain.value = 0.25
		lfo.connect(depth).connect(beat.gain)
		lfo.start()
		const oscs = HARMONICS.map((h, i) => {
			const o = ctx.createOscillator()
			o.type = i < 2 ? 'sawtooth' : 'square'
			o.frequency.value = BASE * h
			const g = ctx.createGain()
			g.gain.value = [0.5, 0.3, 0.12, 0.06][i]
			o.connect(g).connect(beat)
			o.start()
			return o
		})
		return { oscs, lfo, gain, pan, tone }
	}
}
