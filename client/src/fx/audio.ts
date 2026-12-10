import {
	AMBIENCE,
	AUDIO_FX,
	GUN_SOUND,
	moveSoundOf,
	MUSIC,
	RADIO_SOUND,
	RAIN_SOUND,
	RELOADED_SOUND,
	TANK_BLAST_SOUND,
	SOUND_REBUILD,
	type EngineId,
	type FarGun,
	type GunSoundId,
	type HitKind,
	type KeptSound,
	type Role,
	WINTER_SOUND,
} from '@game/config'
import { driveCurve, makeImpulse, makeNoise } from './audioBuffers'
import { Beds, type BedId } from './beds'
import { EngineMix, type EngineSource, type Voices } from './engineMix'
import { EngineSound } from './engineSound'
import { GunShots } from './gunShots'
import { MoveSound } from './moveSound'
import { HitSounds } from './hitSounds'
import { IncomingSound, type IncomingKind } from './incomingSound'
import { Ricochets } from './ricochets'
import { TakePlayer } from './takePlayer'
import { WorldHits } from './worldHits'
import { FireSound } from './fireSound'
import { WeatherBed } from './weatherBed'
import { BirdSong } from './birdSong'
import { MakeQueue } from './shotSound'
import { saveSettings, settings } from '../settings'
import { Music } from './music'
import type { EngineState, NoiseKind } from './engineSound'
import { chainVoice, layerStart, releaseLayer, type Out, type Voice } from './oneShot'

/** Where a sound comes from on the map; `null` is the listener's own tank (centred, full volume). */
export type SoundAt = { x: number; z: number } | null

const { panWidth, panNear, airFar, silent, plate, drive, duck, echo, ring: steelRing, far: farDim, bursts } = AUDIO_FX
/** The level of every sound of the world in the mix. */
const MIX = 0.8
/** The engines of a flight overhead: each a little off the note, and one a fifth above. */
const DRONE = [1, 1.012, 0.991, 1.506]

/** What a gun sounds like: its size, how fast the shell leaves it, and what is on the muzzle. */
export interface GunVoice {
	caliber: number // mm
	velocity: number // m/s
	brake: boolean // a muzzle brake throws the blast sideways: louder and harsher
	howitzer: boolean // a short barrel and a small charge: a boom with little crack
}

/** One layer of filtered noise (`Audio.noise`). */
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
interface Flight {
	oscs: OscillatorNode[]
	air: AudioBufferSourceNode
	gain: GainNode
	pan: StereoPannerNode
	note: number
}

/** An aircraft of a flight overhead, as the listener hears it: where it is and how fast it comes nearer, m/s. */
export interface DroneState {
	x: number
	z: number
	height: number
	closing: number
}

// Procedural sound: engines and tracks (each vehicle in the voice of its own engine, see `ENGINES`), layered
// gunfire voiced by the gun, armour hits, ricochets, explosions, and the war heard from beyond the map. No assets.
// One-shots are built from noise layers (crack, knock, blast, rumble) and sine partials (sub thump, metal ring),
// fade and darken with distance, are panned by their bearing from the camera, are squeezed together by a soft
// clipper (a near blast is dense, a far one clean) and feed a shared outdoor reverb; gunfire and explosions far
// away arrive late, at the speed of sound, and a near gun's report comes back off the country around.
export class Audio {
	private ctx: AudioContext | null = null
	/** When the bursts of the last `AUDIO_FX.bursts.window` s were heard (context time). */
	private readonly burstTimes: number[] = []
	private buffers: Record<NoiseKind, AudioBuffer> | null = null
	private master: GainNode | null = null
	private mix: GainNode | null = null
	/**
	 * Where every old sound goes, to the mix: silent while the sounds are made anew (`SOUND_REBUILD`). The world's
	 * one-shots are not even made then (`voice`).
	 */
	private legacy: GainNode | null = null
	/** Where the old sounds kept (`SOUND_REBUILD.kept`) go, to the mix, with a reverb of their own. */
	private kept: GainNode | null = null
	private keptReverb: ConvolverNode | null = null
	/** Where the sounds of the world go: the soft clipper before the mix. */
	private punch: GainNode | null = null
	/** The engines, the rain and the wind: pushed down for a moment by the player's own gun (`duckBed`). */
	private bed: GainNode | null = null
	private reverb: ConvolverNode | null = null
	private engines: EngineMix | null = null
	/** The looping rain hiss and wind, and the levels they should be at (kept even before the context exists). */
	private rainGain: GainNode | null = null
	private rainLevel = 0
	private windGain: GainNode | null = null
	private beds: Beds | null = null
	private lastRocket = -Infinity
	/** The guns' shots, from their recipes (silent with the old sounds on: they have their own). */
	private guns: GunShots | null = null
	/** Ricochets, from their recipes (silent with the old sounds on, likewise). */
	private ricochets: Ricochets | null = null
	/** The radio opening for a quick command, from its recipe (likewise), and when it last did. */
	private radioTakes: TakePlayer | null = null
	/** The gun loaded again, from its recipe (likewise). */
	private reloadTakes: TakePlayer | null = null
	private lastRadio = -Infinity
	/** Where shells land or strike, from their recipes (likewise). */
	private hits: HitSounds | null = null
	/** Shells striking armour and buildings, trees coming down, from their recipes (likewise). */
	private worldHits: WorldHits | null = null
	/** The nearest burning vehicle's fire, from its recipe (likewise). */
	private fireSound: FireSound | null = null
	/** The rain and the winter, from their recipes (likewise). */
	private rainBed: WeatherBed | null = null
	private winterBed: WeatherBed | null = null
	/** Birds singing around, from their recipes (likewise). */
	private birdSong: BirdSong | null = null
	/** The whistles of shells coming down, from their recipes (likewise). */
	private incomingSound: IncomingSound | null = null
	private windLevel = 0
	/** The aircraft overhead, while a flight is on. */
	private flight: Flight | null = null
	/** The music: beside the world's sounds, straight to the master (no compressor, no clipper). */
	private tunes: Music | null = null
	/** 0…1: the world's sounds held down under the count's music (`music`). */
	private worldLevel = 1
	/** Remembered between visits (per browser). */
	muted = !settings.sound
	/** Simulation paused: the context is suspended and stays so until `setPaused(false)`. */
	private paused = false
	/** The context should run: sound on, the battle not paused and the tab in view. */
	private get live(): boolean {
		return !this.paused && !this.muted && !document.hidden
	}
	private readonly ear = { x: 0, z: 0, yaw: 0 }

	constructor() {
		// Every key or click tries to start the sound: a first key that is not an activating gesture (Esc) leaves the
		// context suspended, and iOS stops a running one (a call, another app's sound) and gives it back only to a
		// gesture. So for the page's life; with the context running it does nothing.
		// iOS lets audio start only from the end of a touch: a tablet needs `touchend` as well
		for (const g of ['keydown', 'mousedown', 'touchend'] as const) window.addEventListener(g, () => this.ensure())
		// Silent while the tab is hidden (engines and rain would play on in the background); back when the player returns
		document.addEventListener('visibilitychange', () => {
			if (!this.ctx) return
			if (document.hidden) {
				this.ctx.suspend().catch(() => undefined)
				this.tunes?.hide()
			}
			// Whatever the state says: a suspend still under way after a quick switch would otherwise win
			else if (this.live) this.ctx.resume().catch(() => undefined)
		})
	}

