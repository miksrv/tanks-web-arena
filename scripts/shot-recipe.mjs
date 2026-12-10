#!/usr/bin/env node
// A folder of gun shots (`sound-refs/<set>/`, not in the repository) made into a recipe of numbers the game builds
// the same shots from (`client/src/fx/shotSound.ts`): no recording reaches the game. Printed as a TypeScript module
// for `game/config/sounds/`; once there it is tuned by hand, so re-running the script over it loses that tuning.
//
//   node scripts/shot-recipe.mjs sound-refs/Tank_Cannons CANNONS 'TCannon|katusha' > game/config/sounds/cannons.ts
//
// The third argument, when given, keeps only the files whose names match it, a regular expression (here: the cannons
// and the Katyusha, not the flamethrowers).
//
//   node scripts/shot-recipe.mjs sound-refs/Riccos RICOCHETS '' --tones > game/config/sounds/ricochets.ts
//
// `--cut`: the recording ends in a moment of silence and the first ms of what comes after it (an incoming shell's
// whistle cut off at the burst, `sound-refs/Trajectory`): it is kept only up to that silence (`CUT`), so the copy ends
// where the shell lands.
//
//   node scripts/shot-recipe.mjs sound-refs/Trajectory INCOMING '' --tones --cut > game/config/sounds/incoming.ts
//
// `--tones`: the shots also ring or whine (a ricochet: the shell whirring off, the plate ringing). Narrow lines
// standing out of the noise are followed as tones (`ShotTone`: pitch and level every `TONE_STEP` s), and the bands
// keep only the noise left without them (a tone's power is taken out of the band it falls in), so the copy adds them
// back as sines.
//
// A shot is a blow and a tail of noise, its high part dying faster than its low part: no engine, no tone. It is kept
// as the level of each band of a third of an octave (`SHOT_GRID.bands`) over time (`shotTimes`): every millisecond
// at first, where the blow is, then ever more seldom along the tail. A file named `…<n>mm…` is the shot of an n mm gun.
// Needs ffmpeg.

import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'

const RATE = 44100
/** The bands: must match `SHOT_GRID` in `game/config/sounds/types.ts`. */
const BANDS = { from: 31.5, perOctave: 3, count: 28 }
/** Where the level is kept, s: must match `shotTimes` in `game/config/sounds/types.ts`. */
const STEPS = [
	[0.02, 0.001],
	[0.1, 0.004],
	[0.5, 0.01],
	[Infinity, 0.04],
]
/** s of the start kept broadband, and the step it is kept at: must match `SHOT_HEAD` in `game/config/sounds/types.ts`. */
const HEAD = 0.1
const HEAD_STEP = 0.001
/** dB of full scale a band's level is not kept under. */
const FLOOR = -100

/** Tones: the analysis window, samples (46 ms, ~21.5 Hz between bins), and the step between two (`ShotTone.step`). */
const TONE_N = 2048
const TONE_HOP = 256
/** Where tones are looked for, Hz. */
const TONE_BAND = [150, 8000]
/** dB a line stands over its frame's neighbourhood to start a tone, and to go on with one. */
const TONE_FOUND = 12
const TONE_TAIL = 6
/** A tone's shortest track, s: shorter ones are part of the noise. */
const TONE_SHORTEST = 0.05
/** The noise left in a band is never taken under this share of the band's power by its tones. */
const TONE_KEEP = 0.05

/**
 * `--cut`: the last silence in the last `CUT.within` of a recording, `CUT.step` s frames under `CUT.under` dB for
 * `CUT.frames` running, is where it ends.
 */
const CUT = { within: 0.3, step: 0.005, under: -65, frames: 1 }

const args = process.argv.slice(2)
const tonesWanted = args.includes('--tones')
const cutWanted = args.includes('--cut')
const [dir, name = 'SHOTS', only = ''] = args.filter((a) => !a.startsWith('--'))
if (!dir) {
	console.error(
		'usage: node scripts/shot-recipe.mjs <folder> [EXPORT_NAME] [regular expression of the file names to keep] [--tones] [--cut]',
	)
	process.exit(1)
}

function shotTimes(length) {
	const out = []
	let t = 0
	for (const [until, step] of STEPS) {
		for (; t < Math.min(until, length) - 1e-9; t += step) out.push(Math.round(t * 1e4) / 1e4)
	}
	out.push(Math.round(length * 1e4) / 1e4)
	return out
}

