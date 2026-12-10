#!/usr/bin/env node
// A folder of reference recordings (`sound-refs/<set>/`, not in the repository) made into a recipe of numbers the
// game builds the same sounds from: no recording reaches the game. The recipe is printed as a TypeScript module
// for `game/config/sounds/`; once there it is tuned by hand, so re-running the script over it loses that tuning.
//
//   node scripts/sound-recipe.mjs sound-refs/Medium MEDIUM --move > game/config/sounds/move/medium.ts
//
// `--move`: a set of a vehicle's movement, for `game/config/sounds/move/` (its types are a folder up).
// A file's name says what it is: `cycle*` (or `run*`, `circle*`: driving round) the loop of a vehicle on the move,
// `ideal*` (or `idle*`) the loop of one standing still, after a prefix of its own if it has one (`T35_ideal.wav`);
// any other (a start, a stop: the game plays only the loops) is skipped. Every variant of a kind is kept.
// `--only <regular expression>` keeps the files whose names match it (one vehicle of a folder that holds two):
//
//   node scripts/sound-recipe.mjs sound-refs/Big BIG --move --only '^cycle|^ideal' > game/config/sounds/move/big.ts
// Needs ffmpeg (it decodes whatever the recording is in).
//
// What is measured of each recording (all of the loop):
// - `level`: its RMS (1 = full scale);
// - `f0`: the engine's firing rate, the note its harmonics are multiples of (searched in `--f0 lo-hi`, Hz);
// - `harmonics` and `phases`: the amplitude of each multiple of `f0`, as a share of `level` (0 where the noise hides
//   it), and its phase, rad (together they are the shape of the engine's beat);
// - `noise`: what is left once the harmonics are taken out (the noise of the engine and the running gear): its RMS
//   and its spectrum, dB under its loudest point, every 1/48 octave from 20 Hz (`NOISE_GRID`): fine enough to keep
//   the narrow peaks of ringing steel and the gaps between the engine's harmonics;
// - `rings`: the narrow lines of ringing steel standing out of that noise (frequency, height over it in dB, width);
// - `beat`: how the noise above `BEAT_FROM` Hz and the rings pulse (the engine's firings, the links turning): its
//   rate, Hz, and the shape of one pulse (its level over a period, as a share of the mean); under it the noise runs
//   even.

import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'

const RATE = 44100
/** Where the noise spectrum is read: must match `NOISE_GRID` in `game/config/sounds/types.ts`. */
const GRID = { from: 20, perOctave: 48, to: 16000 }
const POINTS = Array.from(
	{ length: Math.floor(Math.log2(GRID.to / GRID.from) * GRID.perOctave) + 1 },
	(_, i) => GRID.from * Math.pow(2, i / GRID.perOctave),
)
/** dB under the loudest point that the spectrum is cut off at. */
const FLOOR = -70
const FRAME = 0.05

const [dir, name = 'RECIPE', ...rest] = process.argv.slice(2)
if (!dir) {
	console.error('usage: node scripts/sound-recipe.mjs <folder> [EXPORT_NAME] [--f0 18-30] [--only regex]')
	process.exit(1)
}
const f0Arg = rest[rest.indexOf('--f0') + 1]
const only = new RegExp(rest.includes('--only') ? rest[rest.indexOf('--only') + 1] : '', 'i')
const [F0_LO, F0_HI] = rest.includes('--f0') ? f0Arg.split('-').map(Number) : [18, 30]

const KINDS = [
	['run', /^(\w+_)?(cycle|run|circle)/i],
	['idle', /^(\w+_)?(ideal|idle)/i],
]

