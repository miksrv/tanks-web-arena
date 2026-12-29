import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { GW34_CHASSIS } from './pz4Chassis'

/**
 * Nashorn (1943): the GW III/IV chassis (Pz. IV running gear, eight wheels in pairs, four return rollers); a low hull
 * at the front, the tall open fighting compartment from the fenders up over the middle and rear, its front plates
 * leaning far back and closing in round the gun, its roof line falling to the rear plate; the very long 88 mm
 * Pak 43/1 L/71 over a long cradle behind a gun shield.
 */
export const nashorn: TankDef = {
	id: 'nashorn',
	nation: 'germany',
	role: 'td',
	engine: 'hl120',
	hp: 620,
	rating: 6,
	speed: 12,
	reverse: 2.3,
	accel: 4,
	hullTurn: 0.9,
	turretTurn: 0.45,
	gun: casemateGun(GUNS.pak43, 7.5, 0.3, 2.1, 0.26),
	armor: { front: 30, side: 20, rear: 20, top: 5, tFront: 15, tSide: 10, tRear: 10 },
	viewRange: 380,
	sight: 4.6,
	camo: 0.3,
	shape: {
		...GW34_CHASSIS,
		hullH: 0.612,
		turret: false,
		tW: 2.95,
		tL: 4.03,
		tH: 1.23,
		tZ: -0.875,
		gunLen: 5.2,
		gunR: 0.065,
		openTop: true,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.82, knee: [0.04, 0.59] },
			// A low hull ahead of the fighting compartment (rising only under its full-width rear part), the nose plate under it
			outline: [
				[0.005, 0],
				[0.99, 0],
				[0.995, 0.3],
				[0.96, 0.45],
				[0.3, 0.45],
				[0.3, 1],
				[0.03, 1],
				[0.005, 0.5],
			],
		},
		turretLook: {
			// From the fenders up: the front plate leaning far back, the roof line falling to the rear plate
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.749, 1],
				[0.476, 1],
				[0.025, 0.64],
				[0, 0.62],
			],
			roofW: 0.77,
			plan: [0.43, 0.62],
			toFenders: true,
			mountY: 0.75,
		},
		gunLook: {
			mantlet: 'shield',
			mantletW: 0.35,
			sleeve: 2.1,
			brake: 'double',
		},
	},
}
