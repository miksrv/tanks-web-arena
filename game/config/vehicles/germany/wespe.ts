import { howitzer } from '../../guns'
import type { TankDef } from '../../types'
import { PZ2_RUNNING } from './pz2Chassis'

/**
 * Wespe (1943): the lengthened Pz. II chassis (five road wheels on leaf springs, three return rollers, the drive sprocket
 * at the front); a low hull ahead, the open fighting compartment over the rear two thirds, its front shield leaning
 * back and closing in round the gun, the top of its side plates falling to the rear; the 105 mm leFH 18M with a big
 * muzzle brake.
 */
export const wespe: TankDef = {
	id: 'wespe',
	nation: 'germany',
	role: 'spg',
	engine: 'maybachSix',
	hp: 380,
	rating: 3.5,
	speed: 12.5,
	reverse: 4.5,
	accel: 4.5,
	hullTurn: 1.0,
	turretTurn: 0.45,
	gun: howitzer('lefh18', 105, 45, 380, 10, 0.6, 4, 5, 0.3, 0.733), // leFH 18/2: up to +42°
	armor: { front: 30, side: 15, rear: 10, top: 5, tFront: 20, tSide: 10, tRear: 10 },
	viewRange: 300,
	camo: 0.24,
	shape: {
		hullL: 4.82,
		hullW: 2.28,
		hullH: 0.64,
		trackH: 1.08,
		turret: false,
		tW: 2.12,
		tL: 2.55,
		tH: 0.92,
		tZ: -1.046,
		gunLen: 2.38,
		gunR: 0.07,
		openTop: true,
		hullLook: {
			clearance: 0.34,
			lowerTail: { run: 0.64, knee: [-0.11, 0.48] },
			// The driver's front plate leaning back to the roof; a low glacis ahead of it
			outline: [
				[0.02, 0],
				[0.86, 0],
				[0.86, 0.32],
				[0.803, 1],
				[0.02, 1],
			],
			baseW: 0.93,
			roofW: 0.93,
			glacis: { run: 0.55, drop: 0.05 },
		},
		turretLook: {
			kind: 'welded',
			// The front shield leaning back, the side plates' top falling to a short rear plate
			outline: [
				[0, 0],
				[1, 0],
				[0.862, 1],
				[0.055, 0.6],
				[0, 0.15],
			],
			roofW: 0.86,
			plan: [0.67, 0.68],
			mountY: 0.62,
		},
		gunLook: {
			mantlet: 'shield',
			mantletW: 0.35,
			brake: 'double',
			sleeve: 0.5,
			// The recoil cylinders over and under the barrel
			tubes: [
				{ y: 0.24, len: 0.88, r: 0.045 },
				{ y: -0.23, len: 1.18, r: 0.055 },
			],
		},
		running: { ...PZ2_RUNNING, span: 0.453, shift: 0.045, rollers: 3, trackZ: [0.461, -0.413] },
	},
}
