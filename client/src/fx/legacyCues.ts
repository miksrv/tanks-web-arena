// The old procedural cues of the player's own tank and the HUD (`SOUND_REBUILD.legacy`, waiting for recordings): the
// gun loaded, a shell's whistle, the radio, the kits, the reticle, a click, the sixth sense, the fire alarm. Built of
// the layers of `LegacySound`; `Audio` calls them.

import { AMBIENCE } from '@game/config'
import type { LegacySound } from './legacySound'
import { chainVoice } from './oneShot'

/** The gun is loaded again (`Audio.reloaded`): the breech block slams shut. */
export function reloaded(o: LegacySound) {
	const out = o.legacy
	// Three ways it goes, as no loader does it twice alike: one slam; the round rammed home, then the slam; a
	// slam with the lock clicking after it
	const way = Math.floor(Math.random() * 3)
	const pitch = 0.9 + Math.random() * 0.2
	const slam = (at: number, g: number) => {
		o.noise(out, 'white', {
			at,
			gain: 0.2 * g,
			dur: 0.03,
			type: 'bandpass',
			freq: 3200 * pitch,
			q: 2,
			attack: 0.001,
		})
		o.noise(out, 'brown', {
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
		o.partial(out, at + 0.02, 112 * pitch, 0.3 * g, 0.2, 0.7, 'sine', 0.002, 0.03)
		o.ring(out, at + 0.02, 420 * pitch, 0.06 * g, 0.22)
	}
	if (way === 1) {
		o.noise(out, 'brown', {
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
			o.noise(out, 'white', {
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
export function whistle(o: LegacySound, at: { x: number; z: number }, time: number) {
	const W = AMBIENCE.whistle
	const s = o.voice(at, W.near * 1.6)
	if (!s || time < 0.25) return
	const from = W.pitch[1] + ((W.pitch[0] - W.pitch[1]) * Math.min(time, W.time)) / W.time
	const vary = 0.9 + Math.random() * 0.2
	const g = W.level * s.v
	o.noise(s, 'white', {
		gain: g * 6,
		dur: time,
		type: 'bandpass',
		freq: from * vary,
		to: W.pitch[1] * vary,
		q: 14,
		attack: time * 0.85,
	})
	o.partial(s, 0, from * vary, g * 0.35, time, W.pitch[1] / from, 'sine', time * 0.85)
}

/** The radio opens for a word from the side (`Audio.radio`): the key's click, a breath of static, the click of it closing. */
export function radio(o: LegacySound) {
	const out = o.legacy
	const len = 0.16 + Math.random() * 0.14
	const band = 1500 + Math.random() * 900
	o.noise(out, 'white', { gain: 0.4, dur: 0.02, type: 'bandpass', freq: 2100, q: 3, attack: 0.001 })
	o.noise(out, 'white', {
		at: 0.02,
		gain: 0.16,
		dur: len,
		type: 'bandpass',
		freq: band,
		q: 1.4,
		attack: 0.01,
		body: 0.8,
	})
	o.partial(out, 0.02, 1180 + Math.random() * 240, 0.035, len, 1, 'square', 0.01)
	o.noise(out, 'white', {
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
export function kit(o: LegacySound, kind: 'repair' | 'medkit' | 'extinguisher') {
	const out = o.legacy
	if (kind === 'extinguisher') {
		o.noise(out, 'white', {
			gain: 0.16,
			dur: 1.3,
			type: 'highpass',
			freq: 1800,
			to: 1200,
			q: 0.6,
			attack: 0.03,
			body: 0.6,
		})
		o.noise(out, 'brown', {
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
		o.ring(out, 0, 1900, 0.1, 0.12)
		o.noise(out, 'white', { gain: 0.25, dur: 0.03, type: 'bandpass', freq: 3000, q: 2, attack: 0.001 })
		o.noise(out, 'white', {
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
		o.ring(out, at, 640 * pitch, 0.07, 0.3)
		o.noise(out, 'white', {
			at,
			gain: 0.16,
			dur: 0.03,
			type: 'bandpass',
			freq: 2800 * pitch,
			q: 2,
			attack: 0.001,
		})
		o.partial(out, at, 150 * pitch, 0.12, 0.09, 0.7)
		at += 0.17 + Math.random() * 0.1
	}
	const clicks = 5 + Math.floor(Math.random() * 4)
	for (let i = 0; i < clicks; i++)
		o.noise(out, 'white', {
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
export function aimed(o: LegacySound) {
	const out = o.legacy
	o.partial(out, 0, 1480, 0.035, 0.05)
	o.partial(out, 0.06, 1980, 0.03, 0.07)
}

/** A dry mechanical tick: ammo switch, gun not ready. */
export function click(o: LegacySound) {
	const out = o.legacy
	o.noise(out, 'white', { gain: 0.16, dur: 0.025, type: 'bandpass', freq: 2400, q: 3, attack: 0.001 })
	o.noise(out, 'brown', { gain: 0.2, dur: 0.04, type: 'lowpass', freq: 500, attack: 0.001 })
}

/** "Sixth sense": the enemy has just spotted the player. A low, soft bell. */
export function spotted(o: LegacySound) {
	const out = o.legacy
	o.partial(out, 0, 392, 0.1, 0.9, 1, 'sine', 0.01)
	o.partial(out, 0, 392 * 2.01, 0.035, 0.5, 1, 'sine', 0.01)
	o.partial(out, 0.12, 587, 0.07, 0.8, 1, 'sine', 0.01)
}

/** The player's tank is on fire: two pulses of a muffled buzzer. */
export function alarm(o: LegacySound) {
	if (o.muted) return
	const lp = o.ctx.createBiquadFilter()
	lp.type = 'lowpass'
	lp.frequency.value = 900
	lp.connect(o.legacy)
	const buzzer = chainVoice({ node: lp, v: 1, far: 0, lag: 0, chain: [lp], layers: 0 })
	for (const d of [0, 0.2]) {
		o.partial(buzzer, d, 220, 0.12, 0.15, 1, 'square', 0.01)
		o.partial(buzzer, d, 277, 0.08, 0.15, 1, 'square', 0.01)
	}
}
