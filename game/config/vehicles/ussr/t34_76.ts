import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { T34_HULL } from './t34Hull'

/**
 * T-34-76 (1942): hexagonal "nut" turret with two round hatches ("Mickey Mouse"), 76 mm F-34.
 */
export const t34_76: TankDef = {
	id: 't34_76',
	nation: 'ussr',
	role: 'medium',
	engine: 'v2',
	hp: 680,
	rating: 4,
	speed: 15,
	reverse: 2.5,
	accel: 4.8,
	hullTurn: 1.05,
	turretTurn: 1.0,
	gun: turretGun(GUNS.f34, 3.9, 0.4, 2.0),
	armor: { front: 95, side: 55, rear: 45, top: 20, tFront: 70, tSide: 60, tRear: 50 },
	viewRange: 370,
	sight: 3.3,
	viewSector: 46,
	camo: 0.18,
	shape: {
		...T34_HULL,
		turret: true,
		tW: 1.8,
		tL: 2.0,
		tH: 0.72,
		tZ: 0.55,
		gunLen: 2.25,
		gunR: 0.055,
		openTop: false,
		hullLook: { ...T34_HULL.hullLook, bowMg: true },
		turretLook: {
			// The 1943 "nut": a welded hexagon in plan, a wide front plate, widest across the middle, a narrow rear
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.83, 1],
				[0.07, 1],
			],
			roofW: 0.75,
			plan: [0.5, 0.75, 0.38],
			twinHatches: true,
			mountY: 0.55,
			cheeks: 0.6,
		},
		gunLook: {
			// F-34: a box mantlet standing well out of the rounded mount
			mantlet: 'box',
			mantletW: 0.27,
			mantletD: 0.5,
			brake: 'none',
		},
	},
}
