import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { T34_HULL } from './t34Hull'

/**
 * T-34-85 (1944): T-34 hull with a 60° glacis and sloped sides, Christie road wheels, cast turret with a bustle, 85 mm
 * ZiS-S-53 without a muzzle brake.
 */
export const t34_85: TankDef = {
	id: 't34_85',
	nation: 'ussr',
	role: 'medium',
	engine: 'v2',
	hp: 760,
	rating: 5.5,
	speed: 15,
	reverse: 2.5,
	accel: 4.5,
	hullTurn: 1.0,
	turretTurn: 0.9,
	gun: turretGun(GUNS.d5, 5.6, 0.37, 2.1),
	armor: { front: 95, side: 55, rear: 45, top: 20, tFront: 90, tSide: 75, tRear: 52 },
	viewRange: 380,
	sight: 3.8,
	marks: 'chevrons',
	viewSector: 58,
	camo: 0.16,
	shape: {
		...T34_HULL,
		turret: true,
		tW: 2.0,
		tL: 2.8,
		tH: 0.9,
		tZ: 0.55,
		gunLen: 2.95,
		gunR: 0.06,
		openTop: false,
		hullLook: { ...T34_HULL.hullLook, bowMg: true, drums: 2 },
		turretLook: {
			// Cast, like the 1943 "nut" grown: a hexagon in plan widest across the middle, the nose rounded down to the
			// front plate, a big bustle with an upright rear plate
			kind: 'welded',
			outline: [
				[0, 0],
				[0.975, 0],
				[1, 0.22],
				[1, 0.45],
				[0.985, 0.7],
				[0.955, 0.87],
				[0.91, 0.97],
				[0.86, 1],
				[0.02, 1],
				[0, 0.92],
			],
			roofW: 0.84,
			plan: [0.47, 0.72, 0.62],
			cupola: [0.18, -0.06],
			hatch: [-0.17, -0.03],
			vents: 2,
			mountY: 0.61,
		},
		gunLook: {
			// ZiS-S-53: a square cast mantlet over the front plate
			mantlet: 'box',
			mantletW: 0.38,
			mantletD: 0.22,
			brake: 'none',
		},
	},
}
