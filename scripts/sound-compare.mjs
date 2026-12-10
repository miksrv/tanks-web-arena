#!/usr/bin/env node
// The recordings of a set beside their copies, in numbers: every file found in both folders (the copies as
// `scripts/sound-render.mjs` writes them), measured on its steady middle. What to look for: `scripts/sound-recipes.md`.
//
//   node scripts/sound-compare.mjs sound-refs/small-tanks /tmp/copies
//
// Per file, recording then copy:
// - `rms` and the level of four bands (dB under the whole): the background; within ~0.5 dB of the recording, or
//   what the user liked has changed;
// - `pulse`: how much the envelope of a band (2 ms frames) moves at 2-6, 6-12, 12-20 and 20-40 Hz, dB: irregular
//   events (squeaks, knocks, rattle) show here and not in the levels.
// Needs ffmpeg.

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const RATE = 48000
const BANDS = [
	[60, 300],
	[300, 1000],
	[1000, 3000],
	[3000, 8000],
]
/** Where the pulsing is read: the engine's knocks, the running gear, the squeaks. */
const PULSE_BANDS = [
	[100, 700],
	[700, 1500],
	[1500, 3000],
	[3000, 6000],
]
const RATES = [
	[2, 6],
	[6, 12],
	[12, 20],
	[20, 40],
]

const [refs, copies] = process.argv.slice(2)
if (!refs || !copies) {
	console.error('usage: node scripts/sound-compare.mjs <recordings folder> <copies folder>')
	process.exit(1)
}

function decode(file) {
	const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f64le', '-ac', '1', '-ar', String(RATE), '-'], {
		maxBuffer: 1 << 28,
	})
	if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`)
	const b = r.stdout
	return new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

const rms = (x) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)
const db = (v) => (20 * Math.log10(v)).toFixed(1)

/** A band-pass: two passes of a second-order section between `lo` and `hi` Hz. */
function band(x, lo, hi) {
	const f0 = Math.sqrt(lo * hi)
	const w = (2 * Math.PI * f0) / RATE
	const al = Math.sin(w) / ((2 * f0) / (hi - lo))
	const [a0, a1, a2] = [1 + al, -2 * Math.cos(w), 1 - al]
	let y = x
	for (let pass = 0; pass < 2; pass++) {
		const o = new Float64Array(y.length)
		let [x1, x2, y1, y2] = [0, 0, 0, 0]
		for (let i = 0; i < y.length; i++) {
			const v = (al * y[i] - al * x2 - a1 * y1 - a2 * y2) / a0
			;[x2, x1, y2, y1] = [x1, y[i], y1, v]
			o[i] = v
		}
		y = o
	}
	return y
}

/** dB of the envelope's movement at each of `RATES`, the envelope taken in 2 ms frames, as a share of its mean. */
function pulse(x) {
	const step = RATE / 1000
	const env = []
	for (let i = 0; i + 2 * step <= x.length; i += step) {
		let s = 0
		for (let j = 0; j < 2 * step; j++) s += x[i + j] ** 2
		env.push(Math.sqrt(s / (2 * step)))
	}
	const mean = env.reduce((a, v) => a + v, 0) / env.length
	const e = env.map((v) => v / mean - 1)
	return RATES.map(([a, b]) => {
		let p = 0
		for (let f = a; f < b; f += 0.5) {
			let re = 0
			let im = 0
			for (let i = 0; i < e.length; i++) {
				const ph = (2 * Math.PI * f * i) / 1000
				re += e[i] * Math.cos(ph)
				im -= e[i] * Math.sin(ph)
			}
			p += re * re + im * im
		}
		return (10 * Math.log10(p / e.length / ((b - a) * 2))).toFixed(1)
	})
}

function measure(file) {
	const all = decode(file)
	// The steady middle, at most 2.6 s (the pulse's transform is slow)
	const x = all.subarray(Math.floor(all.length * 0.1), Math.floor(all.length * 0.9)).slice(0, RATE * 2.6)
	const whole = rms(x)
	return {
		rms: whole.toFixed(3),
		bands: BANDS.map(([a, b]) => db(rms(band(x, a, b)) / whole)).join(' '),
		pulse: PULSE_BANDS.map(([a, b]) => `${a}-${b}: ${pulse(band(x, a, b)).join(' ')}`).join(' | '),
	}
}

console.log(`bands dB: ${BANDS.map(([a, b]) => `${a}-${b}`).join(' ')}`)
console.log(`pulse dB at ${RATES.map(([a, b]) => `${a}-${b}`).join(', ')} Hz, per band`)
for (const f of readdirSync(refs).sort()) {
	const copy = join(copies, f.replace(/\.\w+$/, '.wav'))
	if (!existsSync(copy)) continue
	for (const [who, path] of [
		['recording', join(refs, f)],
		['copy', copy],
	]) {
		const m = measure(path)
		console.log(`${f.padEnd(12)} ${who.padEnd(9)} rms ${m.rms}  bands ${m.bands}  pulse ${m.pulse}`)
	}
}
