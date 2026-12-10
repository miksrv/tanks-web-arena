#!/usr/bin/env node
// The squeaks of the running gear found in the loops of a vehicle on the move (`cycle*` / `run*` in a folder of
// `sound-refs/`) and kept as numbers the game builds them from (`client/src/fx/squeakSound.ts`). Printed as a
// TypeScript module for `game/config/sounds/`; once there it is tuned by hand, so re-running the script loses that.
//
//   node scripts/squeak-recipe.mjs sound-refs/small-tanks SMALL_TANKS_SQUEAKS > game/config/sounds/smallTanksSqueaks.ts
//
// A squeak is a short whistle of steel on steel: a narrow line, 20 to 60 ms long, its pitch sliding a little, that
// stands well out of the noise around it in the spectrum (the ringing of the tracks, by contrast, is a line that
// never stops). Each squeak found is kept as a track: its pitch and its strength every `STEP` s, and how much wider
// its line is than a pure tone. Needs ffmpeg.

import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'

const RATE = 44100
/** Analysis window, samples: 23 ms, fine enough in time for a squeak, ~43 Hz between bins. */
const N = 1024
/** Samples between two windows: the track's step. */
const HOP = 128
/** Where squeaks are looked for, Hz: over the engine's own lines, under the hiss. */
const BAND = [800, 8000]
/** dB over the usual level of its frequency (and over the frame's own neighbourhood) for a line to be a squeak. */
const FOUND = 14
/** dB over the usual level a squeak's track is followed to before it starts and after it ends. */
const TAIL = 4
/** A squeak's shortest track, s. */
const SHORTEST = 0.015
/** Hz: the width at half power of a pure tone in the Hann window (1.44 bins). */
const PURE = (1.44 * RATE) / N

const [dir, name = 'SQUEAKS'] = process.argv.slice(2)
if (!dir) {
	console.error('usage: node scripts/squeak-recipe.mjs <folder> [EXPORT_NAME]')
	process.exit(1)
}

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

const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d
const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** The recording's spectrum, window by window: power of each bin, dB. */
function spectra(x) {
	const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
	const out = []
	for (let s = 0; s + N <= x.length; s += HOP) {
		const re = new Float64Array(N)
		const im = new Float64Array(N)
		for (let i = 0; i < N; i++) re[i] = x[s + i] * win[i]
		fft(re, im)
		out.push(Float64Array.from({ length: N / 2 }, (_, k) => 10 * Math.log10(re[k] ** 2 + im[k] ** 2 + 1e-20)))
	}
	return out
}

/** The bin of the strongest point within `reach` bins of `k` in frame `fr`, and that point's precise frequency. */
function peakNear(fr, k, reach) {
	let best = k
	for (let d = -reach; d <= reach; d++) if (fr[k + d] > fr[best]) best = k + d
	const [a, b, c] = [fr[best - 1], fr[best], fr[best + 1]]
	const off = (0.5 * (a - c)) / (a - 2 * b + c || 1)
	return { k: best, f: ((best + Math.max(-0.5, Math.min(0.5, off))) * RATE) / N, db: b }
}

/** Hz: the width at half power of the line at bin `k` of frame `fr`, beyond what the window alone gives a pure tone. */
function extraWidth(fr, k) {
	const half = fr[k] - 3
	let a = k
	let b = k
	while (a > 1 && fr[a - 1] > half) a--
	while (b < fr.length - 2 && fr[b + 1] > half) b++
	// Where the line crosses half power, between the bins either side
	const left = a - (fr[a] - half) / (fr[a] - fr[a - 1])
	const right = b + (fr[b] - half) / (fr[b] - fr[b + 1])
	const w = ((right - left) * RATE) / N
	return Math.sqrt(Math.max(0, w * w - PURE * PURE))
}

