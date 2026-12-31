// The synthesised cues of the player's own tank and the HUD: the kits, the reticle, a click, the sixth sense, the fire
// alarm. Off until they have recordings to be made from (`SYNTH_CUES`). Built of the layers of `Synth`; `Audio` calls
// them.

import { chainVoice } from './oneShot'
import type { Synth } from './synth'

/**
 * A kit used: the repair kit is a few blows of a hammer on steel and a ratchet, the first-aid kit its tin and the
 * tearing of a dressing, the extinguisher a long hiss.
 */
export function kit(o: Synth, kind: 'repair' | 'medkit' | 'extinguisher') {
	const out = o.out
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
export function aimed(o: Synth) {
	const out = o.out
	o.partial(out, 0, 1480, 0.035, 0.05)
	o.partial(out, 0.06, 1980, 0.03, 0.07)
}

/** A dry mechanical tick: ammo switch, gun not ready. */
export function click(o: Synth) {
	const out = o.out
	o.noise(out, 'white', { gain: 0.16, dur: 0.025, type: 'bandpass', freq: 2400, q: 3, attack: 0.001 })
	o.noise(out, 'brown', { gain: 0.2, dur: 0.04, type: 'lowpass', freq: 500, attack: 0.001 })
}

/** "Sixth sense": the enemy has just spotted the player. A low, soft bell. */
export function spotted(o: Synth) {
	const out = o.out
	o.partial(out, 0, 392, 0.1, 0.9, 1, 'sine', 0.01)
	o.partial(out, 0, 392 * 2.01, 0.035, 0.5, 1, 'sine', 0.01)
	o.partial(out, 0.12, 587, 0.07, 0.8, 1, 'sine', 0.01)
}

/** The player's tank is on fire: two pulses of a muffled buzzer. */
export function alarm(o: Synth) {
	if (o.muted) return
	const lp = o.ctx.createBiquadFilter()
	lp.type = 'lowpass'
	lp.frequency.value = 900
	lp.connect(o.out)
	const buzzer = chainVoice({ node: lp, v: 1, far: 0, lag: 0, chain: [lp], layers: 0 })
	for (const d of [0, 0.2]) {
		o.partial(buzzer, d, 220, 0.12, 0.15, 1, 'square', 0.01)
		o.partial(buzzer, d, 277, 0.08, 0.15, 1, 'square', 0.01)
	}
}
