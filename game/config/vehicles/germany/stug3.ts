import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { PZ3_CHASSIS } from './pz3Chassis'

/**
 * StuG III G (1943): the Pz. III chassis (six road wheels on torsion bars, three return rollers); a low casemate down
 * to the fender line over the front half, its upper front plate sloping steeply back, the gun a little right of the
 * centre in a cast "Saukopf" mantlet, the big commander's cupola at the left rear of the roof; the engine deck
 * falling a little behind it, spare road wheels; Schürzen over the tracks.
 */
export const stug3: TankDef = {
	id: 'stug3',
	nation: 'germany',
	role: 'td',
	engine: 'hl120',
	hp: 780,
	rating: 4.5,
	speed: 11,
	reverse: 4.5,
	accel: 4.2,
	hullTurn: 0.95,
	turretTurn: 0.55,
	gun: casemateGun(GUNS.kwk40, 4.0, 0.32, 1.8, 0.18),
	armor: { front: 95, side: 35, rear: 30, top: 18, tFront: 95, tSide: 35, tRear: 30 },
	viewRange: 370,
	sight: 4.2,
	camo: 0.32,
	shape: {
		...PZ3_CHASSIS,
		hullH: 0.606,
		turret: false,
		tW: 2.5,
		tL: 2.33,
		tH: 0.41,
		tZ: 0.59,
		gunLen: 2.54,
		gunR: 0.055,
		openTop: false,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.6, knee: [-0.15, 0.6] },
			// The Pz. III nose and low glacis up to the casemate, the engine deck falling a little behind it to the rear plate
			outline: [
				[0.005, 0],
				[0.976, 0],
				[0.972, 0.2],
				[0.825, 0.35],
				[0.825, 1],
				[0.38, 1],
				[0.05, 0.72],
				[0.005, 0.25],
			],
			baseW: 0.68,
			roofW: 0.68,
			spareWheels: [-2.3],
			skirts: true,
		},
		turretLook: {
			kind: 'welded',
			// A vertical rear plate, the flat roof, the upper front plate sloping steeply down to a short lower one
			outline: [
				[0, 0],
				[1, 0],
				[0.92, 0.1],
				[0.8, 1],
				[0, 1],
			],
			roofW: 0.84,
			toFenders: true,
			cupola: [0.24, -0.33],
			mountY: 0.15,
			x: -0.14,
		},
		gunLook: {
			mantlet: 'saukopf',
			mantletD: 0.72,
			brake: 'double',
		},
	},
}