	private ensure() {
		if (this.ctx) {
			// Not only 'suspended': iOS has 'interrupted' too
			if (this.ctx.state !== 'running' && this.live) this.ctx.resume().catch(() => undefined)
			return
		}
		const ctx = (this.ctx = new AudioContext())
		// Muted: the context sleeps, nothing is processed
		if (this.muted) ctx.suspend().catch(() => undefined)
		this.buffers = { white: makeNoise(ctx, 'white', 2), brown: makeNoise(ctx, 'brown', 2) }
		// mix → compressor (several booms at once must not clip) → master (mute) → speakers
		this.master = ctx.createGain()
		this.master.gain.value = this.muted ? 0 : 1
		this.master.connect(ctx.destination)
		const comp = ctx.createDynamicsCompressor()
		comp.threshold.value = -14
		comp.knee.value = 10
		comp.ratio.value = 4
		comp.attack.value = 0.003
		comp.release.value = 0.25
		comp.connect(this.master)
		this.tunes = new Music(ctx, this.master)
		// Nothing under the lowest note a speaker plays: the noise the blasts are made of reaches down to a standstill,
		// and what nobody hears would only take the room the rest needs
		const floor = ctx.createBiquadFilter()
		floor.type = 'highpass'
		floor.frequency.value = AUDIO_FX.floor
		floor.connect(comp)
		this.mix = ctx.createGain()
		this.mix.gain.value = MIX * this.worldLevel
		this.mix.connect(floor)
		this.legacy = ctx.createGain()
		this.legacy.gain.value = SOUND_REBUILD.legacy ? 1 : 0
		this.legacy.connect(this.mix)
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
		this.kept.connect(this.mix)
		this.keptReverb = ctx.createConvolver()
		this.keptReverb.buffer = this.reverb.buffer
		const keptWet = ctx.createGain()
		keptWet.gain.value = wet.gain.value
		this.keptReverb.connect(keptWet).connect(this.kept)
		this.bed = ctx.createGain()
		this.bed.connect(this.mix)
		// The old beds (rain, wind, the country around) are silent with the rest of the old sounds
		const oldBed = ctx.createGain()
		oldBed.gain.value = SOUND_REBUILD.legacy ? 1 : 0
		oldBed.connect(this.bed)
		const buffers = this.buffers
		const voices: Voices = SOUND_REBUILD.legacy
			? { of: (v) => v.engine, make: (key, out) => new EngineSound(ctx, out, buffers, key as EngineId) }
			: {
					// One voice per class and chassis (`moveSoundOf`)
					of: (v) => moveSoundOf(v.role, v.engine)?.key ?? null,
					make: (key, out) => {
						const [role, engine] = key.split(':') as [Role, EngineId]
						const recipe = moveSoundOf(role, engine)?.recipe ?? {
							refs: '',
							run: [],
							idle: [],
						}
						return new MoveSound(ctx, out, key, recipe)
					},
				}
		this.engines = new EngineMix(ctx, this.bed, voices, (at, reach) => this.place(at, reach))
		if (!SOUND_REBUILD.legacy) {
			const queue = new MakeQueue()
			const place = (at: SoundAt, reach: number) => this.place(at, reach)
			this.guns = new GunShots(ctx, this.mix, place, () => this.duckBed(), queue)
			this.ricochets = new Ricochets(ctx, this.mix, place, queue)
			this.incomingSound = new IncomingSound(ctx, this.mix, place, queue)
			this.hits = new HitSounds(ctx, this.mix, place, queue)
			this.worldHits = new WorldHits(ctx, this.mix, place, queue)
			this.fireSound = new FireSound(ctx, this.mix, place, queue)
			this.rainBed = new WeatherBed(ctx, this.mix, RAIN_SOUND, queue)
			this.winterBed = new WeatherBed(ctx, this.mix, WINTER_SOUND, queue)
			this.birdSong = new BirdSong(ctx, this.mix, place, queue)
			const radio = ctx.createGain()
			radio.gain.value = RADIO_SOUND.level
			radio.connect(this.mix)
			this.radioTakes = new TakePlayer(ctx, radio, RADIO_SOUND.set.shots, place, queue)
			this.reloadTakes = new TakePlayer(ctx, this.mix, RELOADED_SOUND.set.shots, place, queue)
		}
		// The old beds run all the time: not made at all while they are silent
		if (SOUND_REBUILD.legacy) {
			this.startRain(ctx, oldBed, this.buffers.white)
			this.startWind(ctx, oldBed, this.buffers.brown)
			this.beds = new Beds(ctx, oldBed, this.buffers)
		}
	}

	/** Rain on the hull and the field around: band-limited noise, always running, faded in by `rain()`. */
	private startRain(ctx: AudioContext, out: AudioNode, white: AudioBuffer) {
		const src = ctx.createBufferSource()
		src.buffer = white
		src.loop = true
		const hp = ctx.createBiquadFilter()
		hp.type = 'highpass'
		hp.frequency.value = 900
		const lp = ctx.createBiquadFilter()
		lp.type = 'lowpass'
		lp.frequency.value = 5200
		this.rainGain = ctx.createGain()
		this.rainGain.gain.value = this.rainLevel
		src.connect(hp).connect(lp).connect(this.rainGain).connect(out)
		src.start()
	}

