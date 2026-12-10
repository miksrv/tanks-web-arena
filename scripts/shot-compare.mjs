#!/usr/bin/env node
// Gun shots: the recordings beside their copies, in numbers. The copies are rendered first
// (`node scripts/sound-render.mjs <set> /tmp/<set>`), then both folders are measured the same way:
//
//   node scripts/shot-compare.mjs sound-refs/Tank_Cannons /tmp/Tank_Cannons ['regular expression of file names'] [--cut]
//
// Per shot: RMS (within 1 dB is a match), peak, the band levels of `shot-recipe.mjs` against each other (mean |dB|
// difference: ~3–4 dB is the floor, two noises with one envelope differ that much; the blow, its first 20 points;
// low / mid / high bands), and the first 60 ms broadband in 3 ms steps (the blow: within 1–2 dB). Needs ffmpeg.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

// `--cut`: the recordings are measured up to their last silence, as `shot-recipe.mjs --cut` made their recipes
const cut = process.argv.includes('--cut')
const [refs, copies, only = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!refs || !copies) {
	console.error('usage: node scripts/shot-compare.mjs <recordings folder> <copies folder> [regular expression]')
	process.exit(1)
}
const RATE = 44100
const script = join(import.meta.dirname, 'shot-recipe.mjs')

/** The shots of a folder as `shot-recipe.mjs` measures them. */
function measure(dir, flags = []) {
	const ts = execFileSync('node', [script, dir, 'X', only, ...flags], { maxBuffer: 1 << 28 }).toString()
	return new Function(`return ${ts.slice(ts.indexOf('= {') + 2)}`)().shots
}

function decode(file) {
	const b = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], {
		maxBuffer: 1 << 28,
	}).stdout
	return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

const db = (v) => (20 * Math.log10(v)).toFixed(1)
const mean = (xs) => (xs.reduce((a, b) => a + b, 0) / (xs.length || 1)).toFixed(1)

/** Broadband dB every 3 ms over the first 60 ms. */
function blow(x) {
	const step = Math.round(0.003 * RATE)
	const out = []
	for (let i = 0; i < 20; i++) {
		let s = 0
		for (let j = i * step; j < (i + 1) * step; j++) s += (x[j] ?? 0) ** 2
		out.push(Math.round(10 * Math.log10(s / step + 1e-12)))
	}
	return out.join(' ')
}

const recs = measure(refs, cut ? ['--cut'] : [])
const made = measure(copies)
console.log('file | RMS dB rec copy | peak rec copy | bands mean |dB| all, blow, low/mid/high')
for (const rec of recs) {
	const copy = made.find((s) => s.file.replace(/\.\w+$/, '') === rec.file.replace(/\.\w+$/, ''))
	const copyFile = copy && join(copies, copy.file)
	if (!copy || !existsSync(copyFile)) {
		console.log(`${rec.file}: no copy in ${copies}`)
		continue
	}
	const all = []
	const head = []
	const parts = [[], [], []]
	rec.env.forEach((row, b) =>
		row.forEach((v, k) => {
			const w = copy.env[b]?.[k]
			if (w === undefined || (v < -70 && w < -70)) return
			const e = Math.abs(v - w)
			all.push(e)
			if (k < 20) head.push(e)
			parts[b < 9 ? 0 : b < 19 ? 1 : 2].push(e)
		}),
	)
	const x = decode(join(refs, rec.file)).subarray(0, Math.round(rec.length * RATE))
	const y = decode(copyFile)
	const stat = (z) => {
		let s = 0
		let p = 0
		for (const v of z) {
			s += v * v
			p = Math.max(p, Math.abs(v))
		}
		return [Math.sqrt(s / z.length), p]
	}
	const [rx, px] = stat(x)
	const [ry, py] = stat(y)
	console.log(
		`${rec.file} | ${db(rx)} ${db(ry)} | ${px.toFixed(2)} ${py.toFixed(2)} | ${mean(all)}, ${mean(head)}, ${parts.map(mean).join('/')}`,
	)
	console.log(`  blow rec  ${blow(x)}`)
	console.log(`  blow copy ${blow(y)}`)
}
