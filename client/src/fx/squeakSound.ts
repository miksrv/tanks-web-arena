import type { Squeak, SqueakRecipe } from '@game/config/sounds/types'
import { mulberry32 } from '@game/core/noise'

// The squeaks of the running gear (`SqueakRecipe`) made into sound: each a tone following its measured track (pitch
// and strength every `step` s), its pitch trembling as much as its line is wide, so a rough squeak stays rough.

/** s the squeak takes to rise before its first point and to die after its last. */
const FADE = 0.005

const made = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

function cached(ctx: BaseAudioContext, key: string, make: () => AudioBuffer): AudioBuffer {
	let cache = made.get(ctx)
	if (!cache) made.set(ctx, (cache = new Map<string, AudioBuffer>()))
	let buf = cache.get(key)
	if (!buf) cache.set(key, (buf = make()))
	return buf
}

function seedOf(text: string): number {
	let seed = 0
	for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) | 0
	return seed
}

/** s from the start of a squeak's sound to its first point. */
export const SQUEAK_LEAD = FADE

/** s a squeak lasts, its rise and fall included. */
export function squeakLength(recipe: SqueakRecipe, sq: Squeak): number {
	return (sq.freq.length - 1) * recipe.step + 2 * FADE
}

/**
 * Adds the squeak into `out` (at `rate` samples a second) from sample `from`, its amplitude a share `level` of full
 * scale per unit of `Squeak.amp` (the RMS of the recording it was found in); past the end it runs over into the
 * start, so a loop stays seamless.
 */
export function addSqueak(
	out: Float32Array | Float64Array,
	rate: number,
	from: number,
	recipe: SqueakRecipe,
	sq: Squeak,
	level: number,
	rnd: () => number,
) {
	const n = Math.ceil(squeakLength(recipe, sq) * rate)
	const last = sq.freq.length - 1
	// The trembling of the pitch: noise through a one-pole filter as wide as the line, its spread half that width
	const c = 1 - Math.exp((-2 * Math.PI * Math.max(1, sq.width)) / rate)
	const push = (sq.width / 2) * Math.sqrt((2 - c) / c)
	let tremble = 0
	let phase = rnd() * 2 * Math.PI
	for (let i = 0; i < n; i++) {
		const t = i / rate - FADE
		const x = Math.max(0, Math.min(last, t / recipe.step))
		const j = Math.min(last - 1, Math.floor(x))
		const u = last ? x - j : 0
		const f = last ? sq.freq[j] + (sq.freq[j + 1] - sq.freq[j]) * u : sq.freq[0]
		let a = last ? sq.amp[j] + (sq.amp[j + 1] - sq.amp[j]) * u : sq.amp[0]
		// Rising before the first point and dying after the last
		if (t < 0) a *= 1 + t / FADE
		else if (t > last * recipe.step) a *= Math.max(0, 1 - (t - last * recipe.step) / FADE)
		const g = Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd())
		tremble += c * (g * push - tremble)
		phase += (2 * Math.PI * (f + tremble)) / rate
		out[(from + i) % out.length] += a * level * Math.sin(phase)
	}
}

/**
 * A seamless loop of `seconds` of squeaks: the recipe's own picked at random, at uneven times about `rate` a second
 * (`recipe.rate`), at `level`. Made once per context.
 */
export function squeakLoop(ctx: BaseAudioContext, recipe: SqueakRecipe, level: number, seconds: number): AudioBuffer {
	// The rate is in the key: one set of squeaks is laid at a rate of its own by each class (`lightSqueaks`)
	return cached(ctx, `loop:${recipe.refs}:${level}:${seconds}:${recipe.rate}`, () => {
		const sr = ctx.sampleRate
		const buf = ctx.createBuffer(1, Math.round(seconds * sr), sr)
		const out = buf.getChannelData(0)
		laySqueaks(out, sr, recipe, level, mulberry32(seedOf(recipe.refs)))
		return buf
	})
}

/**
 * Lays the recipe's squeaks over `out` (a loop at `sr` samples a second): picked at random (never one twice running), at uneven times about
 * `rate` a second, at `level` (the RMS of the recording they were found in); the last runs over into the start.
 */
export function laySqueaks(
	out: Float32Array | Float64Array,
	sr: number,
	recipe: SqueakRecipe,
	level: number,
	rnd: () => number,
) {
	const { rate } = recipe
	const seconds = out.length / sr
	const { squeaks } = recipe
	let last = -1
	// Uneven gaps, but never far from the mean: as many squeaks in every loop, whatever the draw
	for (let t = rnd() / rate; t < seconds; t += (0.3 + 1.4 * rnd()) / rate) {
		// Never the same squeak twice running: heard as one sound repeated
		let i = Math.floor(rnd() * squeaks.length)
		if (i === last && squeaks.length > 1) i = (i + 1 + Math.floor(rnd() * (squeaks.length - 1))) % squeaks.length
		last = i
		addSqueak(out, sr, Math.round(t * sr), recipe, squeaks[i], level, rnd)
	}
}
