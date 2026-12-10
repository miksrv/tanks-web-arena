// The old procedural sound, off while the sound is made anew from recordings (`SOUND_REBUILD.legacy`) but for the
// sounds kept (`SOUND_REBUILD.kept`): its way to the mix and the layers its voices are built of. The voices are in
// `legacyGuns.ts`, `legacyHits.ts`, `legacyCues.ts` and `keptSounds.ts`; `Audio` calls them.

import { AMBIENCE, AUDIO_FX, GUN_SOUND, SOUND_REBUILD, type KeptSound } from '@game/config'
import { driveCurve, makeImpulse } from './audioBuffers'
import type { SoundAt } from './audio'
import type { NoiseKind } from './engineSound'
import { chainVoice, layerStart, releaseLayer, type Out, type Voice } from './oneShot'

const { airFar, silent, plate, drive, echo, ring: steelRing } = AUDIO_FX

/** One layer of filtered noise (`LegacySound.noise`). */
export interface NoiseLayer {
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
export type PlaceOf = (at: SoundAt, reach: number, dim?: boolean) => [number, number, number]

// Procedural sound: engines and tracks (each vehicle in the voice of its own engine, see `ENGINES`), layered
// gunfire voiced by the gun, armour hits, ricochets, explosions, and the war heard from beyond the map. No assets.
// One-shots are built from noise layers (crack, knock, blast, rumble) and sine partials (sub thump, metal ring),
// fade and darken with distance, are panned by their bearing from the camera, are squeezed together by a soft
// clipper (a near blast is dense, a far one clean) and feed a shared outdoor reverb; gunfire and explosions far
// away arrive late, at the speed of sound, and a near gun's report comes back off the country around.
export class LegacySound {
	/** When the bursts of the last `AUDIO_FX.bursts.window` s were heard (context time). */
	readonly burstTimes: number[] = []
	lastRocket = -Infinity
	/** The aircraft overhead, while a flight is on. */
	flight: Flight | null = null
	/**
	 * Where every old sound goes, to the mix: silent while the sounds are made anew (`SOUND_REBUILD`). The world's
	 * one-shots are not even made then (`voice`).
	 */
	readonly legacy: GainNode
	/** Where the old sounds kept (`SOUND_REBUILD.kept`) go, to the mix, with a reverb of their own. */
	readonly kept: GainNode
	readonly keptReverb: ConvolverNode
	/** Where the sounds of the world go: the soft clipper before the mix. */
	private readonly punch: GainNode
	readonly reverb: ConvolverNode

