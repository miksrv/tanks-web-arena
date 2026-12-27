import { NOISE_GRID, type SoundTake, type SqueakRecipe } from '@game/config/sounds/types'
import { mulberry32 } from '@game/core/noise'
import { fft } from './fft'
import { laySqueaks } from './squeakSound'

// A recipe's take (`SoundTake`) made into sound: its harmonics as sines in their measured phases, its noise shaped
// to its spectrum with the rings of steel in it, pulsing at its beat, and for a sound heard once its level over time. A loop is `LOOP` samples long and every part of it fits
// a whole number of times, so it repeats without a seam.

/** Samples in a loop: about 2.7 s, a power of two for the FFT that shapes the noise. */
const LOOP = 1 << 17

/** Per context, each take made once: alone, and with squeaks laid over it. */
const made = new WeakMap<BaseAudioContext, Map<SoundTake, Map<SqueakRecipe | null, AudioBuffer>>>()

function cacheOf(ctx: BaseAudioContext, take: SoundTake): Map<SqueakRecipe | null, AudioBuffer> {
	let byTake = made.get(ctx)
	if (!byTake) made.set(ctx, (byTake = new Map<SoundTake, Map<SqueakRecipe | null, AudioBuffer>>()))
	let cache = byTake.get(take)
	if (!cache) byTake.set(take, (cache = new Map<SqueakRecipe | null, AudioBuffer>()))
	return cache
}

/** The take's noise spectrum at `f` Hz, dB: straight lines between its points (on a scale of octaves). */
function spectrumAt(points: readonly number[], f: number): number {
	const x = Math.log2(f / NOISE_GRID.from) * NOISE_GRID.perOctave
	if (x < 0) return -120 // nothing under the grid: a rumble no speaker plays
	const i = Math.floor(x)
	if (i >= points.length - 1) return points[points.length - 1]
	return points[i] + (points[i + 1] - points[i]) * (x - i)
}

/** Scales `d` to the RMS `to`; returns the factor. */
function normalise(d: Float64Array, to: number): number {
	let s = 0
	for (const v of d) s += v * v
	const k = s > 0 ? to / Math.sqrt(s / d.length) : 0
	for (let i = 0; i < d.length; i++) d[i] *= k
	return k
}

/**
 * Noise of the take's spectrum, `LOOP` long and seamless: random phases under the measured levels, transformed back.
 * In three parts: what runs even (the noise under `split` Hz), what pulses (the noise over it and the rings), and,
 * for a take with `bursts`, the noise and rings of their band once more, on the same scale, for the bursts to be made of.
 */
function shapedNoise(
	take: SoundTake,
	rate: number,
	split: number,
	rnd: () => number,
): [Float64Array, Float64Array, Float64Array | null] {
	const { bursts } = take
	const parts = (bursts ? [0, 1, 2] : [0, 1]).map(() => [new Float64Array(LOOP), new Float64Array(LOOP)])
	const put = (part: number, j: number, mag: number) => {
		const [re, im] = parts[part]
		const ph = rnd() * 2 * Math.PI
		re[j] += mag * Math.cos(ph)
		im[j] += mag * Math.sin(ph)
	}
	for (let j = 1; j < LOOP / 2; j++) {
		const f = (j * rate) / LOOP
		const power = Math.pow(10, spectrumAt(take.noise.spectrum, f) / 10)
		put(f < split ? 0 : 1, j, Math.sqrt(power))
		// The rings of steel over it, each a narrow peak (a resonance's shape)
		let ring = 0
		for (const [at, over, width] of take.rings) {
			const u = (2 * (f - at)) / width
			if (u > -40 && u < 40) ring += (Math.pow(10, over / 10) - 1) / (1 + u * u)
		}
		if (ring > 0) put(1, j, Math.sqrt(power * ring))
		if (bursts && f >= bursts.from && f <= bursts.to) put(2, j, Math.sqrt(power * (1 + ring)))
	}
	for (const [re, im] of parts) {
		for (let j = 1; j < LOOP / 2; j++) {
			re[LOOP - j] = re[j]
			im[LOOP - j] = -im[j]
		}
		fft(re, im, true)
	}
	return [parts[0][0], parts[1][0], parts[2]?.[0] ?? null]
}

/**
 * The level of the bursts (`SoundTake.bursts`) over the loop, 0 between them: at uneven times, about `rate` a second,
 * each a little stronger or weaker, rising in 3 ms and dying away over `decay` s; the last runs over into the start.
 */