function decode(file) {
	const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], {
		maxBuffer: 1 << 28,
	})
	if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`)
	const b = r.stdout
	return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

/** In-place radix-2 FFT of `re`/`im` (length a power of two). */
function fft(re, im) {
	const n = re.length
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1
		for (; j & bit; bit >>= 1) j ^= bit
		j ^= bit
		if (i < j) {
			;[re[i], re[j]] = [re[j], re[i]]
			;[im[i], im[j]] = [im[j], im[i]]
		}
	}
	for (let len = 2; len <= n; len <<= 1) {
		const a = (-2 * Math.PI) / len
		const wr = Math.cos(a)
		const wi = Math.sin(a)
		for (let i = 0; i < n; i += len) {
			let cr = 1
			let ci = 0
			for (let k = 0; k < len / 2; k++) {
				const p = i + k
				const q = p + len / 2
				const tr = re[q] * cr - im[q] * ci
				const ti = re[q] * ci + im[q] * cr
				re[q] = re[p] - tr
				im[q] = im[p] - ti
				re[p] += tr
				im[p] += ti
				const nr = cr * wr - ci * wi
				ci = cr * wi + ci * wr
				cr = nr
			}
		}
	}
}

const pow2 = (n) => 1 << Math.ceil(Math.log2(n))
const hann = (i, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)
const round = (v, d = 3) => Number(v.toFixed(d))

/** Amplitude spectrum of the whole of `x` (Hann window, zero-padded to 4× for finer peaks): a sine of amplitude A reads A. */
function amplitudes(x) {
	const n = pow2(x.length) * 4
	const re = new Float64Array(n)
	const im = new Float64Array(n)
	let wsum = 0
	for (let i = 0; i < x.length; i++) {
		const w = hann(i, x.length)
		re[i] = x[i] * w
		wsum += w
	}
	fft(re, im)
	const mag = new Float64Array(n / 2)
	for (let i = 0; i < n / 2; i++) mag[i] = (2 * Math.hypot(re[i], im[i])) / wsum
	return { mag, df: RATE / n }
}

/** Welch power spectral density (one-sided, power per Hz). */
function psd(x, size = 4096) {
	const out = new Float64Array(size / 2)
	let u = 0
	for (let i = 0; i < size; i++) u += hann(i, size) ** 2
	let count = 0
	for (let s = 0; s + size <= x.length; s += size / 2, count++) {
		const re = new Float64Array(size)
		const im = new Float64Array(size)
		for (let i = 0; i < size; i++) re[i] = x[s + i] * hann(i, size)
		fft(re, im)
		for (let i = 0; i < size / 2; i++) out[i] += (2 * (re[i] ** 2 + im[i] ** 2)) / (RATE * u)
	}
	for (let i = 0; i < out.length; i++) out[i] /= Math.max(1, count)
	return { p: out, df: RATE / size }
}

const peakNear = (mag, df, f, half) => {
	let m = 0
	for (let i = Math.max(0, Math.round((f - half) / df)); i <= Math.round((f + half) / df); i++)
		m = Math.max(m, mag[i] ?? 0)
	return m
}

/**
 * The firing rate: the comb of multiples (up to 500 Hz) whose teeth stand, on average, highest above the spectrum
 * around them (a comb of half the rate puts every other tooth in a gap, and scores less).
 */
function findF0({ mag, df }) {
	const w = Math.round(8 / df)
	const top = Math.round(520 / df)
	const prom = new Float64Array(top)
	for (let i = 0; i < top; i++) {
		let s = 0
		for (let j = Math.max(0, i - w); j <= i + w; j++) s += mag[j]
		prom[i] = Math.max(0, mag[i] - s / (2 * w + 1))
	}
	let best = [0, F0_LO]
	for (let c = F0_LO; c <= F0_HI; c += 0.01) {
		let s = 0
		let k = 1
		for (; k * c < 500; k++) s += peakNear(prom, df, k * c, 0.5)
		s /= k - 1
		if (s > best[0]) best = [s, c]
	}
	return best[1]
}

/** The complex amplitude of a sine at `f` Hz in `x`: one of amplitude A and phase φ (A·cos(ωi + φ)) reads A·e^{iφ}. */
function project(x, f) {
	const w = (2 * Math.PI * f) / RATE
	const cw = Math.cos(w)
	const sw = Math.sin(w)
	let c = 1
	let s = 0
	let re = 0
	let im = 0
	for (const v of x) {
		re += v * c
		im -= v * s
		const n = c * cw - s * sw
		s = c * sw + s * cw
		c = n
	}
	return [(2 * re) / x.length, (2 * im) / x.length]
}

/** Ring: a line must stand this far over the noise around it (the median of `RING_AROUND` Hz), dB. */
const RING_OVER = 4
const RING_AROUND = 160
const RING_BAND = [300, 9000]
const RINGS = 32

/**
 * The narrow lines of ringing steel in a noise spectrum `p`: each as its frequency, Hz, how far it stands over the
 * noise around it, dB, and its width at half its height, Hz. Returned with `p` cleared of them (the line's bins set
 * to the noise around), so that the smoother spectrum does not hold them twice.
 */
function findRings(p, df) {
	const n = Math.round(RING_AROUND / df / 2)
	const db = Array.from(p, (v) => 10 * Math.log10(v + 1e-20))
	const base = db.map((_, i) => {
		const w = db.slice(Math.max(0, i - n), i + n + 1).sort((a, b) => a - b)
		return w[Math.floor(w.length / 2)]
	})
	const found = []
	for (let i = 1; i < db.length - 1; i++) {
		const f = i * df
		const over = db[i] - base[i]
		if (f < RING_BAND[0] || f > RING_BAND[1] || over < RING_OVER || db[i] < db[i - 1] || db[i] < db[i + 1]) continue
		// Its width where it falls to half its height over the noise
		let a = i
		let b = i
		while (a > 0 && db[a - 1] - base[a - 1] > over - 3) a--
		while (b < db.length - 1 && db[b + 1] - base[b + 1] > over - 3) b++
		found.push({ i, a, b, over })
	}
	// The strongest first; a lesser top inside a line already kept is a ripple of that line
	found.sort((x, y) => y.over - x.over)
	const kept = []
	for (const r of found) if (kept.length < RINGS && !kept.some((k) => r.i >= k.a && r.i <= k.b)) kept.push(r)
	kept.sort((x, y) => x.i - y.i)
	const clean = Float64Array.from(p)
	for (const r of kept) for (let j = r.a; j <= r.b; j++) clean[j] = Math.pow(10, base[j] / 10)
	return {
		rings: kept.map((r) => [Math.round(r.i * df), round(r.over, 1), round(Math.max(1, (r.b - r.a + 1) * df), 1)]),
		p: clean,
	}
}

/** Level every 50 ms. */
function frames(x) {
	const n = Math.round(FRAME * RATE)
	const out = []
	for (let i = 0; i + n <= x.length; i += n) out.push(rms(x.subarray(i, i + n)))
	return out
}

/** Hz: the noise above it beats with the track links, under it (the engine's own noise) it runs even. */
const BEAT_FROM = 700
/** Hz: the band the beat is read in, where it stands out most (the engine's firings, the links turning). */
const BEAT_BAND = [1500, 6000]
/** Points of the beat's shape over one period. */
const BEAT_SHAPE = 16

/**
 * How the noise pulses: the strongest rate of its level between 3 and 60 Hz (read over `BEAT_BAND`), and the
 * shape of one pulse, its level over a period as a share of the mean (the recording laid over itself period by
 * period): a swell that rises and falls is a turning, a sharp rise and a long fall a blow.
 */
function beat(x) {
	const n = pow2(x.length)
	const re = new Float64Array(n)
	const im = new Float64Array(n)
	re.set(x)
	fft(re, im)
	for (let i = 0; i < n; i++) {
		const f = (Math.min(i, n - i) * RATE) / n
		if (f < BEAT_BAND[0] || f > BEAT_BAND[1]) re[i] = im[i] = 0
	}
	// The inverse: conjugate, forward, conjugate, divide
	for (let i = 0; i < n; i++) im[i] = -im[i]
	fft(re, im)
	const band = Array.from({ length: x.length }, (_, i) => re[i] / n)
	const step = Math.round(RATE / 1000)
	const envRate = RATE / step
	const env = []
	const smooth = step * 3
	for (let i = 0; i + smooth <= band.length; i += step) {
		let s = 0
		for (let j = 0; j < smooth; j++) s += band[i + j] ** 2
		env.push(Math.sqrt(s / smooth))
	}
	// Its slow rise and fall (a start, a stop) taken out: only the pulses are left, around 1
	const trend = Math.round(envRate * 0.25)
	const level = env.map((_, i) => {
		const a = Math.max(0, i - trend)
		const b = Math.min(env.length, i + trend + 1)
		let s = 0
		for (let j = a; j < b; j++) s += env[j]
		return s / (b - a)
	})
	for (let i = 0; i < env.length; i++) env[i] /= level[i] || 1
	const mean = env.reduce((a, b) => a + b, 0) / env.length
	const m = pow2(env.length) * 4
	const er = new Float64Array(m)
	const ei = new Float64Array(m)
	env.forEach((v, i) => (er[i] = (v - mean) * hann(i, env.length)))
	fft(er, ei)
	let best = [0, 0]
	for (let i = 0; i < m / 2; i++) {
		const f = (i * envRate) / m
		const a = Math.hypot(er[i], ei[i])
		if (f >= 3 && f <= 60 && a > best[0]) best = [a, f]
	}
	// The level laid over itself period by period; the rate pinned down as the one that gives the clearest shape
	const fold = (rate) => {
		const sum = new Float64Array(BEAT_SHAPE)
		const count = new Float64Array(BEAT_SHAPE)
		env.forEach((v, i) => {
			const k = Math.floor((((i * rate) / envRate) % 1) * BEAT_SHAPE)
			sum[k] += v
			count[k]++
		})
		const shape = Array.from(sum, (v, k) => (count[k] ? v / count[k] / mean : 1))
		const spread = Math.sqrt(shape.reduce((a, v) => a + (v - 1) ** 2, 0) / BEAT_SHAPE)
		return { shape, spread }
	}
	let rate = best[1]
	let clearest = -1
	for (let r = best[1] - 0.4; r <= best[1] + 0.4; r += 0.01) {
		const { spread } = fold(r)
		if (spread > clearest) [clearest, rate] = [spread, r]
	}
	return { from: BEAT_FROM, rate: round(rate, 2), shape: fold(rate).shape.map((v) => round(v, 2)) }
}

function measure(file) {
	const x = decode(file)
	const levels = frames(x)
	const span = x.subarray(0, Math.round(levels.length * FRAME * RATE))
	const level = rms(span)
	// The note: found on the whole recording, the longer the finer, then pinned down by the three strongest multiples
	let f0 = findF0(amplitudes(x))
	const strongest = []
	for (let k = 1; k * f0 < 600; k++) strongest.push([Math.hypot(...project(span, k * f0)), k])
	const lead = strongest
		.sort((a, b) => b[0] - a[0])
		.slice(0, 3)
		.map(([, k]) => k)
	let best = -1
	const coarse = f0
	for (let f = coarse - 0.3; f <= coarse + 0.3; f += 0.004) {
		const e = lead.reduce((s, k) => s + Math.hypot(...project(span, k * f)), 0)
		if (e > best) [best, f0] = [e, f]
	}
	// Each multiple as amplitude and phase; one that does not stand out of the noise between the multiples is noise
	const between = []
	for (let k = 1; (k + 0.5) * f0 < 1200; k++) between.push(Math.hypot(...project(span, (k + 0.5) * f0)))
	between.sort((a, b) => a - b)
	const floor = between[Math.floor(between.length / 2)] ?? 0
	const harmonics = []
	const phases = []
	const residual = Float64Array.from(span)
	for (let k = 1; k * f0 < 1200; k++) {
		const [re, im] = project(span, k * f0)
		const a = Math.hypot(re, im)
		if (a <= 3 * floor) {
			harmonics.push(0)
			phases.push(0)
			continue
		}
		const ph = Math.atan2(im, re)
		harmonics.push(round(a / level))
		phases.push(round(ph, 2))
		const w = (2 * Math.PI * k * f0) / RATE
		for (let i = 0; i < residual.length; i++) residual[i] -= a * Math.cos(w * i + ph)
	}
	while (harmonics.length && harmonics[harmonics.length - 1] === 0) {
		harmonics.pop()
		phases.pop()
	}
	// The noise is what is left once the harmonics are taken out
	// The finest the recording allows (a few averaged windows): ~3 Hz on a loop of 2 s, ~11 Hz on a short start
	const size = Math.min(16384, Math.max(2048, 1 << Math.floor(Math.log2(residual.length / 3))))
	const { p: raw, df } = psd(residual, size)
	const { rings, p } = findRings(raw, df)
	const half = Math.pow(2, 1 / (2 * GRID.perOctave))
	const points = POINTS.map((f) => {
		let s = 0
		let c = 0
		for (let i = Math.ceil(f / half / df); i <= Math.floor((f * half) / df); i++) {
			s += p[i] ?? 0
			c++
		}
		if (c) return s / c
		// Narrower than the analysis can see: between its two neighbouring bins
		const i = Math.floor(f / df)
		return (p[i] ?? 0) + ((p[i + 1] ?? 0) - (p[i] ?? 0)) * (f / df - i)
	})
	const top = Math.max(...points)
	const recipe = {
		file: basename(file),
		level: round(level),
		f0: round(f0, 2),
		harmonics,
		phases,
		noise: {
			level: round(rms(residual)),
			spectrum: points.map((b) => (b > 0 ? Math.max(FLOOR, Math.round(10 * Math.log10(b / top))) : FLOOR)),
		},
		rings,
		beat: beat(residual),
	}
	return recipe
}

const recipe = { refs: basename(dir), run: [], idle: [] }
for (const f of readdirSync(dir).sort()) {
	if (!/\.(wav|aif+|flac|mp3|ogg|m4a)$/i.test(f) || !only.test(f)) continue
	const kind = KINDS.find(([, re]) => re.test(f))?.[0]
	if (!kind) {
		console.error(`skipped ${f}: its name says neither cycle nor ideal (the game plays only the loops)`)
		continue
	}
	recipe[kind].push(measure(join(dir, f)))
}

const body = JSON.stringify(recipe, null, '\t')
	.replace(/"(\w+)":/g, '$1:')
	.replace(/\[\n\t+([-\d., \n\t]+?)\n\t+\]/g, (_, xs) => `[${xs.replace(/\s+/g, ' ').trim()}]`)
// A long set is over the lint's length for a file: numbers, not code
const long = body.length > 20000 ? '/* eslint-disable max-lines -- measured numbers, not code */\n' : ''
const types = rest.includes('--move') ? '../types' : './types'
console.log(`${long}import type { SoundRecipe } from '${types}'

// Made by \`scripts/sound-recipe.mjs\` from \`${dir}\` (${new Date().toISOString().slice(0, 10)}): every recording measured
// and kept as numbers. Tune by hand from here on.
export const ${name}: SoundRecipe = ${body}`)
