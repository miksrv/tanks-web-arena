import { loudness, type Volume } from '../settings'

/** The player's volumes, a gain each for the music and the effects on their way to `out`. */
export function makeVolumes(ctx: AudioContext, out: AudioNode): Record<Volume, GainNode> {
	const make = (kind: Volume) => {
		const g = ctx.createGain()
		g.gain.value = loudness(kind)
		g.connect(out)
		return g
	}
	return { music: make('music'), effects: make('effects') }
}
