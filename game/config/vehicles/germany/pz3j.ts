import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { PZ3_CHASSIS } from './pz3Chassis'

/**
 * Pz. III J (1942): the superstructure between the fenders behind a low glacis, six road wheels on evenly spaced
 * torsion bars with three return rollers, spare road wheels on the left fender; the turret with sloped sides, a crew
 * door in each, a commander's cupola at the rear and a stowage bin behind it, a box mantlet, the long 50 mm KwK 39 L/60.
 * Proportions from the drawing (it shows the short L/42; the barrel follows the gun the game gives it).
 */
export const pz3j: TankDef = {
	id: 'pz3j',
	nation: 'germany',
	role: 'medium',
	engine: 'hl120',
	hp: 560,
	rating: 3.5,
	speed: 14,
	reverse: 2.5,
	accel: 5,
	hullTurn: 1.1,
	turretTurn: 1.1,
	gun: turretGun(GUNS.kwk39, 2.4, 0.36, 1.6),
	armor: { front: 60, side: 30, rear: 30, top: 15, tFront: 55, tSide: 30, tRear: 30 },
	viewRange: 380,
	sight: 3.6,
	viewSector: 60,
	camo: 0.2,
	shape: {
		...PZ3_CHASSIS,
		hullH: 0.716,
		turret: true,
		tW: 1.77,
		tL: 1.74,
		tH: 0.59,
		tZ: 0.1,
		gunLen: 2.4,
		gunR: 0.045,
		openTop: false,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.6, knee: [-0.15, 0.6] },
			bowMg: true,
			// The nose plate below the fenders, a low glacis back to the vertical front plate, the roof falling a little
			// to the rear plate
			outline: [
				[0.005, 0],
				[0.976, 0],
				[0.972, 0.2],
				[0.794, 0.3],
				[0.794, 1],
				[0.154, 1],
				[0.044, 0.9],
				[0.005, 0.2],
			],
			baseW: 0.66,
			roofW: 0.66,
			spareWheels: [0.37, -2.0],
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.985, 0.5],
				[0.96, 1],
				[0.02, 1],
				[0, 0.5],
			],
			roofW: 0.78,
			plan: [0.78, 0.8],
			mountY: 0.54,
			cupola: [0, -0.27],
			stowage: true,
			sideDoors: true,
		},
		gunLook: {
			mantlet: 'box',
			mantletW: 0.26,
			mantletH: 0.4,
			mantletD: 0.3,
			sleeve: 0.34,
			brake: 'none',
		},
	},
}
