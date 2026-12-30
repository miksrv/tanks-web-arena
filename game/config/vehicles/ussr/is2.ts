import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { IS_HULL } from './isHull'

/**
 * IS-2 (1944): long hull with a straightened glacis, elongated cast turret, 122 mm D-25T with a double-baffle muzzle
 * brake.
 */
export const is2: TankDef = {
	id: 'is2',
	nation: 'ussr',
	role: 'heavy',
	engine: 'v2Heavy',
	hp: 1250,
	rating: 7,
	speed: 10,
	reverse: 2,
	accel: 2.6,
	hullTurn: 0.65,
	turretTurn: 0.6,
	gun: turretGun(GUNS.d25, 11.5, 0.43, 2.9, -0.08, 0.3),
	armor: { front: 155, side: 90, rear: 60, top: 30, tFront: 110, tSide: 95, tRear: 90 },
	viewRange: 350,
	sight: 4.0,
	marks: 'chevrons',
	viewSector: 52,
	camo: 0.07,
	shape: {
		...IS_HULL,
		turret: true,
		tW: 2.25,
		tL: 2.75,
		tH: 0.8,
		tZ: 0.64,
		gunLen: 4.4,
		gunR: 0.08,
		openTop: false,
		turretLook: {
			// Cast, rounded like the T-34-85's but without its overhanging bustle: widest across the middle, closing in
			// to the rounded nose and to the rear, which rounds down to the deck
			kind: 'welded',
			outline: [
				[0.04, 0],
				[0.96, 0],
				[1, 0.2],
				[1, 0.42],
				[0.965, 0.74],
				[0.88, 1],
				[0.11, 1],
				[0.04, 0.85],
				[0, 0.5],
				[0.03, 0.12],
			],
			roofW: 0.8,
			plan: [0.6, 0.62, 0.6],
			cupola: [0.16, -0.16],
			hatch: [-0.19, -0.12],
			mountY: 0.4,
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.36,
			brake: 'double',
		},
	},
}
