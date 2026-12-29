import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { KV_TANK_HULL } from './kvHull'

/**
 * KV-2 (1940): KV-1 hull under a huge, tall "barn" turret with a 152 mm M-10T howitzer.
 */
export const kv2: TankDef = {
	id: 'kv2',
	nation: 'ussr',
	role: 'heavy',
	engine: 'v2Heavy',
	hp: 1150,
	rating: 5,
	speed: 7.5,
	reverse: 1.5,
	accel: 2.2,
	hullTurn: 0.55,
	turretTurn: 0.4,
	gun: { ...turretGun(GUNS.m10, 20, 0.6, 3.6, -0.08, 0.2), derp: true, splash: 5 },
	armor: { front: 95, side: 75, rear: 70, top: 30, tFront: 75, tSide: 75, tRear: 70 },
	viewRange: 330,
	sight: 3.0,
	viewSector: 44,
	camo: 0.04,
	shape: {
		...KV_TANK_HULL,
		turret: true,
		tW: 1.95,
		tL: 2.6,
		tH: 1.4,
		tZ: 0.2,
		gunLen: 2.4,
		gunR: 0.1,
		openTop: false,
		turretLook: {
			// A tall box as wide as the hull roof, the front corners cut back in plan, the lower edges bevelled
			kind: 'welded',
			outline: [
				[0, 0.16],
				[0.13, 0],
				[0.97, 0],
				[1, 0.2],
				[1, 1],
				[0, 1],
			],
			roofW: 0.94,
			plan: [0.69, 0.82],
			hatch: [-0.18, 0.02],
			mountY: 0.64,
			cheeks: 0.5,
			rearDoor: true,
		},
		gunLook: {
			// M-10T: a rounded mount across the front plate, a box mantlet standing well out of it, a plain barrel
			mantlet: 'box',
			mantletW: 0.36,
			mantletH: 0.66,
			mantletD: 0.85,
			brake: 'none',
		},
	},
}
