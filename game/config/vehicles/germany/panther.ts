import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Panther D (1943): long sloped glacis and sloped sides, interleaved road wheels, spare links on the left side and two
 * upright exhausts at the rear; the turret with chamfered rear corners, the bell-shaped cast mantlet, 75 mm KwK 42 L/70.
 */
export const panther: TankDef = {
	id: 'panther',
	nation: 'germany',
	role: 'medium',
	engine: 'hl230',
	hp: 1000,
	rating: 6.5,
	speed: 13,
	reverse: 4.5,
	accel: 3.6,
	hullTurn: 0.85,
	turretTurn: 0.7,
	gun: turretGun(GUNS.kwk42, 4.5, 0.3, 2.0),
	armor: { front: 135, side: 45, rear: 40, top: 20, tFront: 100, tSide: 45, tRear: 45 },
	viewRange: 390,
	sight: 4.2,
	viewSector: 60,
	camo: 0.1,
	shape: {
		hullL: 6.4,
		hullW: 3.3,
		hullH: 1.064,
		trackH: 1.12,
		turret: true,
		tW: 2.44,
		tL: 2.3,
		tH: 0.8,
		tZ: -0.26,
		gunLen: 4.4,
		gunR: 0.06,
		openTop: false,
		hullLook: {
			bowMg: true,
			outline: [
				[0.04, 0],
				[1, 0],
				[0.82, 1],
				[0.005, 1],
			],
			roofW: 0.75,
			lowerNose: 0.6,
			sideLinks: 1.95,
			exhaustPipes: true,
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.96, 1],
				[0.13, 1],
			],
			roofW: 0.63,
			plan: [0.28, 1, 0.57],
			mountY: 0.61,
			cupola: [0.17, -0.12],
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.66,
			mantletH: 0.71,
			mantletD: 0.5,
			brake: 'double',
		},
		running: {
			kind: 'tracks',
			wheels: 8,
			wheelR: 0.41,
			span: 0.6125,
			shift: 0.019,
			layout: 'interleaved',
			trackW: 0.66,
			trackZ: [0.483, -0.416],
			sprocket: 'front',
		},
	},
}