function decode(file) {
	const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], {
		maxBuffer: 1 << 28,
	})
	if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`)
	const b = r.stdout
	return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

/** In-place radix-2 FFT (`inverse`: unscaled inverse transform). */
function fft(re, im, inverse = false) {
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
	const sign = inverse ? 1 : -1
	for (let len = 2; len <= n; len <<= 1) {
		const a = (sign * 2 * Math.PI) / len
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

/**
 * The share of band `b` at `f` Hz, by amplitude: a band holds its centre fully and hands over to its neighbour along
 * a quarter of a cosine (in octaves) up to the next centre, so the powers of all bands add up to 1 at every frequency.
 * The lowest band takes everything under it, the highest everything over it. Must match `bandShare` in
 * `client/src/fx/shotSound.ts`.
 */
function bandShare(b, f) {
	if (f <= 0) return b === 0 ? 1 : 0
	const x = Math.log2(f / BANDS.from) * BANDS.perOctave
	if (x <= 0) return b === 0 ? 1 : 0
	if (x >= BANDS.count - 1) return b === BANDS.count - 1 ? 1 : 0
	const i = Math.floor(x)
	const u = x - i
	if (b === i) return Math.cos((u * Math.PI) / 2)
	if (b === i + 1) return Math.sin((u * Math.PI) / 2)
	return 0
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/**
 * The tones of a recording: narrow lines standing `TONE_FOUND` dB over their frame's neighbourhood (6–20 bins either
 * side), followed frame by frame (within 3 bins) for as long as they stand `TONE_TAIL` dB over it. Per tone: where it
 * starts (the middle of its first window), s, and its pitch, Hz, and level, dB of full scale (a sine's amplitude: it
 * peaks at A·N/4 in the Hann window), every `TONE_HOP` samples.
 */
function tonesOf(x) {
	const N = TONE_N
	const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
	const frames = []
	for (let s = 0; s + N <= x.length; s += TONE_HOP) {
		const re = new Float64Array(N)
		const im = new Float64Array(N)
		for (let i = 0; i < N; i++) re[i] = x[s + i] * win[i]
		fft(re, im)
		frames.push(Float64Array.from({ length: N / 2 }, (_, k) => 10 * Math.log10(re[k] ** 2 + im[k] ** 2 + 1e-20)))
	}
	const [lo, hi] = TONE_BAND.map((f) => Math.round((f * N) / RATE))
	const over = (fr, k) => {
		const around = []
		for (let d = 6; d <= 20; d++) around.push(fr[k - d] ?? fr[k], fr[k + d] ?? fr[k])
		return fr[k] - median(around)
	}
	const peak = (fr, k, reach) => {
		let best = k
		for (let d = -reach; d <= reach; d++) if (fr[k + d] > fr[best]) best = k + d
		const [a, b, c] = [fr[best - 1], fr[best], fr[best + 1]]
		const off = Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / (a - 2 * b + c || 1)))
		// The top of the line between the bins
		return { k: best, f: ((best + off) * RATE) / N, db: b - 0.25 * (a - c) * off }
	}
	const taken = frames.map(() => new Set())
	const found = []
	frames.forEach((fr, t0) => {
		for (let k0 = lo; k0 < hi; k0++) {
			if (taken[t0].has(k0)) continue
			let top = true
			for (let d = -3; d <= 3 && top; d++) if (d && fr[k0 + d] > fr[k0]) top = false
			if (!top || over(fr, k0) < TONE_FOUND) continue
			const points = new Map()
			for (const dir of [-1, 1]) {
				let k = k0
				for (let t = t0; t >= 0 && t < frames.length; t += dir) {
					const p = peak(frames[t], k, t === t0 ? 0 : 3)
					if (over(frames[t], p.k) < TONE_TAIL || (t !== t0 && taken[t].has(p.k))) break
					points.set(t, p)
					k = p.k
				}
			}
			const ts = [...points.keys()].sort((a, b) => a - b)
			for (const t of ts) for (let d = -3; d <= 3; d++) taken[t].add(points.get(t).k + d)
			if ((ts.length * TONE_HOP) / RATE < TONE_SHORTEST) continue
			found.push({
				at: Math.round(((ts[0] * TONE_HOP + N / 2) / RATE) * 1e4) / 1e4,
				freq: ts.map((t) => Math.round(points.get(t).f)),
				level: ts.map((t) => Math.round(20 * Math.log10((4 * Math.pow(10, points.get(t).db / 20)) / N))),
			})
		}
	})
	return found.sort((a, b) => a.at - b.at)
}

/** The power of `tones` at `t` s in band `b` (by `bandShare`), as a sine's: A² / 2. */
function tonePower(tones, b, t) {
	let p = 0
	for (const tone of tones) {
		const u = (t - tone.at) / (TONE_HOP / RATE)
		if (u < 0 || u > tone.freq.length - 1) continue
		const i = Math.min(tone.freq.length - 2, Math.floor(u))
		const w = u - i
		const f = tone.freq[i] + (tone.freq[i + 1] - tone.freq[i]) * w || tone.freq[0]
		const db = tone.level[i] + (tone.level[i + 1] - tone.level[i]) * w || tone.level[0]
		p += (Math.pow(10, db / 20) ** 2 / 2) * bandShare(b, f) ** 2
	}
	return p
}

/** `x` up to the start of its last silence (`CUT`); the whole of it when it has none. */
function cutAtSilence(x) {
	const step = Math.round(CUT.step * RATE)
	const from = Math.floor((x.length * (1 - CUT.within)) / step)
	let quiet = 0
	let end = x.length
	for (let f = from; (f + 1) * step <= x.length; f++) {
		let s = 0
		for (let i = f * step; i < (f + 1) * step; i++) s += x[i] * x[i]
		if (10 * Math.log10(s / step + 1e-20) < CUT.under) {
			if (++quiet === CUT.frames) end = (f - CUT.frames + 1) * step
		} else quiet = 0
	}
	return x.subarray(0, end)
}

function measure(file) {
	const whole = decode(file)
	const x = cutWanted ? cutAtSilence(whole) : whole
	const length = x.length / RATE
	let n = 1
	while (n < x.length) n <<= 1
	const re = new Float64Array(n)
	const im = new Float64Array(n)
	re.set(x)
	fft(re, im)
	const times = shotTimes(length)
	const tones = tonesWanted ? tonesOf(x) : null
	const env = []
	for (let b = 0; b < BANDS.count; b++) {
		// The recording's own band, the way the game splits its noise
		const br = new Float64Array(n)
		const bi = new Float64Array(n)
		for (let j = 0; j <= n / 2; j++) {
			const w = bandShare(b, (j * RATE) / n)
			if (!w) continue
			br[j] = re[j] * w
			bi[j] = im[j] * w
			if (j && j < n / 2) {
				br[n - j] = re[n - j] * w
				bi[n - j] = im[n - j] * w
			}
		}
		fft(br, bi, true)
		const centre = BANDS.from * Math.pow(2, b / BANDS.perOctave)
		// Its level at each point: the RMS over the point's own step, and over two of the band's periods at least
		// (shorter, it would follow the wave itself)
		env.push(
			times.map((t, k) => {
				// Must match `window` in `client/src/fx/shotSound.ts`
				const step = Math.max(times[k + 1] - t || 0, t - (times[k - 1] ?? t), 2 / centre)
				const a = Math.max(0, Math.round((t - step / 2) * RATE))
				const z = Math.min(x.length, Math.round((t + step / 2) * RATE))
				let s = 0
				for (let i = a; i < z; i++) s += (br[i] / n) ** 2
				let power = z > a ? s / (z - a) : 0
				// The noise without the tones: what is left of the band's power once theirs is taken out
				if (tones) power = Math.max(power * TONE_KEEP, power - tonePower(tones, b, t))
				const level = Math.sqrt(power)
				return level > 0 ? Math.max(FLOOR, Math.round(20 * Math.log10(level))) : FLOOR
			}),
		)
	}
	// The first moments, broadband, every `HEAD_STEP` s: when the blow starts and how it rises, finer than the bands
	// can follow (split into bands, a blow spreads before its own start)
	const step = Math.round(HEAD_STEP * RATE)
	const head = []
	for (let i = 0; i + step <= Math.min(x.length, HEAD * RATE); i += step) {
		let s = 0
		for (let j = i; j < i + step; j++) s += x[j] * x[j]
		head.push(s > 0 ? Math.max(FLOOR, Math.round(20 * Math.log10(Math.sqrt(s / step)))) : FLOOR)
	}
	// Most recordings are cut off at full scale (flat runs of up to 10 ms in the blow): the copy is cut at the same
	let ceiling = 0
	let sum = 0
	for (const v of x) {
		ceiling = Math.max(ceiling, Math.abs(v))
		sum += v * v
	}
	// The whole shot's loudness: the copy is brought to it (its bands added up come out a little too loud)
	const rms = Math.round(10 * Math.log10(sum / x.length) * 10) / 10
	const mm = /(\d+)\s*mm/i.exec(basename(file))
	return {
		file: basename(file),
		caliber: mm ? Number(mm[1]) : null,
		length: Math.round(length * 1e4) / 1e4,
		ceiling: Math.round(ceiling * 1e3) / 1e3,
		rms,
		head,
		env,
		...(tones && { tones: { step: Math.round((TONE_HOP / RATE) * 1e6) / 1e6, lines: tones } }),
	}
}

const shots = readdirSync(dir)
	.filter((f) => /\.(wav|aif+|flac|mp3|ogg|m4a)$/i.test(f) && new RegExp(only, 'i').test(f))
	.map((f) => measure(join(dir, f)))
	.sort((a, b) => (a.caliber ?? Infinity) - (b.caliber ?? Infinity) || a.file.localeCompare(b.file))

const body = JSON.stringify({ refs: basename(dir), shots }, null, '\t')
	.replace(/"(\w+)":/g, '$1:')
	.replace(/\[\n\t+([-\d., \n\t]+?)\n\t+\]/g, (_, xs) => `[${xs.replace(/\s+/g, ' ').trim()}]`)
// A long set is over the lint's length for a file: numbers, not code
const long = body.length > 20000 ? '/* eslint-disable max-lines -- measured numbers, not code */\n' : ''
console.log(`${long}import type { ShotRecipe } from './types'

// Made by \`scripts/shot-recipe.mjs\` from \`${dir}\` (${new Date().toISOString().slice(0, 10)}): every shot measured and
// kept as numbers, the level of each band (\`SHOT_GRID\`) over time (\`shotTimes\`), dB of full scale${tonesWanted ? ', and\n// the tones it rings or whines with (`tones`): the bands keep the noise without them' : ''}. Tune by hand from here on.
export const ${name}: ShotRecipe = ${body}`)
