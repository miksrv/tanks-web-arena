// What the scripts that measure sounds share: a recording's samples and the Fourier transform.

import { spawnSync } from 'node:child_process'

/** The samples of a recording as mono at `rate` Hz, in `Samples` (Float32Array or Float64Array). Needs ffmpeg. */
export function decode(file, rate, Samples = Float32Array) {
	const format = Samples === Float64Array ? 'f64le' : 'f32le'
	const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', format, '-ac', '1', '-ar', String(rate), '-'], {
		maxBuffer: 1 << 28,
	})
	if (r.error) throw new Error(`ffmpeg did not start: ${r.error.message}`)
	if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`)
	const b = r.stdout
	return new Samples(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}

/** In-place radix-2 FFT of `re`/`im` (length a power of two; `inverse`: the unscaled inverse transform). */
export function fft(re, im, inverse = false) {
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