	constructor(
		readonly ctx: AudioContext,
		mix: AudioNode,
		readonly buffers: Record<NoiseKind, AudioBuffer>,
		/** The listener (`Audio.listen`). */
		readonly ear: { readonly x: number; readonly z: number },
		readonly place: PlaceOf,
		/** The engines and the weather drop for a moment under a big sound of the player's own (`Audio.duckBed`). */
		readonly duckBed: (share?: number) => void,
		private readonly isMuted: () => boolean,
	) {
		this.legacy = ctx.createGain()
		this.legacy.gain.value = SOUND_REBUILD.legacy ? 1 : 0
		this.legacy.connect(mix)
		// The world's sounds: scaled into the clipper's range → soft clipper → back up → mix
		this.punch = ctx.createGain()
		this.punch.gain.value = drive.pre
		const clip = ctx.createWaveShaper()
		clip.curve = driveCurve(drive.pre, drive.amount)
		clip.oversample = '2x'
		const post = ctx.createGain()
		post.gain.value = drive.post
		this.punch.connect(clip).connect(post).connect(this.legacy)
		this.reverb = ctx.createConvolver()
		this.reverb.buffer = makeImpulse(ctx, 2.6)
		const wet = ctx.createGain()
		wet.gain.value = 0.55
		this.reverb.connect(wet).connect(this.legacy)
		// The old sounds kept: heard whatever the rest of the old sounds do, through a reverb of their own (the shared one
		// carries the old sounds' tails, silent with them)
		this.kept = ctx.createGain()
		this.kept.connect(mix)
		this.keptReverb = ctx.createConvolver()
		this.keptReverb.buffer = this.reverb.buffer
		const keptWet = ctx.createGain()
		keptWet.gain.value = wet.gain.value
		this.keptReverb.connect(keptWet).connect(this.kept)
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
	 * Entry chain for a world sound at `at` heard up to `reach` metres: air absorption (distant sounds lose
	 * their crack), panning, and a reverb send that grows with distance. `null` when it is too far to hear.
	 * `clean`: past the soft clipper (the faint sounds of the war beyond the map). `kept`: an old sound the user kept
	 * (`SOUND_REBUILD.kept`): heard with the old sounds off, past the clipper, through its own reverb.
	 */
	voice(at: SoundAt, reach: number, travels = false, clean = false, kept?: KeptSound): Voice | null {
		const keep = kept !== undefined && SOUND_REBUILD.kept.includes(kept)
		if (this.muted) return null
		if (!SOUND_REBUILD.legacy && !keep) return null
		const ctx = this.ctx
		const out = keep ? this.kept : clean ? this.legacy : this.punch
		const reverb = keep ? this.keptReverb : this.reverb
		const [v, pan, d] = this.place(at, reach, !clean)
		if (v <= 0.01) return null
		const far = Math.min(1, d / reach)
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.frequency.value = 16000 * Math.pow(airFar, Math.sqrt(far))
		const send = ctx.createGain()
		const chain: AudioNode[] = [air, send]
		air.connect(this.panned(ctx, out, pan, chain))
		send.gain.value = 0.15 + 0.6 * far
		air.connect(send).connect(reverb)
		// Sound takes its time over the field: the flash comes first, the report after it
		const lag = travels ? Math.min(GUN_SOUND.maxLag, d / GUN_SOUND.sound) : 0
		return chainVoice({ node: air, v, far, lag: lag < 0.05 ? 0 : lag, chain, layers: 0 })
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

	/**
	 * The report of a near gun or blast coming back off the woods and the hills (`AUDIO_FX.echo`): a few darker
	 * copies, each from a side of its own, after the way out and back. `size` is the sound's size factor (1 for the
	 * reference gun), `from` its own voice.
	 */
	echoes(at: SoundAt, from: Voice, size: number) {
		if (from.far > echo.from) return
		const src = at ?? this.ear
		for (let i = 0; i < echo.count; i++) {
			const a = Math.random() * Math.PI * 2
			const d = echo.dist[0] + Math.random() * (echo.dist[1] - echo.dist[0])
			const wall = { x: src.x + Math.cos(a) * d, z: src.z + Math.sin(a) * d }
			const s = this.voice(wall, echo.reach)
			if (!s) continue
			const back = Math.hypot(wall.x - this.ear.x, wall.z - this.ear.z)
			s.lag = from.lag + (d + back) / GUN_SOUND.sound
			const v = echo.gain * from.v * s.v * (1 - from.far)
			this.noise(s, 'brown', {
				gain: v,
				dur: 0.45 + 0.35 * size,
				type: 'lowpass',
				freq: 1100 / size,
				to: 110,
				q: 0.6,
				attack: 0.02,
				body: 0.2,
			})
			this.partial(s, 0, 70 / Math.sqrt(size), 0.5 * v, 0.4 + 0.2 * size, 0.5, 'sine', 0.02)
		}
	}
}

/** Rain on the hull and the field around: band-limited noise, always running, faded in by `Audio.rain`. */
export function startRain(ctx: AudioContext, out: AudioNode, white: AudioBuffer, level: number): GainNode {
	const src = ctx.createBufferSource()
	src.buffer = white
	src.loop = true
	const hp = ctx.createBiquadFilter()
	hp.type = 'highpass'
	hp.frequency.value = 900
	const lp = ctx.createBiquadFilter()
	lp.type = 'lowpass'
	lp.frequency.value = 5200
	const rainGain = ctx.createGain()
	rainGain.gain.value = level
	src.connect(hp).connect(lp).connect(rainGain).connect(out)
	src.start()
	return rainGain
}

/**
 * The wind over the field: a soft band of noise that swells and drops, each ear on a beat of its own, always
 * running, faded in by `Audio.wind`.
 */
export function startWind(ctx: AudioContext, out: AudioNode, brown: AudioBuffer, level: number): GainNode {
	const src = ctx.createBufferSource()
	src.buffer = brown
	src.loop = true
	src.playbackRate.value = 0.8
	const band = ctx.createBiquadFilter()
	band.type = 'bandpass'
	band.frequency.value = 380
	band.Q.value = 0.5
	// The gusts: the band's pitch and the level drift on two slow beats that never line up
	const swell = ctx.createGain()
	swell.gain.value = 0.65
	for (const [rate, depth, param] of [
		[AMBIENCE.wind.gust, 0.35, swell.gain],
		[AMBIENCE.wind.gust * 0.37, 150, band.frequency],
	] as const) {
		const lfo = ctx.createOscillator()
		lfo.frequency.value = rate
		const d = ctx.createGain()
		d.gain.value = depth
		lfo.connect(d).connect(param)
		lfo.start()
	}
	const windGain = ctx.createGain()
	windGain.gain.value = level
	// The weight of the wind on the ear: a rumble under the band, which a recorded wind is half made of
	const low = ctx.createBiquadFilter()
	low.type = 'lowpass'
	low.frequency.value = AMBIENCE.wind.low[0]
	const lowGain = ctx.createGain()
	lowGain.gain.value = AMBIENCE.wind.low[1]
	src.connect(low).connect(lowGain).connect(swell)
	src.connect(band).connect(swell).connect(windGain).connect(out)
	src.start()
	return windGain
}
