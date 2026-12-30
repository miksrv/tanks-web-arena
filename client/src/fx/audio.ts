import {
	AMBIENCE,
	AUDIO_FX,
	GUN_SOUND,
	moveSoundOf,
	type MoveVoice,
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
	type Role,
	WINTER_SOUND,
} from '@game/config'
import { makeNoise } from './audioBuffers'
import { Beds, type BedId } from './beds'
import { EngineMix, type EngineSource, type Voices } from './engineMix'
import { EngineSound } from './engineSound'
import { GunShots } from './gunShots'
import { MoveSound } from './moveSound'
import { adoptTake } from './recipeSound'
import { HitSounds } from './hitSounds'
import { IncomingSound, type IncomingKind } from './incomingSound'
import { Ricochets } from './ricochets'
import { TakePlayer } from './takePlayer'
import { WorldHits } from './worldHits'
import { FireSound } from './fireSound'
import { WeatherBed } from './weatherBed'
import { BirdSong } from './birdSong'
import { bankTakes, MakeQueue, soundBank } from './shotSound'
import { loudness, saveSettings, settings, type Volume } from '../settings'
import { makeVolumes } from './volumes'
import { Music } from './music'
import type { EngineState, NoiseKind } from './engineSound'
import { LegacySound, startRain, startWind } from './legacySound'
import { explosion, rocket, shot } from './legacyGuns'
import { armourHit, impact } from './legacyHits'
import { drone, farBurst, farGun, wings } from './keptSounds'
import * as cues from './legacyCues'
// [air] import { PlaneEngines, type PlaneVoice } from './planeEngines'
import type { At } from './place'

/** Where a sound comes from on the map; `null` is the listener's own tank (centred, full volume). */
export type SoundAt = At

const { panWidth, panNear, duck, far: farDim } = AUDIO_FX
/** The level of every sound of the world in the mix. */
const MIX = 0.8

/** What a gun sounds like: its size, how fast the shell leaves it, and what is on the muzzle. */
export interface GunVoice {
	caliber: number // mm
	velocity: number // m/s
	brake: boolean // a muzzle brake throws the blast sideways: louder and harsher
	howitzer: boolean // a short barrel and a small charge: a boom with little crack
}

/** An aircraft of a flight overhead, as the listener hears it: where it is and how fast it comes nearer, m/s. */
export interface DroneState {
	x: number
	z: number
	height: number
	closing: number
}

// The sound of the battle and the garage: the mix, the music, and the sounds made from recordings (`gunShots.ts`,
// `hitSounds.ts`, `worldHits.ts`, `moveSound.ts`, …) beside the old procedural ones still kept (`legacySound.ts`).

/** ms after the page has loaded that the sound bank is fetched (`soundBank`). */
const BANK_AFTER = 1500

/** The movement of a kind of vehicle; null until the sound bank has come. */
function moveVoice(vehicle: { engine: EngineId; role: Role }): MoveVoice | null {
	const sets = soundBank()?.moves
	return sets ? moveSoundOf(sets, vehicle.role, vehicle.engine) : null
}

/** No vehicles to be heard. */
const NONE: readonly EngineSource[] = []

