import { rocketMortar } from '../../guns'
import type { TankDef } from '../../types'
import { TIGER_CHASSIS } from './tigerChassis'

/**
 * Sturmtiger (1944): the Tiger I chassis (eight interleaved road wheels a side, the drive sprocket at the front); the
 * casemate over the front half, its steep front plate running on down to the short glacis, its sides carrying on the
 * hull's; the stubby 380 mm RW 61 rocket mortar in a big ball mount right of the centre, as on the real one. Ten
 * rounds, loaded by crane.
 */
export const sturmtiger: TankDef = {
	id: 'sturmtiger',
	nation: 'germany',
	role: 'td',
	engine: 'hl230',
	hp: 1300,
	rating: 7,
	speed: 9,
	reverse: 1.8,
	accel: 2.2,
	hullTurn: 0.55,
	turretTurn: 0.3,
	gun: rocketMortar('rw61', 380, 170, 1050, 20, 0.85, 4.2, 180, 8, 0.17, 10),
	armor: { front: 150, side: 82, rear: 82, top: 40, tFront: 200, tSide: 82, tRear: 82, lowerFront: 100 },
	viewRange: 330,
	sight: 2.8,
	camo: 0.04,
	shape: {
		...TIGER_CHASSIS,
		hullH: 1.03,
		turret: false,
		tW: 3.31,
		tL: 3.18,
		tH: 1.08,
		tZ: 0.43,
		gunLen: 1.1,
		gunR: 0.25,
		openTop: false,
		hullLook: {
			clearance: 0.46,
			lowerTail: { run: 0.5 },
			// The nose plate, a short glacis, then the casemate's front plate carried on down to it
			outline: [
				[0.004, 0],
				[1, 0],
				[1, 0.18],
				[0.887, 0.57],
				[0.84, 1],
				[0.004, 1],
			],
			baseW: 0.93,
			roofW: 0.93,
			exhaustPipes: 'covered',
		},
		turretLook: {
			kind: 'welded',
			// The steep front plate, the flat roof, the upright rear plate
			outline: [
				[0, 0],
				[1, 0],
				[0.731, 1],
				[0, 1],
			],
			roofW: 0.83,
			mountY: 0.35,
			x: -0.3,
		},
		gunLook: {
			mantlet: 'ball',
			ballR: 0.52,
			brake: 'none',
			bore: true,
		},
	},
}
