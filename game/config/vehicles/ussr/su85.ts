import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { T34_CASEMATE, T34_SPG_HULL } from './t34Hull'

/**
 * SU-85 (1943): casemate merged with the T-34 glacis and sides, commander's cupola on the left, 85 mm D-5S in a ball
 * mantlet.
 */
export const su85: TankDef = {
	id: 'su85',
	nation: 'ussr',
	role: 'td',
	engine: 'v2',
	hp: 760,
	rating: 4.8,
	speed: 13.5,
	reverse: 2.5,
	accel: 4.2,
	hullTurn: 0.95,
	turretTurn: 0.5,
	gun: casemateGun(GUNS.d5, 5.2, 0.35, 2.0, 0.17),
	armor: { front: 75, side: 45, rear: 45, top: 20, tFront: 75, tSide: 45, tRear: 45 },
	viewRange: 360,
	sight: 4.0,
	marks: 'chevrons',
	camo: 0.31,
	shape: {
		...T34_SPG_HULL,
		...T34_CASEMATE,
		gunLen: 2.95,
		gunR: 0.065,
		turretLook: {
			...T34_CASEMATE.turretLook,
			roofW: 0.81,
			cupola: [-0.26, -0.14],
			mountPlate: { w: 0.43, h: 0.7 },
		},
		gunLook: {
			mantlet: 'ball',
			brake: 'none',
		},
	},
}
