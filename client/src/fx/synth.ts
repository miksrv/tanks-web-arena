// Sounds synthesised in the browser, with no recording behind them: the layers they are built of (filtered noise and
// sine partials) and their way to the mix. The sounds are in `fieldSounds.ts` (the war beyond the map, birds leaving
// their cover, aircraft overhead) and `cueSounds.ts` (the player's cues); `Audio` calls them.

import { AUDIO_FX } from '@game/config'
import { makeImpulse, type NoiseKind } from './audioBuffers'
import type { SoundAt } from './audio'
import { chainVoice, layerStart, releaseLayer, type Out, type Voice } from './oneShot'

const { airFar, silent, plate, ring: steelRing } = AUDIO_FX

/** One layer of filtered noise (`Synth.noise`). */
interface NoiseLayer {
	/** s after the sound's start. */
	at?: number
	gain: number
	dur: number
	type: BiquadFilterType
	freq: number
	/** The filter sweeps to this by the end. */
	to?: number
	q?: number
	attack?: number
	/**
	 * The share of `dur` the layer keeps its weight for: over it the level only falls to a third, then it dies away.
	 * Without it the layer decays from its first moment (a click, a hiss).
	 */
	body?: number
}

/** The voice of a flight overhead: its engines, the air around them, and the note they drone on. */
export interface Flight {
	oscs: OscillatorNode[]
	air: AudioBufferSourceNode
	gain: GainNode
	pan: StereoPannerNode
	note: number
}

/** Volume, stereo pan and distance of a sound at `at` heard up to `reach` metres (`Audio.place`). */
type PlaceOf = (at: SoundAt, reach: number, dim?: boolean) => [number, number, number]

/** The synthesiser: one-shots of the world fade and darken with distance and are panned by their bearing. */
export class Synth {
	/** The aircraft overhead, while a flight is on. */
	flight: Flight | null = null
	/** Where every synthesised sound goes, to the mix. */
	readonly out: GainNode
	/** The country around: the tails of the world's sounds. */
	readonly reverb: ConvolverNode

	constructor(
		readonly ctx: AudioContext,
		mix: AudioNode,
		readonly buffers: Record<NoiseKind, AudioBuffer>,
		/** The listener (`Audio.listen`). */
		readonly ear: { readonly x: number; readonly z: number },
		readonly place: PlaceOf,
		private readonly isMuted: () => boolean,
	) {
		this.out = ctx.createGain()
		this.out.connect(mix)
		this.reverb = ctx.createConvolver()
		this.reverb.buffer = makeImpulse(ctx, 2.6)
		const wet = ctx.createGain()
		wet.gain.value = 0.55
		this.reverb.connect(wet).connect(this.out)
	}

	get muted(): boolean {
		return this.isMuted()
	}

	/** The node a sound connects to: through a stereo panner when off-centre. */
	private panned(ctx: AudioContext, out: AudioNode, pan: number, chain: AudioNode[]): AudioNode {
		if (Math.abs(pan) < 0.01) return out
		const p = ctx.createStereoPanner()
		p.pan.value = pan
		p.connect(out)
		chain.push(p)
		return p
	}

	/**
	 * Entry chain for a sound of the world at `at` heard up to `reach` metres: air absorption (distant sounds lose
	 * their crack), panning, and a reverb send that grows with distance. `null` when it is too far to hear.
	 */
	voice(at: SoundAt, reach: number): Voice | null {
		if (this.muted) return null
		const { ctx } = this
		const [v, pan, d] = this.place(at, reach, false)
		if (v <= 0.01) return null
		const far = Math.min(1, d / reach)
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.frequency.value = 16000 * Math.pow(airFar, Math.sqrt(far))
		const send = ctx.createGain()
		const chain: AudioNode[] = [air, send]
		air.connect(this.panned(ctx, this.out, pan, chain))
		send.gain.value = 0.15 + 0.6 * far
		air.connect(send).connect(this.reverb)
		return chainVoice({ node: air, v, far, lag: 0, chain, layers: 0 })
	}

	/** Filtered noise with a fast attack and exponential decay (see `NoiseLayer`). */
	noise(out: Out, kind: NoiseKind, l: NoiseLayer) {
		if (l.gain <= 0 || this.muted) return
		const { gain, dur, freq, to = freq, attack = 0.002, body = 0 } = l
		const [node, t] = layerStart(this.ctx, out, l.at ?? 0)
		const src = this.ctx.createBufferSource()
		src.buffer = this.buffers[kind]
		src.loop = true
		src.playbackRate.value = 0.9 + Math.random() * 0.2
		const f = this.ctx.createBiquadFilter()
		f.type = l.type
		f.Q.value = l.q ?? 0.7
		f.frequency.setValueAtTime(freq, t)
		if (to !== freq) f.frequency.exponentialRampToValueAtTime(to, t + dur)
		const g = this.ctx.createGain()
		g.gain.setValueAtTime(silent, t)
		g.gain.linearRampToValueAtTime(gain, t + attack)
		if (body > 0) g.gain.exponentialRampToValueAtTime(gain * 0.33, t + attack + dur * body)
		g.gain.exponentialRampToValueAtTime(silent, t + dur)
		src.connect(f).connect(g).connect(node)
		src.start(t, Math.random() * 1.5)
		src.stop(t + dur + 0.05)
		releaseLayer(out, src, [src, f, g])
	}

	/** One oscillator partial; `slide` is the pitch ratio reached at the end. */
	partial(
		out: Out,
		delay: number,
		freq: number,
		gain: number,
		dur: number,
		slide = 1,
		type: OscillatorType = 'sine',
		attack = 0.002,
		hold = 0,
	) {
		if (gain <= 0 || this.muted) return
		const [node, t] = layerStart(this.ctx, out, delay)
		const o = this.ctx.createOscillator()
		o.type = type
		o.frequency.setValueAtTime(freq, t)
		if (slide !== 1) o.frequency.exponentialRampToValueAtTime(Math.max(15, freq * slide), t + dur)
		const g = this.ctx.createGain()
		g.gain.setValueAtTime(silent, t)
		g.gain.linearRampToValueAtTime(gain, t + attack)
		// The body of a report: it stays near its full weight for `hold` s before it dies away
		if (hold > 0) g.gain.exponentialRampToValueAtTime(gain * 0.6, t + attack + hold)
		g.gain.exponentialRampToValueAtTime(silent, t + dur + hold)
		o.connect(g).connect(node)
		o.start(t)
		o.stop(t + dur + hold + 0.05)
		releaseLayer(out, o, [o, g])
	}

	/** A struck steel plate: inharmonic partials, the higher ones dying first. */
	ring(out: Out, delay: number, base: number, gain: number, dur: number) {
		plate.forEach((r, i) => {
			const f = base * r * (0.96 + Math.random() * 0.08)
			this.partial(
				out,
				delay,
				f,
				(gain * steelRing.level) / (1 + i * 1.2),
				(dur * steelRing.length) / (1 + i * 0.9),
			)
		})
	}
}
