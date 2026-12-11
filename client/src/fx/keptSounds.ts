// The old procedural sounds kept while the rest is made anew (`SOUND_REBUILD.kept`): the war beyond the map (far
// guns and machine-gun bursts), birds leaving their cover and a flight overhead. Built of the layers of
// `LegacySound`; `Audio` calls them.

import { AMBIENCE, SOUND_REBUILD, type FarGun } from '@game/config'
import type { DroneState, SoundAt } from './audio'
import type { Flight, LegacySound } from './legacySound'

/** The engines of a flight overhead: each a little off the note, and one a fifth above. */
const DRONE = [1, 1.012, 0.991, 1.506]

/** A flock of birds leaving its cover: a flurry of wing beats. */
export function wings(o: LegacySound, at: SoundAt) {
	const s = o.voice(at, 200, false, true, 'wings')
	if (!s) return
	const n = 9 + Math.floor(Math.random() * 6)
	for (let i = 0; i < n; i++) {
		o.noise(s, 'white', {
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
export function farGun(o: LegacySound, at: { x: number; z: number }, level: number, lag: number) {
	const s = o.voice(at, Math.hypot(at.x - o.ear.x, at.z - o.ear.z) * 1.4, false, true, 'farGun')
	if (!s) return
	s.lag = lag
	const size = 0.8 + Math.random() * 0.6
	const F = AMBIENCE.guns.roll
	// The report rolls: it comes again off the country between, each time later, lower and weaker
	let when = 0
	let g = level
	const bumps = 1 + Math.floor(Math.random() * (F.bumps + 1))
	for (let i = 0; i < bumps; i++) {
		o.noise(s, 'brown', {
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
		o.partial(s, when, F.thump / size / (1 + 0.12 * i), g * 0.8, 0.8 * size, 0.6, 'sine', 0.02 + 0.02 * i, 0.15)
		when += F.gap[0] + Math.random() * (F.gap[1] - F.gap[0])
		g *= F.fall
	}
}

/** A machine gun far beyond the map, at `at`: a burst of `rounds` dull taps, `rate` a second. `level` 0…1. */
export function farBurst(o: LegacySound, at: { x: number; z: number }, level: number, gun: FarGun) {
	const reach = Math.hypot(at.x - o.ear.x, at.z - o.ear.z) * AMBIENCE.bursts.reach
	const s = o.voice(at, reach, false, true, 'farBurst')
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
		o.noise(s, 'white', {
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
		if (tone < 800) o.partial(s, when, tone * 0.4, g * 0.35, 0.05, 0.7)
		when += (1 + (Math.random() - 0.5) * 0.2) / rate
	}
	// …and the burst rolls away over the country
	o.noise(s, 'brown', {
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
export function drone(o: LegacySound, state: DroneState | null) {
	const F = AMBIENCE.flight
	if (!state) {
		const f = o.flight
		if (!f) return
		o.flight = null
		const t = o.ctx.currentTime
		f.gain.gain.setTargetAtTime(0, t, 0.4)
		for (const n of [...f.oscs, f.air]) n.stop(t + 2.5)
		setTimeout(() => f.pan.disconnect(), 3000)
		return
	}
	if (o.muted) return
	const ctx = o.ctx
	// Kept (`SOUND_REBUILD.kept`): through the kept sounds' own way out and reverb
	const kept = SOUND_REBUILD.kept.includes('drone')
	const out = kept ? o.kept : o.legacy
	const reverb = kept ? o.keptReverb : o.reverb
	const f = (o.flight ??= startFlight(ctx, out, reverb, o.buffers.brown))
	const [, side] = o.place(state, F.reach)
	const d = Math.hypot(state.x - o.ear.x, state.z - o.ear.z, state.height)
	const v = Math.max(0, 1 - d / F.reach)
	const t = ctx.currentTime
	const pitch = 1 + Math.max(-0.3, Math.min(0.3, state.closing / AMBIENCE.guns.sound))
	f.gain.gain.setTargetAtTime(F.level * v * v, t, 0.3)
	f.pan.pan.setTargetAtTime(side, t, 0.3)
	f.oscs.forEach((osc, i) => osc.frequency.setTargetAtTime(f.note * DRONE[i] * pitch, t, 0.3))
}

/** The engines of a flight: saws a little out of tune through a dark filter, with the rush of the air under them. */
function startFlight(ctx: AudioContext, mix: AudioNode, reverb: AudioNode, brown: AudioBuffer): Flight {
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
	return { oscs, air, gain, pan, note }
}
