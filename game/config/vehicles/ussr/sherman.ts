import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * M4A2 Sherman (Lend-Lease): tall hull with a rounded nose and a one-piece 47° glacis, three two-wheel bogies a side
 * with their return rollers trailing, the big cast T23 turret with a bustle. Twin two-stroke GM diesels and
 * rubber-block tracks. The model follows the M4A2(76)W; the gun's numbers are still the 75 mm M3's.
 */
export const sherman: TankDef = {
	id: 'sherman',
	nation: 'ussr',
	paint: 'allied_olive',
	role: 'medium',
	engine: 'gm6046',
	hp: 720,
	rating: 4.5,
	speed: 12.5,
	reverse: 2.3,
	accel: 4.2,
	hullTurn: 0.95,
	turretTurn: 1.15,
	gun: turretGun(GUNS.m3, 3.6, 0.39, 1.8, -0.17, 0.3),
	armor: { front: 90, side: 38, rear: 38, top: 20, tFront: 88, tSide: 51, tRear: 51 },
	viewRange: 380,
	sight: 3.6,
	marks: 'allied',
	viewSector: 58,
	camo: 0.12,
	shape: {
		hullL: 5.9,
		hullW: 2.62,
		hullH: 1.12,
		trackH: 1.2,
		turret: true,
		tW: 2.1,
		tL: 2.4,
		tH: 0.76,
		tZ: -0.15,
		gunLen: 3.25,
		gunR: 0.05,
		openTop: false,
		hullLook: {
			bowMg: true,
			roofHatches: true,
			// Upright sides over the tracks, the 47° glacis over the rounded nose, the deck sloping down to the tail
			outline: [
				[0.005, 0],
				[0.99, 0],
				[0.975, 0.1],
				[0.905, 0.12],
				[0.775, 1],
				[0.325, 1],
				[0.043, 0.5],
			],
			lowerNose: 0.3,
			clearance: 0.51,
			lowerTail: { run: 0.3, knee: [-0.03, 0.74] },
		},
		turretLook: {
			// T23: round with a bustle, the commander's vision cupola on the right, the loader's hatch on the left
			kind: 'round',
			facets: 12,
			roofW: 0.9,
			bustle: 0.45,
			mountY: 0.43,
			cupola: [-0.21, -0.04],
			hatch: [0.22, -0.04],
		},
		gunLook: {
			// 76 mm M1A1: a wide rotor shield over the front, a thread protector on the muzzle
			mantlet: 'box',
			mantletW: 0.62,
			mantletD: 0.28,
			brake: 'single',
		},
		running: {
			kind: 'tracks',
			wheels: 6,
			wheelR: 0.255,
			span: 0.659,
			trackZ: [0.46, -0.46],
			shift: 0.029,
			layout: 'paired',
			pairGap: 3.3,
			trackW: 0.45,
			rollers: 3,
			rollerShift: -0.42,
			sprocket: 'front',
		},
	},
}
