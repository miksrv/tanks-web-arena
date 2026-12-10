import { SHOT_GRID, SHOT_HEAD, shotTimes, type ShotTake } from '@game/config/sounds/types'
import { mulberry32 } from '@game/core/noise'
import { fft } from './fft'

// A shot (`ShotTake`) made into sound: noise split into the bands of `SHOT_GRID` the way the script split the
// recording, each band's level following its measured course (`env`), the bands added up, and the tones as sines over
// them. Apart from the rest of the sound code, with no recipes in it: the shot worker (`shotWorker.ts`) runs it.

/** s a tone rises over at its start and dies over at its end. */
const TONE_FADE = 0.01

/**
 * The share of band `b` at `f` Hz, by amplitude: full at its centre, handing over to its neighbour along a quarter
 * of a cosine (in octaves), so the powers of all bands add up to 1. Must match `bandShare` in `scripts/shot-recipe.mjs`.
 */
function bandShare(b: number, f: number): number {
	const last = SHOT_GRID.count - 1
	const x = f > 0 ? Math.log2(f / SHOT_GRID.from) * SHOT_GRID.perOctave : -1
	if (x <= 0) return b === 0 ? 1 : 0
	if (x >= last) return b === last ? 1 : 0
	const i = Math.floor(x)
	const u = x - i
	if (b === i) return Math.cos((u * Math.PI) / 2)
	if (b === i + 1) return Math.sin((u * Math.PI) / 2)
	return 0
}

/** s over which a band's level is read at point `k` of `times`. Must match the script's window in `measure`. */
function window(times: readonly number[], k: number, centre: number): number {
	const t = times[k]
	const next = k + 1 < times.length ? times[k + 1] - t : 0
	const prev = k > 0 ? t - times[k - 1] : 0
	return Math.max(next, prev, 2 / centre)
}

/**
 * Makes a shot into sound a piece at a time (`step`), so a battle can make its guns' shots between frames: white noise
 * split into the bands of `SHOT_GRID`; each band measured the way the script measured the recording and scaled, point
 * by point, to the recording's level there; the tones added as sines; the sum then brought to the recording's broadband start (`head`), which
 * the bands smear, cut off where the recording is (`ceiling`) and made as loud as it (`rms`).
 */
export class ShotMaker {
	out: Float32Array
	private readonly length: number
	private readonly n: number
	private readonly times: number[]
	private er: Float64Array | null = null
	private ei: Float64Array | null = null
	/** The two bands being made (one in the real part, one in the imaginary), reused band after band. */
	private re: Float64Array | null = null
	private im: Float64Array | null = null
	/** The next band to make; past the last: the tones, then the start and the cut. */
	private band = -1
	done = false

	constructor(
		readonly take: ShotTake,
		readonly rate: number,
	) {
		this.length = Math.ceil(take.length * rate)
		let n = 1
		while (n < this.length) n <<= 1
		this.n = n
		this.times = shotTimes(take.length)
		this.out = new Float32Array(this.length)
	}

	/** One piece of the work (a few ms); `true` once the shot is made. */
	step(): boolean {
		if (this.done) return true
		// Two bands at a time: one inverse FFT makes both (`makeBands`)
		if (this.band < 0) {
			this.noise()
			this.band = 0
		} else if (this.band < SHOT_GRID.count) {
			this.makeBands(this.band)
			this.band += 2
		} else if (this.band < SHOT_GRID.count + 2) {
			this.addTones()
			this.band = SHOT_GRID.count + 2
		} else this.finish()
		return this.done
	}

	/** The shot made elsewhere (the shot worker): taken as it is. */
	adopt(out: Float32Array) {
		this.out = out
		this.er = this.ei = this.re = this.im = null
		this.done = true
	}

	/** White noise of RMS 1, seeded by the take's name. */
	private noise() {
		const { n, length } = this
		let seed = 0
		for (const c of this.take.file) seed = (seed * 31 + c.charCodeAt(0)) | 0
		const rnd = mulberry32(seed)
		const er = (this.er = new Float64Array(n))
		const ei = (this.ei = new Float64Array(n))
		for (let i = 0; i < length; i++)
			er[i] = Math.sqrt(-2 * Math.log(rnd() || 1e-12)) * Math.cos(2 * Math.PI * rnd())
		fft(er, ei)
	}

	/**
	 * Bands `b` and `b + 1` (the last alone when the count is odd): their spectra are real signals' (symmetric), so the
	 * second goes in as the imaginary part and one inverse FFT gives both, the first in `re`, the second in `im`. Only
	 * the bins the two bands reach are filled.
	 */
	private makeBands(b: number) {
		const { n, rate, er, ei } = this
		if (!er || !ei) return
		const re = (this.re ??= new Float64Array(n))
		const im = (this.im ??= new Float64Array(n))
		re.fill(0)
		im.fill(0)
		const last = SHOT_GRID.count - 1
		const second = b + 1 <= last
		const bin = (band: number) => (SHOT_GRID.from * Math.pow(2, band / SHOT_GRID.perOctave) * n) / rate
		const from = b === 0 ? 1 : Math.max(1, Math.floor(bin(b - 1)))
		const to =
			(second ? b + 1 : b) >= last ? n / 2 - 1 : Math.min(n / 2 - 1, Math.ceil(bin((second ? b + 1 : b) + 1)))
		for (let j = from; j <= to; j++) {
			const f = (j * rate) / n
			const wa = bandShare(b, f)
			const wb = second ? bandShare(b + 1, f) : 0
			if (!wa && !wb) continue
			// Z = A + iB: A = X·wa, B = X·wb at j and at n − j
			re[j] = er[j] * wa - ei[j] * wb
			im[j] = ei[j] * wa + er[j] * wb
			const k = n - j
			re[k] = er[k] * wa - ei[k] * wb
			im[k] = ei[k] * wa + er[k] * wb
		}
		fft(re, im, true)
		this.scaleBand(b, re)
		if (second) this.scaleBand(b + 1, im)
	}

