import { rockets } from '../../guns'
import type { TankDef } from '../../types'

/**
 * BM-13 Katyusha (1941): eight rails on the three-axle ZiS-6 lorry, pivoting low over the rear bogie and lying over
 * the cab on the march; sixteen 132 mm rockets, one on and one under each rail. The lorry and the mount follow the
 * drawing in metres (`model/truck.ts`); the hull box spans the lorry up to its bonnet, the launcher box the rails and the cab's top under them.
 */
export const bm13: TankDef = {
	id: 'bm13',
	nation: 'ussr',
	role: 'spg',
	engine: 'zis',
	hp: 300,
	rating: 4,
	speed: 16,
	reverse: 2.5,
	accel: 5,
	hullTurn: 1.0,
	turretTurn: 0.4,
	gun: rockets('bm13', 132, 155, 28, 1.4, 4.5, 6, 0.17, 16, 0.785, 5), // rails up to +45°, 16 rockets in 5 s
	armor: { front: 10, side: 8, rear: 8, top: 3, tFront: 8, tSide: 6, tRear: 6 },
	viewRange: 320,
	camo: 0.22,
	shape: {
		hullL: 6.4,
		hullW: 2.2,
		hullZ: [-2.4, 3.2], // the lorry ends at its jacks: only the rails reach farther back
		hullH: 0.82,
		trackH: 0.95,
		turret: false,
		// The launcher box: the rails from their rear ends to over the cab, and the top of the cab under them
		tW: 2.3,
		tL: 4.75,
		tH: 0.97,
		tZ: -0.525,
		gunLen: 3.72,
		gunR: 0.066,
		openTop: true,
		launcher: 'rails',
		hullLook: {
			outline: [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			],
		},
		running: {
			kind: 'truck',
			wheels: 3,
			wheelR: 0.45,
			axles: [0.416, -0.106, -0.275],
		},
	},
}
