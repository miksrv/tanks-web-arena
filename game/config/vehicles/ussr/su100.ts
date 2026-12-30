import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { T34_CASEMATE, T34_SPG_HULL } from './t34Hull'

/**
 * SU-100 (1944): T-34 hull, the casemate continues the glacis and the sloped sides, a commander's cupola protrudes on
 * the right, 100 mm D-10S in a ball mantlet.
 */
export const su100: TankDef = {
	id: 'su100',
	nation: 'ussr',
	role: 'td',
	engine: 'v2',
	hp: 820,
	rating: 6.5,
	speed: 13,
	reverse: 2.5,
	accel: 4,
	hullTurn: 0.9,
	turretTurn: 0.5,
	gun: casemateGun(GUNS.d10, 7.5, 0.34, 2.0, 0.15),
	armor: { front: 110, side: 45, rear: 45, top: 20, tFront: 110, tSide: 45, tRear: 45 },
	viewRange: 370,
	sight: 4.2,
	marks: 'chevrons',
	camo: 0.3,
	shape: {
		...T34_SPG_HULL,
		...T34_CASEMATE,
		gunLen: 4.25,
		gunR: 0.07,
		// The commander's cupola out past the right side on its sponson, the D-10S in a big cast mount and a frame on
		// the front plate
		turretLook: {
			...T34_CASEMATE.turretLook,
			roofW: 0.85,
			cupola: [-0.44, -0.13],
			sponson: true,
			mountPlate: { w: 0.45, h: 0.84 },
		},
		gunLook: {
			mantlet: 'ball',
			ballR: 0.42,
			sleeve: 0.5,
			brake: 'none',
		},
	},
}
