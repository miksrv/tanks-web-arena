import type { Chassis } from '../parts'

/**
 * The Pz. 38(t) chassis under the Pz. 38(t) and the Marder III: four big road wheels a side, two return rollers over
 * the front half, the drive sprocket at the front, narrow tracks.
 */
export const PZ38_CHASSIS = {
	hullL: 4.7,
	hullW: 2.19,
	trackH: 1.01,
	running: {
		kind: 'tracks',
		wheels: 4,
		wheelR: 0.39,
		span: 0.525,
		shift: -0.013,
		rollers: 2,
		rollerShift: 0.45,
		trackW: 0.3,
		trackZ: [0.454, -0.466],
		sprocket: 'front',
	},
} satisfies Chassis
