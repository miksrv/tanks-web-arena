import { howitzer } from '../../guns'
import type { TankDef } from '../../types'
import { T34_CASEMATE, T34_SPG_HULL } from './t34Hull'

/**
 * SU-122 (1943): SU-85 casemate on a T-34 hull, short 122 mm M-30S howitzer in a massive cast "bell" mantlet.
 */
export const su122: TankDef = {
	id: 'su122',
	nation: 'ussr',
	role: 'spg',
	engine: 'v2',
	hp: 480,
	rating: 4,
	speed: 11,
	reverse: 4,
	accel: 3.5,
	hullTurn: 0.8,
	turretTurn: 0.4,
	gun: howitzer('m30', 122, 50, 450, 14, 0.62, 4.2, 6, 0.17, 0.436), // M-30S: up to +25°
	armor: { front: 70, side: 45, rear: 40, top: 15, tFront: 70, tSide: 45, tRear: 40 },
	viewRange: 300,
	camo: 0.2,
	shape: {
		...T34_SPG_HULL,
		...T34_CASEMATE,
		turretLook: {
			...T34_CASEMATE.turretLook,
			roofW: 0.81,
			hatch: [-0.34, 0.04],
			mountPlate: { w: 0.47, h: 0.75 },
			cheeks: 0.44,
		},
		gunLen: 1.75,
		gunR: 0.09,
		gunLook: {
			// M-30S: a big rounded casting on the front plate, the recoil gear in a long armoured box ahead of it, the
			// short barrel out of its end
			mantlet: 'box',
			mantletW: 0.2,
			mantletH: 0.5,
			mantletD: 1.06,
			brake: 'none',
		},
	},
}
