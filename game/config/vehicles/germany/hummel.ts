import { howitzer } from '../../guns'
import type { TankDef } from '../../types'
import { GW34_CHASSIS } from './pz4Chassis'

/**
 * Hummel (1943): the Nashorn's GW III/IV chassis (Pz. IV running gear) and its open fighting compartment, taller
 * still (2.8 m to its top); the driver's cab standing up from the hull ahead of it; the short, thick 150 mm sFH 18/1 with no muzzle brake,
 * a big recoil cylinder over the barrel and one under it.
 */
export const hummel: TankDef = {
	id: 'hummel',
	nation: 'germany',
	role: 'spg',
	engine: 'hl120',
	hp: 450,
	rating: 4.5,
	speed: 11,
	reverse: 2,
	accel: 3.2,
	hullTurn: 0.75,
	turretTurn: 0.35,
	gun: howitzer('sfh18', 150, 55, 620, 18, 0.7, 5, 7.5, 0.14, 0.733), // sFH 18/1: up to +42°
	armor: { front: 40, side: 25, rear: 20, top: 10, tFront: 30, tSide: 20, tRear: 15 },
	viewRange: 300,
	camo: 0.2,
	shape: {
		...GW34_CHASSIS,
		hullH: 0.854,
		turret: false,
		tW: 2.95,
		tL: 3.865,
		tH: 1.12,
		tZ: -0.968,
		gunLen: 3.38,
		gunR: 0.1,
		openTop: true,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.82, knee: [0.04, 0.59] },
			// The nose plate, then the driver's cab: its front plate leaning back up to its roof, which runs back into the
			// fighting compartment
			outline: [
				[0.005, 0],
				[0.99, 0],
				[0.995, 0.17],
				[0.96, 0.25],
				[0.875, 0.36],
				[0.832, 1],
				[0.03, 1],
				[0.005, 0.28],
			],
			baseW: 0.76,
			roofW: 0.76,
		},
		turretLook: {
			// From the fenders up: the front plate leaning far back, the roof line falling to the rear plate
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.83, 1],
				[0.484, 1],
				[0.021, 0.69],
				[0, 0.66],
			],
			roofW: 0.77,
			plan: [0.49, 0.65],
			toFenders: true,
			mountY: 0.51,
		},
		gunLook: {
			mantlet: 'shield',
			mantletW: 0.35,
			sleeve: 0.56,
			brake: 'none',
			// The recoil cylinders over and under the barrel
			tubes: [
				{ y: 0.34, len: 0.7, r: 0.08 },
				{ y: -0.28, len: 1.13, r: 0.08 },
			],
		},
	},
}