function burstLevel(take: SoundTake, rate: number, rnd: () => number): Float64Array {
	const out = new Float64Array(LOOP)
	const bursts = take.bursts
	if (!bursts) return out
	const gap = rate / bursts.rate
	const rise = 0.003 * rate
	const span = Math.ceil(bursts.decay * rate * 6)
	for (let at = gap * rnd(); at < LOOP; at += gap * (0.3 + 1.4 * rnd())) {
		const peak = 0.5 + 0.5 * rnd()
		for (let i = 0; i < span; i++) {
			const g = i < rise ? i / rise : Math.exp(-(i - rise) / (bursts.decay * rate))
			out[(Math.floor(at) + i) % LOOP] += peak * g
		}
	}
	return out
}

/**
 * The beat (`SoundTake.beat`) as a level around 1: the measured shape of a pulse, over and over, each pulse a little
 * stronger or weaker than the last (smoothly, no step between them).
 */
function beatLevel(take: SoundTake, rate: number, rnd: () => number): Float64Array {
	const { shape } = take.beat
	const out = new Float64Array(LOOP)
	const beats = Math.max(1, Math.round((take.beat.rate * LOOP) / rate))
	const strength = Array.from({ length: beats }, () => 0.75 + 0.5 * rnd())
	for (let i = 0; i < LOOP; i++) {
		const x = (i * beats) / LOOP
		const b = Math.floor(x)
		const u = x - b
		const k = u * shape.length
		const j = Math.floor(k)
		const level = shape[j] + (shape[(j + 1) % shape.length] - shape[j]) * (k - j)
		const a = strength[b] + (strength[(b + 1) % beats] - strength[b]) * u
		out[i] = Math.max(0.05, 1 + (level - 1) * a)
	}
	return out
}

/**
 * The take as a buffer: a seamless loop, or for a take with an `env` the sound heard once; with `squeaks`, the
 * running gear's squeaks laid over the loop (`SoundRecipe.squeaks`: the loops on the move). Made once per context.
 */
export function takeBuffer(ctx: BaseAudioContext, take: SoundTake, squeaks: SqueakRecipe | null = null): AudioBuffer {
	const cache = cacheOf(ctx, take)
	const cached = cache.get(squeaks)
	if (cached) return cached
	const buf = samplesBuffer(ctx, takeSamples(take, ctx.sampleRate, squeaks))
	cache.set(squeaks, buf)
	return buf
}

/** A take made elsewhere (the shot worker) kept as `takeBuffer` would have made it, unless it did meanwhile. */
export function adoptTake(ctx: BaseAudioContext, take: SoundTake, samples: Float32Array) {
	const cache = cacheOf(ctx, take)
	if (!cache.has(null)) cache.set(null, samplesBuffer(ctx, samples))
}

function samplesBuffer(ctx: BaseAudioContext, samples: Float32Array): AudioBuffer {
	const buf = ctx.createBuffer(1, samples.length, ctx.sampleRate)
	buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
	return buf
}

/** The take's samples at `rate`: 20 to 35 ms of work on a fast machine, so the shot worker makes a battle's ahead. */
export function takeSamples(take: SoundTake, rate: number, squeaks: SqueakRecipe | null = null): Float32Array {
	let seed = 0
	for (const c of take.file) seed = (seed * 31 + c.charCodeAt(0)) | 0
	const rnd = mulberry32(seed)

	const [d, high, band] = shapedNoise(take, rate, take.beat.from, rnd)
	const beat = beatLevel(take, rate, rnd)
	for (let i = 0; i < LOOP; i++) d[i] += high[i] * beat[i]
	// The bursts over the measured noise, on its scale: the noise itself stays as measured
	const k = normalise(d, take.noise.level)
	if (band && take.bursts) {
		const level = burstLevel(take, rate, rnd)
		const a = k * Math.pow(10, take.bursts.gain / 20)
		for (let i = 0; i < LOOP; i++) d[i] += a * band[i] * level[i]
	}
	// Every multiple of the firing rate, the rate itself a little off so that it turns a whole number of times
	const turns = Math.max(1, Math.round((take.f0 * LOOP) / rate))
	take.harmonics.forEach((a, k) => {
		if (a <= 0) return
		const amp = a * take.level
		const w = (2 * Math.PI * turns * (k + 1)) / LOOP
		const ph = take.phases[k] ?? 0
		for (let i = 0; i < LOOP; i++) d[i] += amp * Math.cos(w * i + ph)
	})
	// The squeaks, measured apart: the steady lines they left in the loop's own measurement are out of its recipe
	if (squeaks) laySqueaks(d, rate, squeaks, take.level, rnd)

	return Float32Array.from(d)
}
