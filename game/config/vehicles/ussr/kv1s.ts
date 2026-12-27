import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { KV_TANK_HULL } from './kvHull'

/**
 * KV-1S (1942), measured off `stl-refs/kv-1/` (`kv-1s.stl`, `kv-1s-turret.stl`): the "fast" KV. Thinner plates and
 * lighter by five tonnes, so quicker than the KV-1 and stopped by less; a smaller, lower cast turret with the
 * commander's cupola, which sees farther and wider; the same 76 mm ZiS-5.
 */
export const kv1s: TankDef = {
	id: 'kv1s',
	nation: 'ussr',
	role: 'heavy',
	engine: 'v2Heavy',
	hp: 1000,
	rating: 4.4,
	speed: 10.5,
	reverse: 4,
	accel: 2.9,
	hullTurn: 0.7,
	turretTurn: 0.7,
	gun: turretGun(GUNS.f34, 4.0, 0.4, 2.5),
	armor: { front: 75, side: 60, rear: 60, top: 30, tFront: 82, tSide: 75, tRear: 75 },
	viewRange: 360,
	sight: 3.4,
	viewSector: 52,
	camo: 0.08,
	shape: {
		...KV_TANK_HULL,
		turret: true,
		tW: 1.96,
		tL: 2.55,
		tH: 0.82,
		tZ: 0.27,
		gunLen: 1.9,
		gunR: 0.055,
		openTop: false,
		turretLook: {
			// Cast: widest ahead of the middle, closing in to the rounded nose over the gun and to the rear, which
			// rounds down under an overhang over the deck
			kind: 'welded',
			outline: [
				[0.2, 0],
				[0.84, 0],
				[0.98, 0.16],
				[1, 0.47],
				[0.94, 0.76],
				[0.82, 0.9],
				[0.7, 1],
				[0.14, 1],
				[0.05, 0.88],
				[0, 0.47],
				[0.05, 0.13],
			],
			roofW: 0.82,
			plan: [0.62, 0.68, 0.74],
			cupola: [0.2, -0.19],
			hatch: [-0.2, -0.19],
			mountY: 0.52,
		},
		gunLook: { mantlet: 'round', mantletW: 0.3, brake: 'none' },
	},
}
