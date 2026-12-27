import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { pz4j } from './pz4j'

/**
 * Flakpanzer IV Wirbelwind (1944), measured off `stl-refs/pzkpfw-iv/wirbelwind-turret.stl`: the Pz. IV J's hull with
 * a big open turret of thin plates, its walls breaking outward and back in, and the Flakvierling 38 in it, four 2 cm
 * guns on one cradle. Its
 * guns fire on while the trigger is held (`gun.magazine`) and rise nearly straight up. Its open top lets in whatever
 * comes from above. In a battle with aircraft each side has an anti-aircraft vehicle (`aa`).
 */
export const wirbelwind: TankDef = {
	...pz4j,
	id: 'wirbelwind',
	role: 'light',
	hp: 620,
	rating: 4,
	speed: 11.0,
	accel: 3.9,
	turretTurn: 1.6,
	gun: {
		...turretGun(GUNS.flak38, 8, 0.45, 1.4, -0.1, 1.5),
		bloomShot: 0.3,
		elevRate: 1.0,
		magazine: { size: 40, rate: 8 },
		rounds: 320,
	},
	armor: { front: 80, side: 30, rear: 20, top: 10, tFront: 16, tSide: 16, tRear: 16 },
	viewRange: 400,
	sight: undefined,
	camo: 0.1,
	aa: true,
	shape: {
		...pz4j.shape,
		// The turret is longer than the ring is wide: its middle stands a quarter metre behind the Pz. IV's ring
		tW: 2.36,
		tL: 2.58,
		tH: 1.14,
		tZ: -0.3,
		gunLen: 1.62,
		gunR: 0.04,
		openTop: true,
		turretLook: {
			kind: 'plated',
			// A short flat front plate, long straight sides, the rear closing in to a narrow back plate
			platedPlan: [
				[0.254, 0.496],
				[0.5, 0.221],
				[0.5, 0.023],
				[0.191, -0.5],
			],
			// The lower plates lean out to a waist, the upper ones back in toward the rim
			platedProfile: [
				[0, 0.88],
				[0.55, 1],
				[1, 0.82],
			],
			mountY: 0.6,
			mountZ: 0.6,
		},
		gunLook: { mantlet: 'none', brake: 'none', quad: { dx: 0.6, dy: 0.33 } },
	},
}
