import type { Hull } from '../parts'

/**
 * The KV hull shared by the KV-1, KV-2 and the captured KV-1 (r): a low box over tall tracks whose upper run sits
 * high, a wedge nose behind the idler, a rounded tail; six small road wheels on torsion bars with three return rollers,
 * the drive sprocket at the rear, tracks 700 mm wide.
 */
export const KV_HULL = {
	hullL: 6.7,
	hullW: 3.3,
	hullH: 0.68,
	trackH: 1.37,
	hullLook: {
		outline: [
			[0.035, 0],
			[0.905, 0],
			[0.898, 0.15],
			[0.8, 1],
			[0.072, 1],
			[0.033, 0.3],
		],
		lowerNose: 0.4,
		clearance: 0.46,
		lowerTail: { run: 0.32, knee: [-0.15, 0.67] },
	},
	running: {
		kind: 'tracks',
		wheels: 6,
		wheelR: 0.3,
		span: 0.622,
		trackZ: [0.459, -0.459],
		trackW: 0.7,
		rollers: 3,
		sprocket: 'rear',
	},
} satisfies Hull

/**
 * The tanks' upper hull (KV-1, KV-2): narrower than the fenders, the machine gun left of the driver's visor, two round
 * hatches over the transmission.
 */
export const KV_TANK_HULL = {
	...KV_HULL,
	hullLook: { ...KV_HULL.hullLook, bowMg: 'left', rearHatches: true, baseW: 0.7, roofW: 0.61 },
} satisfies Hull

/**
 * The KV-1S hull under the SU-152: the roof runs forward over the idler to a sloped nose plate; the casemate stands a
 * little back from its top edge, leaving a ledge in front.
 */
export const KV_SPG_HULL = {
	...KV_HULL,
	hullLook: {
		...KV_HULL.hullLook,
		outline: [
			[0.035, 0],
			[0.985, 0],
			[0.985, 0.1],
			[0.93, 1],
			[0.072, 1],
			[0.033, 0.3],
		],
	},
} satisfies Hull