export class Audio {
	private ctx: AudioContext | null = null
	private buffers: Record<NoiseKind, AudioBuffer> | null = null
	private master: GainNode | null = null
	/** The player's volumes (`settings`), each over its own half of the sound, before the master. */
	private volumes: Record<Volume, GainNode> | null = null
	private mix: GainNode | null = null
	/** The old sounds (`legacySound.ts`): silent while the sounds are made anew (`SOUND_REBUILD`) but for those kept. */
	private old: LegacySound | null = null
	/** The engines, the rain and the wind: pushed down for a moment by the player's own gun (`duckBed`). */
	private bed: GainNode | null = null
	private engines: EngineMix | null = null
	/** What makes sounds ahead, off the main thread (null with the old sounds on). */
	private makes: MakeQueue | null = null
	/** The kinds of vehicle whose loops have been asked for (`prepareEngine`). */
	private readonly prepared = new Set<string>()
	/** The looping rain hiss and wind, and the levels they should be at (kept even before the context exists). */
	private rainGain: GainNode | null = null
	private rainLevel = 0
	private windGain: GainNode | null = null
	private beds: Beds | null = null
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
	// [air] /** The battle's aircraft engines. */
	// [air] private planeEngines: PlaneEngines | null = null
	private windLevel = 0
	/** The music: beside the world's sounds, straight to its volume (no compressor, no clipper). */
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
		// The sound bank (the battle's one-shots, `soundBank`) comes after the page has, out of its way, but before a
		// first battle; the sound starting asks for it too
		if (!SOUND_REBUILD.legacy) {
			const fetch = () => setTimeout(() => soundBank(), BANK_AFTER)
			if (document.readyState === 'complete') fetch()
			else window.addEventListener('load', fetch, { once: true })
		}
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
		// mix → compressor (several booms at once must not clip) → the effects' volume → master (mute) → speakers;
		// the music → its volume → master
		this.master = ctx.createGain()
		this.master.gain.value = this.muted ? 0 : 1
		this.master.connect(ctx.destination)
		this.volumes = makeVolumes(ctx, this.master)
		const comp = ctx.createDynamicsCompressor()
		comp.threshold.value = -14
		comp.knee.value = 10
		comp.ratio.value = 4
		comp.attack.value = 0.003
		comp.release.value = 0.25
		comp.connect(this.volumes.effects)
		this.tunes = new Music(ctx, this.volumes.music)
		// Nothing under the lowest note a speaker plays: the noise the blasts are made of reaches down to a standstill,
		// and what nobody hears would only take the room the rest needs
		const floor = ctx.createBiquadFilter()
		floor.type = 'highpass'
		floor.frequency.value = AUDIO_FX.floor
		floor.connect(comp)
		this.mix = ctx.createGain()
		this.mix.gain.value = MIX * this.worldLevel
		this.mix.connect(floor)
		this.old = new LegacySound(
			ctx,
			this.mix,
			this.buffers,
			this.ear,
			(at, reach, dim) => this.place(at, reach, dim),
			(share) => this.duckBed(share),
			() => this.muted,
		)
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
					// None until the sound bank has come: the mix asks every frame, and the engines start then
					of: (v) => moveVoice(v)?.key ?? null,
					make: (key, out) => {
						const [role, engine] = key.split(':') as [Role, EngineId]
						const voice = moveVoice({ role, engine })
						if (!voice) throw new Error(`no movement sound for ${key}: the sound bank has not come`)
						return new MoveSound(ctx, out, key, voice.recipe)
					},
				}
		this.engines = new EngineMix(ctx, this.bed, voices, (at, reach) => this.place(at, reach))
		if (!SOUND_REBUILD.legacy) {
			const queue = (this.makes = new MakeQueue())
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
			this.radioTakes = new TakePlayer(ctx, radio, () => bankTakes(RADIO_SOUND.set), place, queue)
			this.reloadTakes = new TakePlayer(ctx, this.mix, () => bankTakes(RELOADED_SOUND.set), place, queue)
		}
		// The old beds run all the time: not made at all while they are silent
		if (SOUND_REBUILD.legacy) {
			this.rainGain = startRain(ctx, oldBed, this.buffers.white, this.rainLevel)
			this.windGain = startWind(ctx, oldBed, this.buffers.brown, this.windLevel)
			this.beds = new Beds(ctx, oldBed, this.buffers)
		}
	}

	/** Rain hiss on (0…1 level) or off for this map. */
	rain(level: number) {
		// The new sound (`RAIN_SOUND`): on or off, at its own level
		this.rainBed?.set(level > 0 && !this.muted)
		if (level === this.rainLevel) return
		this.rainLevel = level
		if (this.ctx && this.rainGain) this.rainGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.5)
	}

	/** Birds singing around the listener, × `share` (0: none), called with the frames (`BIRDSONG_SOUND`). */
	birds(share: number) {
		this.birdSong?.update(this.muted ? 0 : share, this.ear)
	}

	/** A winter map: the winter's bed (`WINTER_SOUND`), called with the frames. */
	winter(on: boolean) {
		this.winterBed?.set(on && !this.muted)
	}

	/** The wind on (0…1 level) or off. */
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
		// [air] }
		// [air]
		// [air] /** The aircraft up in the battle (none: their engines fade out). */
		// [air] aircraft(list: readonly PlaneVoice[]) {
		// [air] 	if (!this.ctx || !this.bed) return
		// [air] 	this.planeEngines ??= new PlaneEngines(this.ctx, this.bed)
		// [air] 	this.planeEngines.update(this.muted ? [] : list, (x, z) => {
		// [air] 			const [, side, d] = this.place({ x, z }, 1e6, false)
		// [air] 			return { side, d }
		// [air] 	})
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
		if (this.old) shot(this.old, gun, at)
	}

	/** Rocket leaving the rails: a sharp ignition and a roaring hiss that tears away. */
	rocket(at: SoundAt) {
		if (this.old) rocket(this.old, at)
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
		if (rack) setTimeout(() => this.muted || hits.play('hard', B.rack * size, at), B.rackAfter * 1000)
	}

	/** A structure loses a storey or collapses. */
	collapse(at: SoundAt, strength: number, wood: boolean) {
		if (!this.muted) this.worldHits?.collapse(at, strength, wood)
		this.explosion(at, strength)
	}
	/** Shell impact on masonry. */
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
		if (this.old) armourHit(this.old, at, penetrated, ricochet)
	}

	/** A shell striking the ground: a thud, and for big HE a blast with dirt raining down. */
	impact(at: SoundAt, big: boolean, water = false, caliber: number = GUN_SOUND.refCaliber) {
		if (this.old) impact(this.old, at, big, water, caliber)
	}

	/**
	 * A tank brewing up: blast, the ammunition going a beat later, scattering debris, the roll of it over the field.
	 * `size`: 1 for a medium tank; a light vehicle goes up shorter and higher, a heavy one lower and louder.
	 */
	explosion(at: SoundAt, size = 1) {
		if (this.old) explosion(this.old, at, size)
	}

	/** A flock of birds leaving its cover: a flurry of wing beats. */
	wings(at: SoundAt) {
		if (this.old) wings(this.old, at)
	}

	/**
	 * A gun far beyond the map, at `at`: the report without its crack, low and long, late by the way it has come
	 * (`lag` s). `level` 0…1.
	 */
	farGun(at: { x: number; z: number }, level: number, lag: number) {
		if (this.old) farGun(this.old, at, level, lag)
	}

	/** A machine gun far beyond the map, at `at`: a burst of `rounds` dull taps, `rate` a second. `level` 0…1. */
	farBurst(at: { x: number; z: number }, level: number, gun: FarGun) {
		if (this.old) farBurst(this.old, at, level, gun)
	}

	/**
	 * The aircraft of a flight overhead, per frame while it is on; `null` when it is gone. A few engines droning
	 * a little out of tune (the slow beat between them), higher as they come and lower as they leave.
	 */
	drone(state: DroneState | null) {
		if (this.old) drone(this.old, state)
	}

	/** The gun is loaded again: the breech block slams shut. */
	reloaded() {
		if (this.reloadTakes) {
			// The new sound (`RELOADED_SOUND`), in the player's own tank
			const R = RELOADED_SOUND
			if (!this.muted) this.reloadTakes.play(null, 1, R.level, 1 + R.vary * (Math.random() * 2 - 1))
			return
		}
		if (this.old) cues.reloaded(this.old)
	}
	/**
	 * A shell coming down at `at` in `time` s (`AMBIENCE.whistle`): the whistle falls in pitch and grows until it
	 * lands.
	 */
	whistle(at: { x: number; z: number }, time: number) {
		if (this.old) cues.whistle(this.old, at, time)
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
		if (this.old) cues.radio(this.old)
	}

	/**
	 * A kit used: the repair kit is a few blows of a hammer on steel and a ratchet, the first-aid kit its tin and the
	 * tearing of a dressing, the extinguisher a long hiss.
	 */
	kit(kind: 'repair' | 'medkit' | 'extinguisher') {
		if (this.old) cues.kit(this.old, kind)
	}

	/** The reticle has converged: a soft, high double tick. */
	aimed() {
		if (this.old) cues.aimed(this.old)
	}
	/** A dry mechanical tick: ammo switch, gun not ready. */
	click() {
		if (this.old) cues.click(this.old)
	}
	/** "Sixth sense": the enemy has just spotted the player. A low, soft bell. */
	spotted() {
		if (this.old) cues.spotted(this.old)
	}
	/** The player's tank is on fire: two pulses of a muffled buzzer. */
	alarm() {
		if (this.old) cues.alarm(this.old)
	}

	/** A gun in the battle: its shot is made ahead of its first (`GunShots.prepare`). */
	prepareGun(id: GunSoundId) {
		this.guns?.prepare(id)
	}

	/** A gun (`GunDef.sound`) of `caliber` mm goes off at `at`; `salvo`: one rocket of a salvo. */
	gun(id: GunSoundId, caliber: number, at: SoundAt, salvo = false) {
		if (!this.muted) this.guns?.fire(id, caliber, at, salvo)
	}

	/** Make the loops of a vehicle's movement before it is first heard, off the main thread (once for each kind). */
	prepareEngine(vehicle: { engine: EngineId; role: Role }) {
		const { ctx, makes } = this
		const voice = ctx && makes ? moveVoice(vehicle) : null
		if (!ctx || !makes || !voice || this.prepared.has(voice.key)) return
		this.prepared.add(voice.key)
		for (const take of [...voice.recipe.idle, ...voice.recipe.run])
			makes.addLoop(take, ctx.sampleRate, (samples) => adoptTake(ctx, take, samples))
	}

	/** Per frame: the listener's own engine and running gear, in its vehicle's voice. */
	engine(vehicle: { engine: EngineId; role: Role }, state: EngineState) {
		if (!this.muted) this.engines?.own(vehicle, state)
	}

	/** Per frame: the other vehicles whose engines may be heard around the listener. */
	traffic(sources: readonly EngineSource[]) {
		// Muted, every voice is let go (none would be heard): kept, they would hold the last rounds' vehicles
		this.engines?.traffic(this.muted ? NONE : sources, this.ear)
	}

	/**
	 * Per frame: the music of where the player is (`garage`, or `countLeft` seconds of the count before a battle, else
	 * `null`). Under the count's piece the battle is silent until `MUSIC.worldFrom` seconds are left, then rises to full
	 * by the start.
	 */
	music(garage: boolean, countLeft: number | null) {
		// With the music turned all the way down there is no piece to keep silence under
		const quiet = countLeft !== null && settings.music > 0
		const level = quiet ? Math.min(1, Math.max(0, 1 - countLeft / MUSIC.worldFrom)) : 1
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
	/** A volume in the settings has changed: heard at once, without a click. */
	applyVolume(kind: Volume) {
		if (this.ctx) this.volumes?.[kind].gain.setTargetAtTime(loudness(kind), this.ctx.currentTime, 0.03)
	}
	toggleMute(): boolean {
		this.muted = !this.muted
		saveSettings({ sound: !this.muted })
		if (this.master) this.master.gain.value = this.muted ? 0 : 1
		this.wake()
		return this.muted
	}
}
