// The old procedural gunfire (`SOUND_REBUILD.legacy`): a cannon's shot voiced by its gun, a rocket leaving the rails,
// a vehicle brewing up. Built of the layers of `LegacySound`; `Audio` calls them.

import { GUN_SOUND } from '@game/config'
import type { GunVoice, SoundAt } from './audio'
import type { LegacySound } from './legacySound'
import type { Voice } from './oneShot'

/**
 * Cannon. Layers: the supersonic crack (sharp on long high-velocity guns, almost none on howitzers), a knock in
 * the middle of the range (the part any speaker plays), the muzzle blast and a sub-bass thump with its octave
 * (lower and longer with the calibre), the bark of a muzzle brake, the rumble rolling away and the report coming
 * back off the country around. Inside the player's own tank: the breech, the barrel ringing, the spent case;
 * and the engine drops under the shot for a moment.
 */
export function shot(o: LegacySound, gun: GunVoice, at: SoundAt) {
	const s = o.voice(at, 1000, true)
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
	o.noise(s, 'white', {
		gain: G.crack * (0.5 + 0.8 * bite) * v * (0.3 + 0.7 * near) * roll(G.vary.mix),
		dur: 0.06 + 0.04 * k,
		type: 'highpass',
		freq: (1800 + 1400 * crack - 500 * boom) * G.onset.top,
		to: 1200 * G.onset.top,
		q: 0.5,
		attack: G.onset.attack,
	})
	o.noise(s, 'brown', {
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
	o.noise(s, 'white', {
		gain: 0.4 * G.crack * (1 + G.howitzerCrackle * boom) * v * (0.3 + 0.7 * near) * roll(G.vary.mix),
		dur: (0.16 + 0.12 * k) * long,
		type: 'lowpass',
		freq: top * 1.2 * G.onset.top,
		to: 260,
		q: 0.7,
		attack: G.onset.attack,
		body: 0.3,
	})
	o.noise(s, 'brown', {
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
	o.noise(s, 'brown', {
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
		o.noise(s, 'white', {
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
	o.noise(s, 'brown', {
		gain: G.weight * low * v,
		dur: (0.3 + 0.22 * k) * long + hold,
		type: 'lowpass',
		freq: thump * 2.6,
		to: thump * 0.9,
		q: 0.9,
		attack: 0.002,
		body: Math.min(0.7, (hold + 0.05) / ((0.3 + 0.22 * k) * long + hold)),
	})
	o.partial(s, 0, thump * 1.3, 0.25 * low * v, 0.09 + 0.05 * k, 0.4, 'sine', G.onset.attack)
	if (k > 1.2)
		o.noise(s, 'brown', {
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
	o.noise(s, 'brown', {
		at: 0.1,
		gain: 0.42 * v * roll(G.vary.mix),
		dur: (1.3 + 0.9 * k) * roll(G.vary.tail),
		type: 'lowpass',
		freq: 420,
		to: 80,
		q: 0.5,
		attack: 0.12,
	})
	o.echoes(at, s, k)
	if (at) return
	o.duckBed()
	breech(o, s, k)
}

/** Inside the player's own tank, after its gun's shot (`shot`): the breech, the barrel ringing, the spent case. */
function breech(o: LegacySound, s: Voice, k: number) {
	const steel = 1 / Math.sqrt(k)
	o.noise(s, 'white', { at: 0.05, gain: 0.12, dur: 0.05, type: 'bandpass', freq: 2600, q: 2 })
	o.noise(s, 'brown', { at: 0.09, gain: 0.3, dur: 0.12, type: 'lowpass', freq: 500 * steel, to: 160, q: 0.8 })
	// The spent case drops out of the breech and rolls on the floor
	const drop = 0.5 + 0.12 * k
	for (const [dt, g] of [
		[0, 1],
		[0.13, 0.55],
		[0.22, 0.3],
	] as const) {
		o.ring(s, drop + dt, 1250 * steel * (0.96 + Math.random() * 0.08), 0.045 * g, 0.22)
		o.noise(s, 'white', {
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
export function rocket(o: LegacySound, at: SoundAt) {
	const s = o.voice(at, 900, true)
	if (!s) return
	const R = GUN_SOUND.rocket
	const v = s.v
	const now = o.ctx.currentTime
	// The rockets of a salvo leave a tenth of a second apart: only the first one cracks, or the salvo would
	// rattle like a machine gun; the rest pile their howls on one another
	const first = now - o.lastRocket > R.salvoGap
	o.lastRocket = now
	const pitch = 0.8 + Math.random() * 0.4
	const long = R.howl * (0.8 + Math.random() * 0.4)
	if (first) {
		o.noise(s, 'white', {
			gain: 0.4 * v * (1 - s.far),
			dur: 0.12,
			type: 'highpass',
			freq: 1500,
			q: 0.5,
			attack: 0.004,
		})
		o.partial(s, 0, 92, 0.5 * v, 0.4, 0.6, 'sine', 0.004, 0.1)
	}
	// The howl: a tearing band that swells, climbs as the rocket gets away and falls off behind it
	o.noise(s, 'white', {
		gain: 0.55 * v,
		dur: long,
		type: 'bandpass',
		freq: R.pitch[0] * pitch,
		to: R.pitch[1] * pitch,
		q: 2.2,
		attack: R.swell,
		body: 0.45,
	})
	o.partial(s, 0, R.pitch[0] * 0.5 * pitch, 0.07 * v, long * 0.8, R.pitch[1] / R.pitch[0], 'sawtooth', R.swell)
	// The roar of the motor under it, and the hiss of the flame near by
	o.noise(s, 'brown', {
		gain: 0.9 * v,
		dur: long * 1.1,
		type: 'lowpass',
		freq: 700,
		to: 140,
		q: 0.6,
		attack: R.swell * 0.7,
		body: 0.4,
	})
	o.noise(s, 'white', {
		gain: 0.2 * v * (1 - s.far),
		dur: long * 0.6,
		type: 'highpass',
		freq: 3200,
		q: 0.5,
		attack: R.swell,
		body: 0.4,
	})
	if (first) o.echoes(at, s, 1.2)
	if (!at) o.duckBed(0.6)
}

/**
 * A tank brewing up: blast, the ammunition going a beat later, scattering debris, the roll of it over the field.
 * `size`: 1 for a medium tank; a light vehicle goes up shorter and higher, a heavy one lower and louder.
 */
export function explosion(o: LegacySound, at: SoundAt, size = 1) {
	const s = o.voice(at, 1400, true)
	if (!s) return
	const v = s.v * Math.min(1.25, 0.6 + 0.4 * size)
	const near = 1 - s.far
	o.noise(s, 'white', { gain: 0.5 * v * near, dur: 0.12, type: 'highpass', freq: 1000, q: 0.5, attack: 0.001 })
	o.noise(s, 'white', {
		gain: 1.4 * v * (0.35 + 0.65 * near),
		dur: 0.36,
		type: 'bandpass',
		freq: 430,
		to: 130,
		q: 0.9,
		attack: 0.001,
		body: 0.4,
	})
	o.noise(s, 'brown', {
		gain: 1.3 * v,
		dur: 2.4,
		type: 'lowpass',
		freq: 1800,
		to: 70,
		q: 0.6,
		attack: 0.003,
		body: 0.18,
	})
	o.noise(s, 'white', { gain: 0.6 * v * near, dur: 0.7, type: 'lowpass', freq: 2600, to: 180, body: 0.3 })
	// The weight sits at 60–120 Hz and holds for a quarter of a second, as a recorded blast does
	const pitch = (0.92 + Math.random() * 0.16) / Math.sqrt(size)
	o.noise(s, 'brown', {
		gain: GUN_SOUND.weight * 0.9 * v,
		dur: 1.1,
		type: 'lowpass',
		freq: 250 * pitch,
		to: 80,
		q: 0.9,
		body: 0.25,
	})
	o.partial(s, 0, 140 * pitch, 0.45 * v, 0.16, 0.4)
	o.noise(s, 'brown', {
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
	o.noise(s, 'brown', {
		at: 0.2,
		gain: GUN_SOUND.weight * 0.6 * v,
		dur: 0.9,
		type: 'lowpass',
		freq: 200 * pitch,
		to: 70,
		q: 0.9,
		body: 0.25,
	})
	o.ring(s, 0.35, 160, 0.12 * v, 0.9)
	for (let i = 0; i < 6; i++) {
		const d = 0.3 + Math.random() * 1.2
		const f = 1500 + Math.random() * 2000
		o.noise(s, 'white', {
			at: d,
			gain: 0.12 * v * Math.random(),
			dur: 0.04,
			type: 'bandpass',
			freq: f,
			q: 2,
		})
	}
	o.noise(s, 'brown', {
		at: 0.3,
		gain: 0.4 * v,
		dur: 3.2,
		type: 'lowpass',
		freq: 320,
		to: 60,
		q: 0.5,
		attack: 0.25,
	})
	o.echoes(at, s, 1.7)
	if (s.far < 0.05) o.duckBed()
}
