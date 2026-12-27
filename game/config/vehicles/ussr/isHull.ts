import type { Hull } from '../parts'

/**
 * The IS hull shared by the IS-2 and the ISU-152: tall running gear under a low upper hull, narrower than the fenders,
 * its sides sloped in; the straightened glacis, the deck sloping down to the tail; six road wheels a side with three
 * return rollers, the drive sprocket at the rear; the driver's visor in the middle of the front plate, two fuel drums a
 * side.
 */
export const IS_HULL = {
	hullL: 6.8,
	hullW: 3.1,
	hullH: 0.64,
	trackH: 1.3,
	hullLook: {
		outline: [
			[0.01, 0],
			[1, 0],
			[0.895, 1],
			[0.09, 1],
			[0.01, 0.15],
		],
		baseW: 0.82,
		roofW: 0.7,
		lowerNose: 0.6,
		clearance: 0.46,
		lowerTail: { run: 0.33, knee: [0.14, 1.05] },
		visorMiddle: true,
		drums: 2,
	},
	running: {
		kind: 'tracks',
		wheels: 6,
		wheelR: 0.3,
		span: 0.633,
		trackZ: [0.462, -0.462],
		shift: 0.01,
		trackW: 0.6,
		rollers: 3,
		sprocket: 'rear',
	},
} satisfies Hull
