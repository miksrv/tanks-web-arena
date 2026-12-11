import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { stug3 } from './stug3'

/**
 * StuH 42 (1943): the StuG III G's chassis and casemate (`stug3`) with the short, thick 105 mm StuH 42 howitzer: a
 * recoil sleeve before the "Saukopf", a double muzzle brake about 0.7 m past the nose (the drawing is an Ausf. F based
 * one, its proportions the same).
 */
export const stuh42: TankDef = {
	id: 'stuh42',
	nation: 'germany',
	role: 'td',
	engine: 'hl120',
	hp: 760,
	rating: 4.5,
	speed: 11,
	reverse: 4.5,
	accel: 4.2,
	hullTurn: 0.95,
	turretTurn: 0.55,
	gun: { ...casemateGun(GUNS.stuh42, 9, 0.5, 2.6, 0.18), derp: true, splash: 4 },
	armor: { front: 80, side: 30, rear: 30, top: 16, tFront: 80, tSide: 30, tRear: 30 },
	viewRange: 360,
	sight: 3.6,
	camo: 0.3,
	shape: {
		...stug3.shape,
		gunLen: 1.95,
		gunR: 0.075,
		gunLook: {
			mantlet: 'saukopf',
			mantletD: 0.6,
			sleeve: 0.5,
			brake: 'double',
		},
	},
}