	/** Band `b`'s signal (`x`, unscaled from the FFT) brought to its measured levels and added to the shot. */
	private scaleBand(b: number, x: Float64Array) {
		const { n, length, rate, times, out } = this
		const levels = this.take.env[b]
		const centre = SHOT_GRID.from * Math.pow(2, b / SHOT_GRID.perOctave)
		// Its own level at each point, read as the script read the recording's, against the recording's
		const gain = new Float64Array(times.length)
		for (let k = 0; k < times.length; k++) {
			const span = window(times, k, centre)
			const a = Math.max(0, Math.round((times[k] - span / 2) * rate))
			const z = Math.min(length, Math.round((times[k] + span / 2) * rate))
			let s = 0
			for (let i = a; i < z; i++) s += (x[i] / n) ** 2
			const own = z > a ? Math.sqrt(s / (z - a)) : 0
			gain[k] = own > 0 ? Math.pow(10, levels[k] / 20) / own : 0
		}
		// Scaled by straight lines between the points
		let k = 0
		for (let i = 0; i < length; i++) {
			const t = i / rate
			while (k < times.length - 2 && times[k + 1] <= t) k++
			const u = Math.min(1, Math.max(0, (t - times[k]) / (times[k + 1] - times[k] || 1)))
			out[i] += (x[i] / n) * (gain[k] + (gain[k + 1] - gain[k]) * u)
		}
	}

	/**
	 * The tones, each a sine following its pitch and level by straight lines between the points, from the middle of
	 * its first analysis window to that of its last, rising and dying over `TONE_FADE` s at its ends.
	 */
	private addTones() {
		const tones = this.take.tones
		if (!tones) return
		const { rate, length, out } = this
		const fade = TONE_FADE * rate
		// The phases are rolled by the take's name, as the noise is
		let seed = 7
		for (const c of this.take.file) seed = (seed * 31 + c.charCodeAt(0)) | 0
		const rnd = mulberry32(seed)
		for (const line of tones.lines) {
			const from = Math.round(line.at * rate)
			const span = Math.round((line.freq.length - 1) * tones.step * rate)
			let phase = rnd() * 2 * Math.PI
			for (let i = 0; i <= span && from + i < length; i++) {
				const u = Math.min(line.freq.length - 1, i / (tones.step * rate))
				const k = Math.min(line.freq.length - 2, Math.floor(u))
				const w = line.freq.length > 1 ? u - k : 0
				const f = line.freq[k] + ((line.freq[k + 1] ?? line.freq[k]) - line.freq[k]) * w
				const db = line.level[k] + ((line.level[k + 1] ?? line.level[k]) - line.level[k]) * w
				const edge = Math.min(1, i / fade, (span - i) / fade)
				phase += (2 * Math.PI * f) / rate
				if (from + i >= 0) out[from + i] += Math.pow(10, db / 20) * Math.max(0, edge) * Math.sin(phase)
			}
		}
	}

	private finish() {
		const { length, rate, out, take } = this
		// The start, broadband: the copy's own level every `SHOT_HEAD.step` s against the recording's, scaled by
		// straight lines between the middles of the steps and left as it is after the last
		const step = Math.round(SHOT_HEAD.step * rate)
		const fix = take.head.map((db, h) => {
			let s = 0
			for (let i = h * step; i < Math.min(length, (h + 1) * step); i++) s += out[i] * out[i]
			const own = Math.sqrt(s / step)
			return own > 0 ? Math.pow(10, db / 20) / own : 0
		})
		fix.push(1)
		for (let i = 0; i < Math.min(length, take.head.length * step); i++) {
			const x = Math.max(0, i / step - 0.5)
			const h = Math.floor(x)
			out[i] *= fix[h] + (fix[Math.min(h + 1, fix.length - 1)] - fix[h]) * (x - h)
		}
		// The whole as loud as the recording, cut off where it is: a band's level changing fast (a rocket's roar
		// flutters) spreads it over its neighbours, and the bands added up come out too loud by that (0.5–2 dB). The
		// cut takes some of it back, so the level is found in a few rounds
		const target = Math.pow(10, take.rms / 20)
		const cut = (v: number) => Math.max(-take.ceiling, Math.min(take.ceiling, v))
		let fit = 1
		for (let round = 0; round < 4; round++) {
			let sum = 0
			for (let i = 0; i < length; i++) sum += cut(out[i] * fit) ** 2
			const own = Math.sqrt(sum / length)
			if (own > 0) fit *= target / own
		}
		for (let i = 0; i < length; i++) out[i] = cut(out[i] * fit)
		this.er = this.ei = this.re = this.im = null
		this.done = true
	}
}
