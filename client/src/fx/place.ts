import { AUDIO_FX, GUN_SOUND } from '@game/config'

// What the sounds placed on the map share: where they are, how they are placed and dimmed with distance.

/** Where a sound is on the map; null: in the player's own tank. */
export type At = { x: number; z: number } | null

/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
export type Place = (at: At, reach: number) => [number, number, number]

/** Hz the air leaves of a sound `d` m off that is heard up to `reach` m: far sounds lose their crack. */
export function airCutoff(d: number, reach: number): number {
	return 16000 * Math.pow(AUDIO_FX.airFar, Math.sqrt(Math.min(1, d / reach)))
}

/**
 * × as fast as recorded for a thing of `size` (a calibre, a tree's scale) where the recording's is `ref`:
 * (`ref` / `size`) ^ `pitch` within `rate`, ± `vary` at random. A bigger thing sounds lower.
 */
export function rateOf(
	ref: number,
	size: number,
	pitch: number,
	rate: readonly [number, number],
	vary: number,
): number {
	const r = Math.pow(ref / Math.max(0.01, size), pitch)
	return Math.min(rate[1], Math.max(rate[0], r)) * (1 + vary * (Math.random() * 2 - 1))
}

/** A one-shot playing (`playOnce`): what it takes to push it out. */
interface Voice {
	src: AudioBufferSourceNode
	gain: GainNode
	level: number
	/** s on the context's clock it ends by itself. */
	end: number
}

/** The one-shots playing, per context (`AUDIO_FX.voices`). */
const playing = new WeakMap<BaseAudioContext, Voice[]>()

/**
 * Room for one more one-shot as loud as `level`: yes while fewer than `AUDIO_FX.voices.max` play; past that, the
 * quietest playing fades out for it if it is louder, else no.
 */
function admit(ctx: BaseAudioContext, level: number): boolean {
	const t = ctx.currentTime
	const voices = playing.get(ctx) ?? []
	playing.set(ctx, voices)
	for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end <= t) voices.splice(i, 1)
	if (voices.length < AUDIO_FX.voices.max) return true
	let q = 0
	for (let i = 1; i < voices.length; i++) if (voices[i].level < voices[q].level) q = i
	if (voices[q].level >= level) return false
	const [out] = voices.splice(q, 1)
	const cut = AUDIO_FX.voices.cut
	out.gain.gain.cancelScheduledValues(t)
	out.gain.gain.setValueAtTime(out.gain.gain.value, t)
	out.gain.gain.linearRampToValueAtTime(0, t + cut)
	out.src.stop(t + cut)
	return true
}

/**
 * `buffer` played once into `out`: at `rate` × its speed, `level` loud, `pan` to a side, the air cutting it above
 * `cutoff` Hz, starting `d` m away's lag later (at the speed of sound; none under 0.05 s). Within the cap of voices
 * (`AUDIO_FX.voices`): false when it is not heard.
 */
export function playOnce(
	ctx: BaseAudioContext,
	out: AudioNode,
	buffer: AudioBuffer,
	o: { rate?: number; level: number; pan: number; cutoff: number; d: number },
): boolean {
	if (!admit(ctx, o.level)) return false
	const rate = o.rate ?? 1
	const src = ctx.createBufferSource()
	src.buffer = buffer
	src.playbackRate.value = rate
	const air = ctx.createBiquadFilter()
	air.type = 'lowpass'
	air.frequency.value = o.cutoff
	const gain = ctx.createGain()
	gain.gain.value = o.level
	const nodes: AudioNode[] = [src, air, gain]
	src.connect(air).connect(gain)
	if (Math.abs(o.pan) < 0.01) gain.connect(out)
	else {
		const p = ctx.createStereoPanner()
		p.pan.value = o.pan
		gain.connect(p).connect(out)
		nodes.push(p)
	}
	src.onended = () => nodes.forEach((x) => x.disconnect())
	const lag = Math.min(GUN_SOUND.maxLag, o.d / GUN_SOUND.sound)
	const at = ctx.currentTime + (lag < 0.05 ? 0 : lag)
	src.start(at)
	playing.get(ctx)?.push({ src, gain, level: o.level, end: at + buffer.duration / rate })
	return true
}
