import type { Chassis } from '../parts'

/**
 * The Tiger I chassis under the Tiger and the Sturmtiger: eight big interleaved road wheels a side carrying the upper
 * run of the 725 mm tracks, the drive sprocket at the front. Each vehicle adds its upper hull.
 */
export const TIGER_CHASSIS = {
	hullL: 5.93,
	hullW: 3.56,
	trackH: 0.93,
	running: {
		kind: 'tracks',
		wheels: 8,
		wheelR: 0.39,
		span: 0.563,
		shift: -0.012,
		layout: 'interleaved',
		trackW: 0.72,
		trackZ: [0.459, -0.472],
		sprocket: 'front',
	},
} satisfies Chassis
