import type { NoiseKind } from './engineSound'

/**
 * Two seconds of looping noise: white for cracks and hiss, brown (integrated white) for blasts and rumble. With two
 * `channels` each ear gets a noise of its own, so whatever is made of it is wide instead of a point between the ears.
 */
export function makeNoise(ctx: AudioContext, kind: NoiseKind, channels = 1): AudioBuffer {
	const len = ctx.sampleRate * 2
	const buf = ctx.createBuffer(channels, len, ctx.sampleRate)
	for (let ch = 0; ch < channels; ch++) {
		const d = buf.getChannelData(ch)
		let last = 0
		for (let i = 0; i < len; i++) {
			const w = Math.random() * 2 - 1
			if (kind === 'white') d[i] = w
			else {
				last = (last + 0.02 * w) / 1.02
				d[i] = last * 3.5
			}
		}
	}
	return buf
}

/** The curve of the soft clipper every world sound goes through (`AUDIO_FX.drive`): straight near zero, flat at the top. */
export function driveCurve(pre: number, amount: number): Float32Array<ArrayBuffer> {
	const curve = new Float32Array(1024)
	for (let i = 0; i < curve.length; i++) {
		const u = (i / (curve.length - 1)) * 2 - 1
		curve[i] = Math.tanh((amount * u) / pre) / amount
	}
	return curve
}

/** Open-field reverb: a short pre-delay, then decaying stereo noise that darkens as it fades. */
export function makeImpulse(ctx: AudioContext, seconds: number): AudioBuffer {
	const rate = ctx.sampleRate
	const len = Math.floor(rate * seconds)
	const pre = Math.floor(rate * 0.025)
	const buf = ctx.createBuffer(2, len, rate)
	for (let ch = 0; ch < 2; ch++) {
		const d = buf.getChannelData(ch)
		let lp = 0
		for (let i = pre; i < len; i++) {
			const t = (i - pre) / rate
			const k = 0.6 * Math.exp(-t * 1.5) + 0.03 // one-pole lowpass coefficient: the tail gets duller
			lp += k * (Math.random() * 2 - 1 - lp)
			d[i] = lp * Math.exp(-t * 2.4)
		}
	}
	return buf
}
