import { howitzer } from '../../guns'
import type { TankDef } from '../../types'

/**
 * SU-76M (1943): lengthened T-70 chassis, engine at the front, rear-open casemate with sloped walls, divisional ZiS-3
 * with a muzzle brake.
 */
export const su76: TankDef = {
	id: 'su76',
	nation: 'ussr',
	role: 'spg',
	engine: 'gazTwin',
	hp: 380,
	rating: 3,
	speed: 13,
	reverse: 2.5,
	accel: 4.5,
	hullTurn: 1.0,
	turretTurn: 0.5,
	gun: howitzer('zis3sh', 76, 40, 250, 5.5, 0.55, 3.4, 4, 0.26, 0.436), // ZiS-3Sh: up to +25°
	armor: { front: 35, side: 15, rear: 15, top: 10, tFront: 35, tSide: 15, tRear: 15 },
	viewRange: 300,
	camo: 0.26,
	shape: {
		hullL: 5.0,
		hullW: 2.7,
		hullH: 0.67,
		trackH: 0.95,
		turret: false,
		tW: 2.15,
		tL: 1.9,
		tH: 0.78,
		tZ: -1.42,
		gunLen: 3.1,
		gunR: 0.05,
		openTop: true,
		hullLook: {
			clearance: 0.32,
			lowerTail: { run: 0.15 },
			// The engine at the front: one long sloped plate from the nose up to the engine deck, the casemate behind
			outline: [
				[0.026, 0],
				[0.96, 0],
				[0.96, 0.08],
				[0.745, 1],
				[0.026, 1],
			],
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.91, 1],
				[0.11, 1],
			],
			roofW: 0.67,
			mountY: 0.55,
		},
		gunLook: {
			mantlet: 'shield',
			mantletW: 0.35,
			brake: 'single',
			hood: 1.3,
		},
		running: {
			kind: 'tracks',
			wheels: 6,
			wheelR: 0.25,
			trackW: 0.34,
			span: 0.588,
			trackZ: [0.454, -0.454],
			shift: -0.014,
			rollers: 3,
			sprocket: 'front',
		},
	},
}
