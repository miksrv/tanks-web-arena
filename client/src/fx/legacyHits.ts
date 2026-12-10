// The old procedural sound of shells striking (`SOUND_REBUILD.legacy`): armour rung, gone through or glanced off,
// and the ground or the water a shell lands in. Built of the layers of `LegacySound`; `Audio` calls them.

import { AUDIO_FX, GUN_SOUND } from '@game/config'
import type { SoundAt } from './audio'
import type { LegacySound } from './legacySound'
import type { Voice } from './oneShot'

const { bursts } = AUDIO_FX

/** The old sound of a shell striking armour (`Audio.hit`): a ricochet, a shell going through or bouncing off. */
export function armourHit(o: LegacySound, at: SoundAt, penetrated: boolean, ricochet: boolean) {
	const s = o.voice(at, 600)
	if (!s) return
	const v = s.v
	// Steel never rings twice alike: where it is struck sets the pitch, and how the shell leaves it the rest
	const pitch = 0.82 + Math.random() * 0.36
	const scrape = () =>
		o.noise(s, 'white', {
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
		o.noise(s, 'white', {
			gain: 0.3 * v,
			dur: 0.04,
			type: 'bandpass',
			freq: 2600 * pitch,
			q: 1,
			attack: 0.001,
		})
		// The blow of a shell's weight on the plate, a dull clang, then the scrape and the whir
		o.noise(s, 'brown', {
			gain: 0.8 * v,
			dur: 0.16,
			type: 'lowpass',
			freq: 1100,
			to: 220,
			q: 0.8,
			body: 0.3,
		})
		o.partial(s, 0, 150 * pitch, 0.3 * v, 0.1, 0.5)
		o.ring(s, 0, 430 * pitch, 0.16 * v, 0.4)
		scrape()
		const whir = 2600 * pitch
		o.noise(s, 'white', {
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
		if (Math.random() < 0.3) o.ring(s, 0.07 + 0.06 * Math.random(), 1150 * pitch, 0.08 * v, 0.25)
		return
	}
	if (penetrated) {
		// Dull, heavy crunch of a shell going through
		o.noise(s, 'brown', {
			gain: 1.0 * v,
			dur: 0.5,
			type: 'lowpass',
			freq: 1400,
			to: 140,
			q: 0.8,
			body: 0.25,
		})
		o.partial(s, 0, 80, 0.7 * v, 0.3, 0.45)
		o.noise(s, 'white', {
			gain: 0.45 * v,
			dur: 0.22,
			type: 'bandpass',
			freq: 1300,
			to: 500,
			q: 0.8,
			body: 0.3,
		})
		o.ring(s, 0.01, 130 * pitch, 0.22 * v, 0.5)
		if (Math.random() < 0.5) o.ring(s, 0.05, 900 * pitch, 0.06 * v, 0.2)
		if (!at) o.duckBed(0.7)
		return
	}
	// Bounced off the armour: a hard clang that rings on, on a thick plate low and long, on a thin one high
	o.noise(s, 'white', {
		gain: 0.9 * v,
		dur: 0.09,
		type: 'bandpass',
		freq: 2800 * pitch,
		q: 0.8,
		attack: 0.001,
	})
	o.noise(s, 'brown', { gain: 0.9 * v, dur: 0.18, type: 'lowpass', freq: 900, to: 200, q: 0.7 })
	o.ring(s, 0, 240 * pitch, 0.1 * v, 0.6 / pitch)
	o.partial(s, 0, 140 * pitch, 0.35 * v, 0.1, 0.5)
	scrape()
}

/** A shell striking the ground: a thud, and for big HE a blast with dirt raining down. */
export function impact(
	o: LegacySound,
	at: SoundAt,
	big: boolean,
	water = false,
	caliber: number = GUN_SOUND.refCaliber,
) {
	const now = o.ctx.currentTime
	while (o.burstTimes.length && now - o.burstTimes[0] > bursts.window) o.burstTimes.shift()
	const crowd = o.burstTimes.length
	if (crowd >= bursts.max) return
	const s = o.voice(at, big ? 900 : 500, big)
	if (!s) return
	o.burstTimes.push(now)
	const v = s.v
	// A bigger shell bursts lower and longer; and no two bursts are alike
	const k = Math.min(1.9, Math.max(0.5, caliber / GUN_SOUND.refCaliber))
	const p = (0.92 + Math.random() * 0.16) / Math.sqrt(k)
	const long = 0.7 + 0.3 * k
	if (water) {
		splash(o, s, big, v)
		return
	}
	if (!big) {
		o.noise(s, 'brown', {
			gain: 0.5 * v,
			dur: 0.3 * long,
			type: 'lowpass',
			freq: 800 * p,
			to: 150,
			q: 0.7,
			body: 0.2,
		})
		o.noise(s, 'white', { gain: 0.15 * v, dur: 0.06, type: 'bandpass', freq: 1800, q: 1, attack: 0.001 })
		return
	}
	const near = 1 - s.far
	o.noise(s, 'white', {
		gain: 0.45 * v * near,
		dur: 0.08,
		type: 'highpass',
		freq: 1200,
		q: 0.5,
		attack: 0.001,
	})
	o.noise(s, 'white', {
		gain: 1.3 * v * (0.35 + 0.65 * near),
		dur: 0.26 * long,
		type: 'bandpass',
		freq: 480 * p,
		to: 150,
		q: 0.9,
		attack: 0.001,
		body: 0.35,
	})
	o.noise(s, 'white', { gain: 0.5 * v * near, dur: 0.4, type: 'lowpass', freq: 2400, to: 220, body: 0.3 })
	o.noise(s, 'brown', {
		gain: 1.15 * v,
		dur: 1.1 * long,
		type: 'lowpass',
		freq: 1600 * p,
		to: 90,
		q: 0.6,
		body: 0.2,
	})
	o.noise(s, 'brown', {
		gain: GUN_SOUND.weight * 0.8 * v,
		dur: 0.7 * long,
		type: 'lowpass',
		freq: 240 * p,
		to: 80,
		q: 0.9,
		body: 0.25,
	})
	o.partial(s, 0, 130 * p, 0.4 * v, 0.14, 0.4)
	// Dirt and stones coming down
	o.noise(s, 'white', {
		at: 0.1,
		gain: 0.1 * v,
		dur: 0.7,
		type: 'highpass',
		freq: 1500,
		to: 3000,
		q: 0.5,
		attack: 0.15,
	})
	o.noise(s, 'brown', {
		at: 0.15,
		gain: 0.3 * v,
		dur: 1.6 * long,
		type: 'lowpass',
		freq: 380,
		to: 80,
		q: 0.5,
		attack: 0.12,
	})
	if (crowd < bursts.echoes) o.echoes(at, s, 1.3 * Math.sqrt(k))
}

/** A shell into water (`impact`): a flat slap, the column going up with a hiss and the water coming down again. */
function splash(o: LegacySound, s: Voice, big: boolean, v: number) {
	const k = big ? 1 : 0.5
	o.noise(s, 'brown', {
		gain: 0.9 * k * v,
		dur: 0.5,
		type: 'lowpass',
		freq: 700,
		to: 90,
		q: 0.7,
		body: 0.15,
	})
	o.partial(s, 0, 84, 0.5 * k * v, 0.35, 0.6)
	o.noise(s, 'white', {
		gain: 0.3 * k * v,
		dur: 0.5 + 0.4 * k,
		type: 'bandpass',
		freq: 1400,
		to: 3600,
		q: 0.6,
		attack: 0.04,
		body: 0.5,
	})
	o.noise(s, 'white', {
		at: 0.5 + 0.3 * k,
		gain: 0.16 * k * v,
		dur: 0.7,
		type: 'bandpass',
		freq: 2600,
		to: 1400,
		q: 0.5,
		attack: 0.15,
	})
}
