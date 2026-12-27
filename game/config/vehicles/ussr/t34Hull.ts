import type { Hull, Superstructure } from '../parts'

/**
 * The T-34 hull shared by the T-34-76, T-34-85, SU-85, SU-100 and SU-122: low sides sloped at 40°, a long glacis, five
 * Christie road wheels a side with the idler in front and the drive sprocket at the rear. Each vehicle adds its own
 * fittings to `hullLook` (the bow machine gun, the fuel drums).
 */
export const T34_HULL = {
	hullL: 6.1,
	hullW: 3.0,
	hullH: 0.73,
	trackH: 1.05,
	hullLook: {
		outline: [
			[0.025, 0],
			[0.975, 0],
			[0.995, 0.1],
			[0.756, 1],
			[0.1, 1],
			[0.02, 0.15],
		],
		roofW: 0.68,
		lowerNose: 0.55,
		clearance: 0.38,
		lowerTail: { run: 0.35, knee: [0.16, 0.83] },
	},
	running: {
		kind: 'tracks',
		wheels: 5,
		wheelR: 0.41,
		span: 0.561,
		trackZ: [0.453, -0.453],
		sprocket: 'rear',
	},
} satisfies Hull

/**
 * The T-34 hull of the SU-122, SU-85 and SU-100: one front plate at about 50° from the nose to the casemate roof, so
 * the hull's glacis is steeper and shorter than the tank's and the casemate's front plate carries the same line on;
 * two fuel drums a side.
 */
export const T34_SPG_HULL = {
	...T34_HULL,
	hullLook: {
		...T34_HULL.hullLook,
		outline: [
			[0.025, 0],
			[0.975, 0],
			[0.995, 0.1],
			[0.913, 1],
			[0.1, 1],
			[0.02, 0.15],
		],
		// The sides start inside the fenders and carry straight on into the casemate's
		baseW: 0.83,
		roofW: 0.72,
		drums: 2,
	},
} satisfies Hull

/**
 * Their casemate, as wide as the hull roof at its foot: from the top of the glacis back to the middle of the hull, the
 * front plate on at 45°, the sides sloped in, the rear plate almost upright. Each adds its gun, mantlet and cupola.
 */
export const T34_CASEMATE = {
	turret: false,
	tW: 2.15,
	tL: 2.82,
	tH: 0.8,
	tZ: 1.11,
	openTop: false,
	turretLook: {
		kind: 'welded',
		outline: [
			[0, 0],
			[1, 0],
			[0.716, 1],
			[0.04, 1],
			[0, 0.85],
		],
		roofW: 0.63,
		mountY: 0.4,
	},
} satisfies Superstructure
