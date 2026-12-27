import type { Chassis } from '../parts'

/**
 * The Pz. III chassis under the Pz. III J and the StuG III (and through it the StuH 42): six road wheels a side on
 * evenly spaced torsion bars, three return rollers, the drive sprocket at the front. Each vehicle adds its upper hull.
 */
export const PZ3_CHASSIS = {
	hullL: 5.4,
	hullW: 2.9,
	trackH: 1.27,
	running: {
		kind: 'tracks',
		wheels: 6,
		wheelR: 0.265,
		span: 0.51,
		trackZ: [0.437, -0.437],
		shift: -0.005,
		trackW: 0.4,
		rollers: 3,
		sprocket: 'front',
	},
} satisfies Chassis