function squeaksOf(file) {
	const x = decode(file)
	const level = rms(x)
	const frames = spectra(x)
	const [lo, hi] = BAND.map((f) => Math.round((f * N) / RATE))
	const usual = Float64Array.from({ length: N / 2 }, (_, k) => median(frames.map((fr) => fr[k])))
	// The lines standing out: over the usual level of their frequency and over the frame's own neighbourhood
	const found = frames.map((fr) => {
		const out = []
		for (let k = lo; k < hi; k++) {
			if (fr[k] - usual[k] < FOUND) continue
			let top = true
			for (let d = -3; d <= 3 && top; d++) if (d && fr[k + d] > fr[k]) top = false
			if (!top) continue
			const around = []
			for (let d = 6; d <= 20; d++) around.push(fr[k - d], fr[k + d])
			if (fr[k] - median(around) >= FOUND) out.push(k)
		}
		return out
	})
	// Lines in neighbouring frames within two bins of each other are one squeak; each is followed back and on for
	// as long as it stands `TAIL` dB over the usual level
	const taken = frames.map(() => new Set())
	const tracks = []
	found.forEach((ks, t0) => {
		for (const k0 of ks) {
			if (taken[t0].has(k0)) continue
			const points = new Map()
			for (const dir of [-1, 1]) {
				let k = k0
				for (let t = t0; t >= 0 && t < frames.length; t += dir) {
					const p = peakNear(frames[t], k, t === t0 ? 0 : 2)
					// Faded into the noise, or into a squeak already kept
					if (p.db - usual[p.k] < TAIL || (t !== t0 && taken[t].has(p.k))) break
					points.set(t, p)
					for (let d = -2; d <= 2; d++) taken[t].add(p.k + d)
					k = p.k
				}
			}
			const ts = [...points.keys()].sort((a, b) => a - b)
			if ((ts.length * HOP) / RATE < SHORTEST) continue
			const strongest = ts.reduce((a, t) => (points.get(t).db > points.get(a).db ? t : a), ts[0])
			tracks.push({
				file: basename(file),
				// The middle of the first window
				at: round((ts[0] * HOP + N / 2) / RATE),
				freq: ts.map((t) => Math.round(points.get(t).f)),
				// A sine of amplitude A peaks at A·N/4 in the Hann window: kept as a share of the recording's RMS
				amp: ts.map((t) => round((4 * Math.pow(10, points.get(t).db / 20)) / N / level, 2)),
				width: Math.round(extraWidth(frames[strongest], points.get(strongest).k)),
			})
		}
	})
	return { tracks: tracks.sort((a, b) => a.at - b.at), seconds: x.length / RATE }
}

const files = readdirSync(dir)
	.filter((f) => /^(cycle|run)/i.test(f) && /\.(wav|aif+|flac|mp3|ogg|m4a)$/i.test(f))
	.sort()
if (!files.length) {
	console.error(`no cycle* or run* recordings in ${dir}`)
	process.exit(1)
}
const all = files.map((f) => squeaksOf(join(dir, f)))
const squeaks = all.flatMap((r) => r.tracks)
const seconds = all.reduce((a, r) => a + r.seconds, 0)
const recipe = { refs: basename(dir), step: round(HOP / RATE, 5), rate: round(squeaks.length / seconds, 2), squeaks }

const body = JSON.stringify(recipe, null, '\t')
	.replace(/"(\w+)":/g, '$1:')
	.replace(/\[\n\t+([-\d., \n\t]+?)\n\t+\]/g, (_, xs) => `[${xs.replace(/\s+/g, ' ').trim()}]`)
// A long set is over the lint's length for a file: numbers, not code
const long = body.length > 20000 ? '/* eslint-disable max-lines -- measured numbers, not code */\n' : ''
console.log(`${long}import type { SqueakRecipe } from './types'

// Made by \`scripts/squeak-recipe.mjs\` from \`${dir}\` (${new Date().toISOString().slice(0, 10)}): every squeak of the
// loops on the move measured and kept as numbers. Tune by hand from here on.
export const ${name}: SqueakRecipe = ${body}`)
