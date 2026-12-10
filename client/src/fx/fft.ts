// The FFT the recipes' sounds are built with (`recipeSound.ts`, `shotSound.ts`).

/** In-place radix-2 FFT (`inverse`: unscaled inverse transform). */
export function fft(re: Float64Array, im: Float64Array, inverse = false) {
	const n = re.length
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1
		for (; j & bit; bit >>= 1) j ^= bit
		j ^= bit
		if (i < j) {
			// Through a temporary: a destructuring swap may allocate (Safari)
			let t = re[i]
			re[i] = re[j]
			re[j] = t
			t = im[i]
			im[i] = im[j]
			im[j] = t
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