	/** Rain hiss on (0…1 level) or off for this map. */
	rain(level: number) {
		// The new sound (`RAIN_SOUND`): on or off, at its own level
		this.rainBed?.set(level > 0 && !this.muted)
		if (level === this.rainLevel) return
		this.rainLevel = level
		if (this.ctx && this.rainGain) this.rainGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.5)
	}

	/**
	 * The wind over the field: a soft band of noise that swells and drops, each ear on a beat of its own, always
	 * running, faded in by `wind()`.
	 */
	private startWind(ctx: AudioContext, out: AudioNode, brown: AudioBuffer) {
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
		this.windGain = ctx.createGain()
		this.windGain.gain.value = this.windLevel
		// The weight of the wind on the ear: a rumble under the band, which a recorded wind is half made of
		const low = ctx.createBiquadFilter()
		low.type = 'lowpass'
		low.frequency.value = AMBIENCE.wind.low[0]
		const lowGain = ctx.createGain()
		lowGain.gain.value = AMBIENCE.wind.low[1]
		src.connect(low).connect(lowGain).connect(swell)
		src.connect(band).connect(swell).connect(this.windGain).connect(out)
		src.start()
	}

	/** The wind on (0…1 level) or off. */
	/** Birds singing around the listener, × `share` (0: none), called with the frames (`BIRDSONG_SOUND`). */
	birds(share: number) {
		this.birdSong?.update(this.muted ? 0 : share, this.ear)
	}

	/** A winter map: the winter's bed (`WINTER_SOUND`), called with the frames. */
	winter(on: boolean) {
		this.winterBed?.set(on && !this.muted)
	}

	wind(level: number) {
		if (level === this.windLevel) return
		this.windLevel = level
		if (this.ctx && this.windGain) this.windGain.gain.setTargetAtTime(level, this.ctx.currentTime, 1.5)
	}

	/** The nearest vehicle on fire, at `at` (`strength` 0…1: a wreck only smoulders), or `null` for none. */
	fire(at: { x: number; z: number } | null, strength = 1) {
		if (this.fireSound) {
			// The new sound (`FIRE_SOUND`)
			if (!this.muted || !at) this.fireSound.set(at, strength)
			return
		}
		this.setBed(at, 'fire', AMBIENCE.fire.reach, AMBIENCE.fire.level * strength)
	}

	/** The nearest point of the river, or `null` when there is none near. */
	river(at: { x: number; z: number } | null) {
		this.setBed(at, 'river', AMBIENCE.river.reach, AMBIENCE.river.level)
	}

	private setBed(at: { x: number; z: number } | null, id: BedId, reach: number, level: number) {
		if (!this.ctx || !this.beds) return
		const [v, pan] = at ? this.place(at, reach) : [0, 0]
		this.beds.set(id, level * v, pan, this.ctx.currentTime)
	}

	/** The engines and the weather drop for a moment under a big sound of the player's own, and come back. */
	private duckBed(share = 1) {
		if (!this.ctx || !this.bed) return
		const t = this.ctx.currentTime
		const g = this.bed.gain
		g.cancelScheduledValues(t)
		g.setTargetAtTime(1 - (1 - duck.to) * share, t, 0.012)
		g.setTargetAtTime(1, t + duck.hold, duck.back)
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
	private voice(at: SoundAt, reach: number, travels = false, clean = false, kept?: KeptSound): Voice | null {
		const keep = kept !== undefined && SOUND_REBUILD.kept.includes(kept)
		if (!this.ctx || !this.legacy || !this.punch || !this.reverb || this.muted) return null
		if (!SOUND_REBUILD.legacy && !keep) return null
		const ctx = this.ctx
		const out = keep && this.kept ? this.kept : clean ? this.legacy : this.punch
		const reverb = keep && this.keptReverb ? this.keptReverb : this.reverb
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
	private noise(out: Out, kind: NoiseKind, l: NoiseLayer) {
		if (!this.ctx || !this.buffers || l.gain <= 0 || this.muted) return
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
	private partial(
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
		if (!this.ctx || gain <= 0 || this.muted) return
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
	private ring(out: Out, delay: number, base: number, gain: number, dur: number) {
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
	private echoes(at: SoundAt, from: Voice, size: number) {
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

	/** The listener: the followed tank's position and the camera heading (forward = (sin yaw, cos yaw)). */
	listen(x: number, z: number, yaw: number) {
		this.ear.x = x
		this.ear.z = z
		this.ear.yaw = yaw
	}

	/** Volume (1 at the listener, 0 at `reach` metres), stereo pan (−1 left … 1 right) and distance of `at`. */
	private place(at: SoundAt, reach: number, dim = true): [number, number, number] {
		if (!at) return [1, 0, 0]
		const dx = at.x - this.ear.x
		const dz = at.z - this.ear.z
		const d = Math.hypot(dx, dz)
		if (d < 1e-3) return [1, 0, 0]
		// Screen right is (−cos yaw, sin yaw)
		const side = (-dx * Math.cos(this.ear.yaw) + dz * Math.sin(this.ear.yaw)) / d
		const v = Math.max(0, 1 - d / reach)
		// The battle far off is dimmed further (`AUDIO_FX.far`)
		const k = Math.min(1, Math.max(0, (d - farDim.from) / (farDim.full - farDim.from)))
		const far = dim ? 1 - (1 - farDim.to) * k * k * (3 - 2 * k) : 1
		return [(v * v * 0.6 + v * 0.4) * far, side * panWidth * Math.min(1, d / panNear), d]
	}

	/**
	 * Cannon. Layers: the supersonic crack (sharp on long high-velocity guns, almost none on howitzers), a knock in
	 * the middle of the range (the part any speaker plays), the muzzle blast and a sub-bass thump with its octave
	 * (lower and longer with the calibre), the bark of a muzzle brake, the rumble rolling away and the report coming
	 * back off the country around. Inside the player's own tank: the breech, the barrel ringing, the spent case;
	 * and the engine drops under the shot for a moment.
	 */
	shot(gun: GunVoice, at: SoundAt) {
		const s = this.voice(at, 1000, true)
		if (!s) return
		const G = GUN_SOUND
		const k = Math.min(1.9, Math.max(0.3, gun.caliber / G.refCaliber))
		const auto = gun.caliber < G.autoCaliber
		const crack = Math.min(1, Math.max(0, (gun.velocity - G.crackFrom) / (G.crackFull - G.crackFrom)))
		const boom = gun.howitzer ? 1 : 0
		// A big gun tears the air whatever its muzzle velocity: its crack and bark never fall under `G.bigBite` × size
		const bite = Math.max(crack, Math.min(1, G.bigBite * k))
		const brake = gun.brake ? 1 : 0
		// No two shots alike: the pitch, the balance of the layers and the length of the tail are rolled every time
		const roll = (spread: number) => 1 + spread * (Math.random() * 2 - 1)
		const vary = roll(G.vary.pitch)
		const v = s.v * Math.min(1.3, 0.5 + 0.42 * k + 0.1 * brake)
		const near = 1 - s.far
		const long = auto ? 0.5 : 1 + 0.25 * boom
		this.noise(s, 'white', {
			gain: G.crack * (0.5 + 0.8 * bite) * v * (0.3 + 0.7 * near) * roll(G.vary.mix),
			dur: 0.06 + 0.04 * k,
			type: 'highpass',
			freq: (1800 + 1400 * crack - 500 * boom) * G.onset.top,
			to: 1200 * G.onset.top,
			q: 0.5,
			attack: G.onset.attack,
		})
		this.noise(s, 'brown', {
			gain: 3.2 * v * (0.35 + 0.65 * near),
			dur: (0.12 + 0.09 * k) * long,
			type: 'bandpass',
			freq: ((560 - 140 * boom) / Math.sqrt(k)) * vary * G.onset.top,
			to: 150,
			q: 0.6,
			attack: G.onset.attack,
			body: 0.35,
		})
		const top = ((2500 - 500 * boom + 700 * bite) / Math.pow(k, 0.5)) * vary
		// The bark of the blast, where the ear is keenest: it is what tells a gun from a thud
		this.noise(s, 'white', {
			gain: 0.4 * G.crack * (1 + G.howitzerCrackle * boom) * v * (0.3 + 0.7 * near) * roll(G.vary.mix),
			dur: (0.16 + 0.12 * k) * long,
			type: 'lowpass',
			freq: top * 1.2 * G.onset.top,
			to: 260,
			q: 0.7,
			attack: G.onset.attack,
			body: 0.3,
		})
		this.noise(s, 'brown', {
			gain: 1.15 * v,
			dur: (0.42 + 0.5 * k) * long,
			type: 'lowpass',
			freq: top,
			to: 95,
			q: 0.6,
			body: 0.22,
		})
		// The voice of the barrel at 150–350 Hz: a hard bark on a long fast gun, hardly there on a howitzer. With
		// the thump under it, it is what makes one gun unlike another
		const voice = G.voice.level * Math.max(0.1, 0.15 + 0.85 * bite + 0.25 * brake) * roll(G.vary.mix)
		this.noise(s, 'brown', {
			gain: voice * v,
			dur: (G.voice.dur + 0.05 * k) * long,
			type: 'bandpass',
			freq: ((G.voice.freq[0] + (G.voice.freq[1] - G.voice.freq[0]) * crack) / Math.sqrt(k)) * vary,
			to: 140,
			q: 0.7,
			attack: G.onset.attack,
			body: 0.5,
		})
		if (brake)
			this.noise(s, 'white', {
				at: 0.004,
				gain: 0.34 * v,
				dur: 0.09 + 0.06 * k,
				type: 'bandpass',
				freq: 950 / Math.sqrt(k),
				to: 420,
				q: 0.9,
				attack: 0.001,
				body: 0.3,
			})
		// Never under what an ordinary speaker plays: a big gun is lower, but its weight is in the layer below
		const thump = Math.max(G.thumpFloor, (95 - 12 * boom) / Math.sqrt(k)) * vary
		// The thump holds its weight for a moment (`GUN_SOUND.hold`): a dense block of sound, not a click with a tail
		const hold = auto ? 0 : G.hold * (0.7 + 0.3 * k) * roll(G.vary.mix)
		const low = 0.5 * (1.3 - 0.6 * bite) * roll(G.vary.mix)
		// The weight of the report is the air itself moving: a low band of noise that holds for a moment. A tone
		// held there instead rings like a struck drum, so the sine under it is only a short punch that drops away
		this.noise(s, 'brown', {
			gain: G.weight * low * v,
			dur: (0.3 + 0.22 * k) * long + hold,
			type: 'lowpass',
			freq: thump * 2.6,
			to: thump * 0.9,
			q: 0.9,
			attack: 0.002,
			body: Math.min(0.7, (hold + 0.05) / ((0.3 + 0.22 * k) * long + hold)),
		})
		this.partial(s, 0, thump * 1.3, 0.25 * low * v, 0.09 + 0.05 * k, 0.4, 'sine', G.onset.attack)
		if (k > 1.2)
			this.noise(s, 'brown', {
				at: 0.01,
				gain: 0.5 * G.weight * v,
				dur: 0.35 + 0.2 * k,
				type: 'bandpass',
				freq: thump * 2.2,
				to: thump * 1.3,
				q: 0.8,
				body: 0.4,
			})
		if (auto) return
		this.noise(s, 'brown', {
			at: 0.1,
			gain: 0.42 * v * roll(G.vary.mix),
			dur: (1.3 + 0.9 * k) * roll(G.vary.tail),
			type: 'lowpass',
			freq: 420,
			to: 80,
			q: 0.5,
			attack: 0.12,
		})
		this.echoes(at, s, k)
		if (at) return
		this.duckBed()
		const steel = 1 / Math.sqrt(k)
		this.noise(s, 'white', { at: 0.05, gain: 0.12, dur: 0.05, type: 'bandpass', freq: 2600, q: 2 })
		this.noise(s, 'brown', { at: 0.09, gain: 0.3, dur: 0.12, type: 'lowpass', freq: 500 * steel, to: 160, q: 0.8 })
		// The spent case drops out of the breech and rolls on the floor
		const drop = 0.5 + 0.12 * k
		for (const [dt, g] of [
			[0, 1],
			[0.13, 0.55],
			[0.22, 0.3],
		] as const) {
			this.ring(s, drop + dt, 1250 * steel * (0.96 + Math.random() * 0.08), 0.045 * g, 0.22)
			this.noise(s, 'white', {
				at: drop + dt,
				gain: 0.05 * g,
				dur: 0.03,
				type: 'bandpass',
				freq: 3400,
				q: 2,
				attack: 0.001,
			})
		}
	}

	/** Rocket leaving the rails: a sharp ignition and a roaring hiss that tears away. */
	rocket(at: SoundAt) {
		const s = this.voice(at, 900, true)
		if (!s) return
		const R = GUN_SOUND.rocket
		const v = s.v
		const now = this.ctx?.currentTime ?? 0
		// The rockets of a salvo leave a tenth of a second apart: only the first one cracks, or the salvo would
		// rattle like a machine gun; the rest pile their howls on one another
		const first = now - this.lastRocket > R.salvoGap
		this.lastRocket = now
		const pitch = 0.8 + Math.random() * 0.4
		const long = R.howl * (0.8 + Math.random() * 0.4)
		if (first) {
			this.noise(s, 'white', {
				gain: 0.4 * v * (1 - s.far),
				dur: 0.12,
				type: 'highpass',
				freq: 1500,
				q: 0.5,
				attack: 0.004,
			})
			this.partial(s, 0, 92, 0.5 * v, 0.4, 0.6, 'sine', 0.004, 0.1)
		}
		// The howl: a tearing band that swells, climbs as the rocket gets away and falls off behind it
		this.noise(s, 'white', {
			gain: 0.55 * v,
			dur: long,
			type: 'bandpass',
			freq: R.pitch[0] * pitch,
			to: R.pitch[1] * pitch,
			q: 2.2,
			attack: R.swell,
			body: 0.45,
		})
		this.partial(s, 0, R.pitch[0] * 0.5 * pitch, 0.07 * v, long * 0.8, R.pitch[1] / R.pitch[0], 'sawtooth', R.swell)
		// The roar of the motor under it, and the hiss of the flame near by
		this.noise(s, 'brown', {
			gain: 0.9 * v,
			dur: long * 1.1,
			type: 'lowpass',
			freq: 700,
			to: 140,
			q: 0.6,
			attack: R.swell * 0.7,
			body: 0.4,
		})
		this.noise(s, 'white', {
			gain: 0.2 * v * (1 - s.far),
			dur: long * 0.6,
			type: 'highpass',
			freq: 3200,
			q: 0.5,
			attack: R.swell,
			body: 0.4,
		})
		if (first) this.echoes(at, s, 1.2)
		if (!at) this.duckBed(0.6)
	}

	/** A shell of a gun of `kind` and `caliber` mm lands or strikes at `at` (`HIT_SOUND`). */
	shellHit(kind: HitKind, caliber: number, at: SoundAt) {
		if (!this.muted) this.hits?.play(kind, caliber, at)
	}

	/**
	 * A vehicle of `size` (about 0.6…1.6) goes up at `at` (`TANK_BLAST_SOUND`): a burst, and its ammunition going up
	 * after it when `rack`.
	 */
	tankBlast(at: SoundAt, size: number, rack: boolean) {
		if (this.muted || !this.hits) return
		const B = TANK_BLAST_SOUND
		this.hits.play('soft', B.caliber * size, at)
		const hits = this.hits
		if (rack) setTimeout(() => hits.play('hard', B.rack * size, at), B.rackAfter * 1000)
	}

	/** A shell of `caliber` mm strikes a building or a bridge at `at`, whatever the shell (`WALL_HIT_SOUND`). */
	buildingHit(caliber: number, at: SoundAt) {
		if (!this.muted) this.worldHits?.building(at, caliber)
	}

	/** A shell of `caliber` mm comes down in water at `at` (`WATER_HIT_SOUND`). */
	waterHit(caliber: number, at: SoundAt) {
		if (!this.muted) this.worldHits?.splash(at, caliber)
	}

	/** A tree or a pole of scale `scale` comes down at `at` (`FALL_SOUND`). */
	treeFall(at: SoundAt, scale: number) {
		if (!this.muted) this.worldHits?.felled(at, scale)
	}

	/** A shell of `kind` gets to `at` in `until` s, near the listener: its whistle, ending then (`INCOMING_SOUND`). */
	incoming(kind: IncomingKind, at: SoundAt, until: number) {
		if (!this.muted) this.incomingSound?.play(kind, at, until)
	}

	/** A shell of `caliber` mm strikes armour at `at`. */
	hit(at: SoundAt, penetrated: boolean, ricochet: boolean, caliber: number, he = false, hard = false) {
		if (!this.muted) {
			// The new sounds (`ARMOR_HIT_SOUND`): a howitzer's, a rocket's or the Sturmtiger's (`hard`) only bursts
			// (`shellHit`), even when it glanced off; a tank's shell that went in, its blow, AP or HE; one that glanced off
			// or that the armour held, a ricochet's clang
			if (hard) {
				// Only its burst (`shellHit`), glanced off or not
			} else if (penetrated && !ricochet) this.worldHits?.armour(at, caliber, he)
			else this.ricochets?.play(at, caliber)
		}
		const s = this.voice(at, 600)
		if (!s) return
		const v = s.v
		// Steel never rings twice alike: where it is struck sets the pitch, and how the shell leaves it the rest
		const pitch = 0.82 + Math.random() * 0.36
		const scrape = () =>
			this.noise(s, 'white', {
				gain: (0.25 + 0.2 * Math.random()) * v,
				dur: 0.1 + 0.1 * Math.random(),
				type: 'bandpass',
				freq: 2400 + 3200 * Math.random(),
				to: 1500,
				q: 0.8,
				attack: 0.001,
				body: 0.4,
			})
		if (ricochet) {
			// A glancing ping, the scrape of it along the plate and the shell whirring off, up or down
			this.noise(s, 'white', {
				gain: 0.3 * v,
				dur: 0.04,
				type: 'bandpass',
				freq: 2600 * pitch,
				q: 1,
				attack: 0.001,
			})
			// The blow of a shell's weight on the plate, a dull clang, then the scrape and the whir
			this.noise(s, 'brown', {
				gain: 0.8 * v,
				dur: 0.16,
				type: 'lowpass',
				freq: 1100,
				to: 220,
				q: 0.8,
				body: 0.3,
			})
			this.partial(s, 0, 150 * pitch, 0.3 * v, 0.1, 0.5)
			this.ring(s, 0, 430 * pitch, 0.16 * v, 0.4)
			scrape()
			const whir = 2600 * pitch
			this.noise(s, 'white', {
				at: 0.02,
				gain: 0.2 * v,
				dur: 0.3 + 0.35 * Math.random(),
				type: 'bandpass',
				freq: whir,
				to: Math.random() < 0.3 ? whir * 1.5 : 900,
				q: 2.5,
				attack: 0.03,
			})
			// Now and then it skips off a second plate
			if (Math.random() < 0.3) this.ring(s, 0.07 + 0.06 * Math.random(), 1150 * pitch, 0.08 * v, 0.25)
			return
		}
		if (penetrated) {
			// Dull, heavy crunch of a shell going through
			this.noise(s, 'brown', {
				gain: 1.0 * v,
				dur: 0.5,
				type: 'lowpass',
				freq: 1400,
				to: 140,
				q: 0.8,
				body: 0.25,
			})
			this.partial(s, 0, 80, 0.7 * v, 0.3, 0.45)
			this.noise(s, 'white', {
				gain: 0.45 * v,
				dur: 0.22,
				type: 'bandpass',
				freq: 1300,
				to: 500,
				q: 0.8,
				body: 0.3,
			})
			this.ring(s, 0.01, 130 * pitch, 0.22 * v, 0.5)
			if (Math.random() < 0.5) this.ring(s, 0.05, 900 * pitch, 0.06 * v, 0.2)
			if (!at) this.duckBed(0.7)
			return
		}
		// Bounced off the armour: a hard clang that rings on, on a thick plate low and long, on a thin one high
		this.noise(s, 'white', {
			gain: 0.9 * v,
			dur: 0.09,
			type: 'bandpass',
			freq: 2800 * pitch,
			q: 0.8,
			attack: 0.001,
		})
		this.noise(s, 'brown', { gain: 0.9 * v, dur: 0.18, type: 'lowpass', freq: 900, to: 200, q: 0.7 })
		this.ring(s, 0, 240 * pitch, 0.1 * v, 0.6 / pitch)
		this.partial(s, 0, 140 * pitch, 0.35 * v, 0.1, 0.5)
		scrape()
	}

	/** A shell striking the ground: a thud, and for big HE a blast with dirt raining down. */
	impact(at: SoundAt, big: boolean, water = false, caliber: number = GUN_SOUND.refCaliber) {
		const now = this.ctx?.currentTime ?? 0
		while (this.burstTimes.length && now - this.burstTimes[0] > bursts.window) this.burstTimes.shift()
		const crowd = this.burstTimes.length
		if (crowd >= bursts.max) return
		const s = this.voice(at, big ? 900 : 500, big)
		if (!s) return
		this.burstTimes.push(now)
		const v = s.v
		// A bigger shell bursts lower and longer; and no two bursts are alike
		const k = Math.min(1.9, Math.max(0.5, caliber / GUN_SOUND.refCaliber))
		const p = (0.92 + Math.random() * 0.16) / Math.sqrt(k)
		const long = 0.7 + 0.3 * k
		if (water) {
			// Into water: a flat slap, the column going up with a hiss and the water coming down again
			const k = big ? 1 : 0.5
			this.noise(s, 'brown', {
				gain: 0.9 * k * v,
				dur: 0.5,
				type: 'lowpass',
				freq: 700,
				to: 90,
				q: 0.7,
				body: 0.15,
			})
			this.partial(s, 0, 84, 0.5 * k * v, 0.35, 0.6)
			this.noise(s, 'white', {
				gain: 0.3 * k * v,
				dur: 0.5 + 0.4 * k,
				type: 'bandpass',
				freq: 1400,
				to: 3600,
				q: 0.6,
				attack: 0.04,
				body: 0.5,
			})
			this.noise(s, 'white', {
				at: 0.5 + 0.3 * k,
				gain: 0.16 * k * v,
				dur: 0.7,
				type: 'bandpass',
				freq: 2600,
				to: 1400,
				q: 0.5,
				attack: 0.15,
			})
			return
		}
		if (!big) {
			this.noise(s, 'brown', {
				gain: 0.5 * v,
				dur: 0.3 * long,
				type: 'lowpass',
				freq: 800 * p,
				to: 150,
				q: 0.7,
				body: 0.2,
			})
			this.noise(s, 'white', { gain: 0.15 * v, dur: 0.06, type: 'bandpass', freq: 1800, q: 1, attack: 0.001 })
			return
		}
		const near = 1 - s.far
		this.noise(s, 'white', {
			gain: 0.45 * v * near,
			dur: 0.08,
			type: 'highpass',
			freq: 1200,
			q: 0.5,
			attack: 0.001,
		})
		this.noise(s, 'white', {
			gain: 1.3 * v * (0.35 + 0.65 * near),
			dur: 0.26 * long,
			type: 'bandpass',
			freq: 480 * p,
			to: 150,
			q: 0.9,
			attack: 0.001,
			body: 0.35,
		})
		this.noise(s, 'white', { gain: 0.5 * v * near, dur: 0.4, type: 'lowpass', freq: 2400, to: 220, body: 0.3 })
		this.noise(s, 'brown', {
			gain: 1.15 * v,
			dur: 1.1 * long,
			type: 'lowpass',
			freq: 1600 * p,
			to: 90,
			q: 0.6,
			body: 0.2,
		})
		this.noise(s, 'brown', {
			gain: GUN_SOUND.weight * 0.8 * v,
			dur: 0.7 * long,
			type: 'lowpass',
			freq: 240 * p,
			to: 80,
			q: 0.9,
			body: 0.25,
		})
		this.partial(s, 0, 130 * p, 0.4 * v, 0.14, 0.4)
		// Dirt and stones coming down
		this.noise(s, 'white', {
			at: 0.1,
			gain: 0.1 * v,
			dur: 0.7,
			type: 'highpass',
			freq: 1500,
			to: 3000,
			q: 0.5,
			attack: 0.15,
		})
		this.noise(s, 'brown', {
			at: 0.15,
			gain: 0.3 * v,
			dur: 1.6 * long,
			type: 'lowpass',
			freq: 380,
			to: 80,
			q: 0.5,
			attack: 0.12,
		})
		if (crowd < bursts.echoes) this.echoes(at, s, 1.3 * Math.sqrt(k))
	}

	/**
	 * A tank brewing up: blast, the ammunition going a beat later, scattering debris, the roll of it over the field.
	 * `size`: 1 for a medium tank; a light vehicle goes up shorter and higher, a heavy one lower and louder.
	 */
	explosion(at: SoundAt, size = 1) {
		const s = this.voice(at, 1400, true)
		if (!s) return
		const v = s.v * Math.min(1.25, 0.6 + 0.4 * size)
		const near = 1 - s.far
		this.noise(s, 'white', { gain: 0.5 * v * near, dur: 0.12, type: 'highpass', freq: 1000, q: 0.5, attack: 0.001 })
		this.noise(s, 'white', {
			gain: 1.4 * v * (0.35 + 0.65 * near),
			dur: 0.36,
			type: 'bandpass',
			freq: 430,
			to: 130,
			q: 0.9,
			attack: 0.001,
			body: 0.4,
		})
		this.noise(s, 'brown', {
			gain: 1.3 * v,
			dur: 2.4,
			type: 'lowpass',
			freq: 1800,
			to: 70,
			q: 0.6,
			attack: 0.003,
			body: 0.18,
		})
		this.noise(s, 'white', { gain: 0.6 * v * near, dur: 0.7, type: 'lowpass', freq: 2600, to: 180, body: 0.3 })
		// The weight sits at 60–120 Hz and holds for a quarter of a second, as a recorded blast does
		const pitch = (0.92 + Math.random() * 0.16) / Math.sqrt(size)
		this.noise(s, 'brown', {
			gain: GUN_SOUND.weight * 0.9 * v,
			dur: 1.1,
			type: 'lowpass',
			freq: 250 * pitch,
			to: 80,
			q: 0.9,
			body: 0.25,
		})
		this.partial(s, 0, 140 * pitch, 0.45 * v, 0.16, 0.4)
		this.noise(s, 'brown', {
			at: 0.2,
			gain: 0.85 * v,
			dur: 1.7,
			type: 'lowpass',
			freq: 900,
			to: 60,
			q: 0.6,
			attack: 0.01,
			body: 0.2,
		})
		this.noise(s, 'brown', {
			at: 0.2,
			gain: GUN_SOUND.weight * 0.6 * v,
			dur: 0.9,
			type: 'lowpass',
			freq: 200 * pitch,
			to: 70,
			q: 0.9,
			body: 0.25,
		})
		this.ring(s, 0.35, 160, 0.12 * v, 0.9)
		for (let i = 0; i < 6; i++) {
			const d = 0.3 + Math.random() * 1.2
			const f = 1500 + Math.random() * 2000
			this.noise(s, 'white', {
				at: d,
				gain: 0.12 * v * Math.random(),
				dur: 0.04,
				type: 'bandpass',
				freq: f,
				q: 2,
			})
		}
		this.noise(s, 'brown', {
			at: 0.3,
			gain: 0.4 * v,
			dur: 3.2,
			type: 'lowpass',
			freq: 320,
			to: 60,
			q: 0.5,
			attack: 0.25,
		})
		this.echoes(at, s, 1.7)
		if (s.far < 0.05) this.duckBed()
	}

	/** A flock of birds leaving its cover: a flurry of wing beats. */
	wings(at: SoundAt) {
		const s = this.voice(at, 200, false, true, 'wings')
		if (!s) return
		const n = 9 + Math.floor(Math.random() * 6)
		for (let i = 0; i < n; i++) {
			this.noise(s, 'white', {
				at: i * 0.075 + Math.random() * 0.05,
				gain: 0.12 * s.v * (1 - i / (n * 1.3)),
				dur: 0.06,
				type: 'bandpass',
				freq: 1500 - i * 40,
				to: 700,
				q: 1.2,
				attack: 0.008,
			})
		}
	}

	/**
	 * A gun far beyond the map, at `at`: the report without its crack, low and long, late by the way it has come
	 * (`lag` s). `level` 0…1.
	 */
	farGun(at: { x: number; z: number }, level: number, lag: number) {
		const s = this.voice(at, Math.hypot(at.x - this.ear.x, at.z - this.ear.z) * 1.4, false, true, 'farGun')
		if (!s) return
		s.lag = lag
		const size = 0.8 + Math.random() * 0.6
		const F = AMBIENCE.guns.roll
		// The report rolls: it comes again off the country between, each time later, lower and weaker
		let when = 0
		let g = level
		const bumps = 1 + Math.floor(Math.random() * (F.bumps + 1))
		for (let i = 0; i < bumps; i++) {
			this.noise(s, 'brown', {
				at: when,
				gain: g,
				dur: 1.3 * size + 0.6,
				type: 'lowpass',
				freq: F.top / size / (1 + 0.3 * i),
				to: 45,
				q: 0.5,
				attack: 0.03 + 0.03 * i,
				body: 0.25,
			})
			this.partial(
				s,
				when,
				F.thump / size / (1 + 0.12 * i),
				g * 0.8,
				0.8 * size,
				0.6,
				'sine',
				0.02 + 0.02 * i,
				0.15,
			)
			when += F.gap[0] + Math.random() * (F.gap[1] - F.gap[0])
			g *= F.fall
		}
	}

	/** A machine gun far beyond the map, at `at`: a burst of `rounds` dull taps, `rate` a second. `level` 0…1. */
	farBurst(at: { x: number; z: number }, level: number, gun: FarGun) {
		const s = this.voice(at, Math.hypot(at.x - this.ear.x, at.z - this.ear.z) * 1.6, false, true, 'farBurst')
		if (!s) return
		const pick = ([lo, hi]: readonly [number, number]) => lo + Math.random() * (hi - lo)
		const tone = pick(gun.tone)
		const rate = pick(gun.rate)
		const rounds = Math.round(pick(gun.rounds))
		// The gunner may let go for a moment in the middle of it
		const breakAt = Math.random() < AMBIENCE.bursts.pause ? 2 + Math.floor(Math.random() * (rounds - 2)) : -1
		let when = 0
		for (let i = 0; i < rounds; i++) {
			if (i === breakAt) when += 0.12 + Math.random() * 0.25
			const g = level * (0.7 + Math.random() * 0.6)
			this.noise(s, 'white', {
				at: when,
				gain: g,
				dur: Math.min(0.09, 1.6 / rate),
				type: 'bandpass',
				freq: tone,
				to: tone * 0.8,
				q: 1.3,
				attack: 0.002,
			})
			// The weight of a heavy gun's round under its tap
			if (tone < 800) this.partial(s, when, tone * 0.4, g * 0.35, 0.05, 0.7)
			when += (1 + (Math.random() - 0.5) * 0.2) / rate
		}
		// …and the burst rolls away over the country
		this.noise(s, 'brown', {
			at: when * 0.5,
			gain: level * 0.3,
			dur: 0.5 + Math.random() * 0.5,
			type: 'lowpass',
			freq: tone * 1.2,
			to: 140,
			q: 0.5,
			attack: 0.1,
		})
	}

	/**
	 * The aircraft of a flight overhead, per frame while it is on; `null` when it is gone. A few engines droning
	 * a little out of tune (the slow beat between them), higher as they come and lower as they leave.
	 */
	drone(state: DroneState | null) {
		const F = AMBIENCE.flight
		if (!state) {
			const f = this.flight
			if (!f || !this.ctx) return
			this.flight = null
			const t = this.ctx.currentTime
			f.gain.gain.setTargetAtTime(0, t, 0.4)
			for (const o of [...f.oscs, f.air]) o.stop(t + 2.5)
			setTimeout(() => f.pan.disconnect(), 3000)
			return
		}
		if (!this.ctx || !this.legacy || !this.reverb || !this.buffers || this.muted) return
		const ctx = this.ctx
		// Kept (`SOUND_REBUILD.kept`): through the kept sounds' own way out and reverb
		const kept = SOUND_REBUILD.kept.includes('drone') && this.kept && this.keptReverb
		const out = kept ? this.kept : this.legacy
		const reverb = kept ? this.keptReverb : this.reverb
		if (!out || !reverb) return
		const f = this.flight ?? this.startFlight(ctx, out, reverb, this.buffers.brown)
		const [, side] = this.place(state, F.reach)
		const d = Math.hypot(state.x - this.ear.x, state.z - this.ear.z, state.height)
		const v = Math.max(0, 1 - d / F.reach)
		const t = ctx.currentTime
		const pitch = 1 + Math.max(-0.3, Math.min(0.3, state.closing / AMBIENCE.guns.sound))
		f.gain.gain.setTargetAtTime(F.level * v * v, t, 0.3)
		f.pan.pan.setTargetAtTime(side, t, 0.3)
		f.oscs.forEach((o, i) => o.frequency.setTargetAtTime(f.note * DRONE[i] * pitch, t, 0.3))
	}

	/** The engines of a flight: saws a little out of tune through a dark filter, with the rush of the air under them. */
	private startFlight(ctx: AudioContext, mix: AudioNode, reverb: AudioNode, brown: AudioBuffer): Flight {
		const F = AMBIENCE.flight
		const pan = ctx.createStereoPanner()
		pan.connect(mix)
		const send = ctx.createGain()
		send.gain.value = 0.5
		pan.connect(send).connect(reverb)
		const gain = ctx.createGain()
		gain.gain.value = 0
		const tone = ctx.createBiquadFilter()
		tone.type = 'lowpass'
		tone.frequency.value = 520
		tone.connect(gain).connect(pan)
		const note = F.note[0] + Math.random() * (F.note[1] - F.note[0])
		const oscs = DRONE.map((r, i) => {
			const o = ctx.createOscillator()
			o.type = 'sawtooth'
			o.frequency.value = note * r
			const g = ctx.createGain()
			g.gain.value = i === 3 ? 0.35 : 1
			o.connect(g).connect(tone)
			o.start()
			return o
		})
		const air = ctx.createBufferSource()
		air.buffer = brown
		air.loop = true
		const hush = ctx.createGain()
		hush.gain.value = 2.2
		air.connect(hush).connect(tone)
		air.start()
		return (this.flight = { oscs, air, gain, pan, note })
	}

	/** The gun is loaded again: the breech block slams shut. */
	reloaded() {
		if (this.reloadTakes) {
			// The new sound (`RELOADED_SOUND`), in the player's own tank
			const R = RELOADED_SOUND
			if (!this.muted) this.reloadTakes.play(null, 1, R.level, 1 + R.vary * (Math.random() * 2 - 1))
			return
		}
		const out = this.legacy
		if (!out) return
		// Three ways it goes, as no loader does it twice alike: one slam; the round rammed home, then the slam; a
		// slam with the lock clicking after it
		const way = Math.floor(Math.random() * 3)
		const pitch = 0.9 + Math.random() * 0.2
		const slam = (at: number, g: number) => {
			this.noise(out, 'white', {
				at,
				gain: 0.2 * g,
				dur: 0.03,
				type: 'bandpass',
				freq: 3200 * pitch,
				q: 2,
				attack: 0.001,
			})
			this.noise(out, 'brown', {
				at: at + 0.02,
				gain: 0.6 * g,
				dur: 0.16,
				type: 'lowpass',
				freq: 700,
				to: 180,
				q: 0.8,
				attack: 0.001,
				body: 0.3,
			})
			// The weight of the block: a thud at 120–150 Hz under the click
			this.partial(out, at + 0.02, 112 * pitch, 0.3 * g, 0.2, 0.7, 'sine', 0.002, 0.03)
			this.ring(out, at + 0.02, 420 * pitch, 0.06 * g, 0.22)
		}
		if (way === 1) {
			this.noise(out, 'brown', {
				gain: 0.3,
				dur: 0.14,
				type: 'bandpass',
				freq: 320,
				to: 520,
				q: 1.2,
				attack: 0.03,
			})
			slam(0.17, 1)
		} else {
			slam(0, 1)
		}
		if (way === 2)
			for (const at of [0.13, 0.19])
				this.noise(out, 'white', {
					at,
					gain: 0.1,
					dur: 0.02,
					type: 'bandpass',
					freq: 4600 * pitch,
					q: 3,
					attack: 0.001,
				})
	}
	/**
	 * A shell coming down at `at` in `time` s (`AMBIENCE.whistle`): the whistle falls in pitch and grows until it
	 * lands.
	 */
	whistle(at: { x: number; z: number }, time: number) {
		const W = AMBIENCE.whistle
		const s = this.voice(at, W.near * 1.6)
		if (!s || time < 0.25) return
		const from = W.pitch[1] + ((W.pitch[0] - W.pitch[1]) * Math.min(time, W.time)) / W.time
		const vary = 0.9 + Math.random() * 0.2
		const g = W.level * s.v
		this.noise(s, 'white', {
			gain: g * 6,
			dur: time,
			type: 'bandpass',
			freq: from * vary,
			to: W.pitch[1] * vary,
			q: 14,
			attack: time * 0.85,
		})
		this.partial(s, 0, from * vary, g * 0.35, time, W.pitch[1] / from, 'sine', time * 0.85)
	}

	/**
	 * The radio opens for a word from the side: the measured chatter (`RADIO_SOUND`); with the old sounds on, the
	 * key's click, a breath of static, the click of it closing.
	 */
	radio() {
		if (this.radioTakes) {
			// The new sound (`RADIO_SOUND`): in the player's own tank, once for a burst of signals
			if (!this.ctx || this.muted || this.ctx.currentTime - this.lastRadio < RADIO_SOUND.gap) return
			this.lastRadio = this.ctx.currentTime
			this.radioTakes.play(null, 1, 1, 1)
			return
		}
		const out = this.legacy
		if (!out) return
		const len = 0.16 + Math.random() * 0.14
		const band = 1500 + Math.random() * 900
		this.noise(out, 'white', { gain: 0.4, dur: 0.02, type: 'bandpass', freq: 2100, q: 3, attack: 0.001 })
		this.noise(out, 'white', {
			at: 0.02,
			gain: 0.16,
			dur: len,
			type: 'bandpass',
			freq: band,
			q: 1.4,
			attack: 0.01,
			body: 0.8,
		})
		this.partial(out, 0.02, 1180 + Math.random() * 240, 0.035, len, 1, 'square', 0.01)
		this.noise(out, 'white', {
			at: len + 0.03,
			gain: 0.3,
			dur: 0.02,
			type: 'bandpass',
			freq: 1700,
			q: 3,
			attack: 0.001,
		})
	}

	/**
	 * A kit used: the repair kit is a few blows of a hammer on steel and a ratchet, the first-aid kit its tin and the
	 * tearing of a dressing, the extinguisher a long hiss.
	 */
	kit(kind: 'repair' | 'medkit' | 'extinguisher') {
		const out = this.legacy
		if (!out) return
		if (kind === 'extinguisher') {
			this.noise(out, 'white', {
				gain: 0.16,
				dur: 1.3,
				type: 'highpass',
				freq: 1800,
				to: 1200,
				q: 0.6,
				attack: 0.03,
				body: 0.6,
			})
			this.noise(out, 'brown', {
				gain: 0.2,
				dur: 1.1,
				type: 'bandpass',
				freq: 600,
				q: 0.8,
				attack: 0.05,
				body: 0.6,
			})
			return
		}
		if (kind === 'medkit') {
			this.ring(out, 0, 1900, 0.1, 0.12)
			this.noise(out, 'white', { gain: 0.25, dur: 0.03, type: 'bandpass', freq: 3000, q: 2, attack: 0.001 })
			this.noise(out, 'white', {
				at: 0.22,
				gain: 0.2,
				dur: 0.32,
				type: 'bandpass',
				freq: 2600,
				to: 4200,
				q: 1.2,
				attack: 0.02,
				body: 0.7,
			})
			return
		}
		let at = 0
		const blows = 3 + Math.floor(Math.random() * 2)
		for (let i = 0; i < blows; i++) {
			const pitch = 0.92 + Math.random() * 0.16
			this.ring(out, at, 640 * pitch, 0.07, 0.3)
			this.noise(out, 'white', {
				at,
				gain: 0.16,
				dur: 0.03,
				type: 'bandpass',
				freq: 2800 * pitch,
				q: 2,
				attack: 0.001,
			})
			this.partial(out, at, 150 * pitch, 0.12, 0.09, 0.7)
			at += 0.17 + Math.random() * 0.1
		}
		const clicks = 5 + Math.floor(Math.random() * 4)
		for (let i = 0; i < clicks; i++)
			this.noise(out, 'white', {
				at: at + 0.08 + i * 0.055,
				gain: 0.07,
				dur: 0.015,
				type: 'bandpass',
				freq: 3800,
				q: 4,
				attack: 0.001,
			})
	}

	/** The reticle has converged: a soft, high double tick. */
	aimed() {
		const out = this.legacy
		if (!out) return
		this.partial(out, 0, 1480, 0.035, 0.05)
		this.partial(out, 0.06, 1980, 0.03, 0.07)
	}
	/** A dry mechanical tick: ammo switch, gun not ready. */
	click() {
		const out = this.legacy
		if (!out) return
		this.noise(out, 'white', { gain: 0.16, dur: 0.025, type: 'bandpass', freq: 2400, q: 3, attack: 0.001 })
		this.noise(out, 'brown', { gain: 0.2, dur: 0.04, type: 'lowpass', freq: 500, attack: 0.001 })
	}
	/** "Sixth sense": the enemy has just spotted the player. A low, soft bell. */
	spotted() {
		const out = this.legacy
		if (!out) return
		this.partial(out, 0, 392, 0.1, 0.9, 1, 'sine', 0.01)
		this.partial(out, 0, 392 * 2.01, 0.035, 0.5, 1, 'sine', 0.01)
		this.partial(out, 0.12, 587, 0.07, 0.8, 1, 'sine', 0.01)
	}
	/** The player's tank is on fire: two pulses of a muffled buzzer. */
	alarm() {
		if (!this.ctx || !this.legacy || this.muted) return
		const lp = this.ctx.createBiquadFilter()
		lp.type = 'lowpass'
		lp.frequency.value = 900
		lp.connect(this.legacy)
		const buzzer = chainVoice({ node: lp, v: 1, far: 0, lag: 0, chain: [lp], layers: 0 })
		for (const d of [0, 0.2]) {
			this.partial(buzzer, d, 220, 0.12, 0.15, 1, 'square', 0.01)
			this.partial(buzzer, d, 277, 0.08, 0.15, 1, 'square', 0.01)
		}
	}

	/** A gun in the battle: its shot is made ahead of its first (`GunShots.prepare`). */
	prepareGun(id: GunSoundId) {
		this.guns?.prepare(id)
	}

	/** A gun (`GunDef.sound`) of `caliber` mm goes off at `at`; `salvo`: one rocket of a salvo. */
	gun(id: GunSoundId, caliber: number, at: SoundAt, salvo = false) {
		if (!this.muted) this.guns?.fire(id, caliber, at, salvo)
	}

	/** Per frame: the listener's own engine and running gear, in its vehicle's voice. */
	engine(vehicle: { engine: EngineId; role: Role }, state: EngineState) {
		if (!this.muted) this.engines?.own(vehicle, state)
	}

	/** Per frame: the other vehicles whose engines may be heard around the listener. */
	traffic(sources: readonly EngineSource[]) {
		if (!this.muted) this.engines?.traffic(sources, this.ear)
	}

	/**
	 * Per frame: the music of where the player is (`garage`, or `countLeft` seconds of the count before a battle, else
	 * `null`). Under the count's piece the battle is silent until `MUSIC.worldFrom` seconds are left, then rises to full
	 * by the start.
	 */
	music(garage: boolean, countLeft: number | null) {
		const level = countLeft === null ? 1 : Math.min(1, Math.max(0, 1 - countLeft / MUSIC.worldFrom))
		if (level !== this.worldLevel) {
			this.worldLevel = level
			if (this.ctx && this.mix) this.mix.gain.setTargetAtTime(MIX * level, this.ctx.currentTime, 0.05)
		}
		if (!this.tunes) return
		const heard = !this.muted
		this.tunes.garageMusic(garage && heard)
		if (garage || !heard) this.tunes.stopCount()
		this.tunes.countdown(heard ? countLeft : null)
	}

	/** Pause: everything falls silent (engine included) and resumes where it stopped. */
	setPaused(on: boolean) {
		if (this.paused === on) return
		this.paused = on
		this.wake()
	}
	/** The context runs only while it is heard (see `live`). */
	private wake() {
		if (!this.ctx) return
		const r = this.live ? this.ctx.resume() : this.ctx.suspend()
		r.catch(() => undefined)
	}
	toggleMute(): boolean {
		this.muted = !this.muted
		saveSettings({ sound: !this.muted })
		if (this.master) this.master.gain.value = this.muted ? 0 : 1
		this.wake()
		return this.muted
	}
}
