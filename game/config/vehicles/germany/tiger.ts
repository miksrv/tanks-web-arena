import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { TIGER_CHASSIS } from './tigerChassis'

/**
 * Tiger I (1943): rectangular hull with a vertical front, superstructure over the tracks, interleaved road wheels,
 * horseshoe-shaped turret with a wide mantlet, 88 mm KwK 36.
 */
export const tiger: TankDef = {
	id: 'tiger',
	nation: 'germany',
	role: 'heavy',
	engine: 'hl230',
	hp: 1200,
	rating: 6.5,
	speed: 10.5,
	reverse: 4,
	accel: 2.8,
	hullTurn: 0.7,
	turretTurn: 0.55,
	gun: turretGun(GUNS.kwk36, 7.2, 0.33, 2.2, -0.14, 0.28),
	armor: { front: 105, side: 82, rear: 82, top: 30, tFront: 110, tSide: 82, tRear: 82, lowerFront: 100 },
	viewRange: 370,
	sight: 4.0,
	viewSector: 58,
	camo: 0.06,
	shape: {
		...TIGER_CHASSIS,
		hullH: 1.03,
		turret: true,
		tW: 2.33,
		tL: 2.36,
		tH: 0.79,
		tZ: -0.135,
		gunLen: 4.0,
		gunR: 0.07,
		openTop: false,
		hullLook: {
			clearance: 0.46,
			lowerTail: { run: 0.5 },
			bowMg: true,
			outline: [
				[0.004, 0],
				[0.99, 0],
				[1, 0.32],
				[0.86, 0.51],
				[0.856, 1],
				[0.004, 1],
			],
			baseW: 0.9,
			roofW: 0.9,
			exhaustPipes: 'covered',
		},
		turretLook: {
			kind: 'round',
			facets: 12,
			roofW: 1,
			mountY: 0.48,
			cupola: [0.23, -0.18],
			hatch: [-0.25, -0.05],
			stowage: 0.57,
			smoke: true,
		},
		gunLook: {
			mantlet: 'box',
			mantletW: 0.66,
			mantletH: 0.66,
			mantletD: 0.36,
			sleeve: 0.7,
			brake: 'double',
		},
	},
}
