import { GUNS, turretGun } from '../../guns'
import type { GunLook, TankDef, TurretLook } from '../../types'
import { KV_TANK_HULL } from './kvHull'

/** The KV-1's welded turret (the KV-1 753(r) keeps it). */
export const KV1_TURRET: TurretLook = {
	// Welded, the sides sloped in, straight from the front plate back to a rounded rear over the bustle,
	// which overhangs the roof
	kind: 'welded',
	outline: [
		[0, 0.23],
		[0.26, 0.23],
		[0.26, 0],
		[0.97, 0],
		[0.86, 1],
		[0.05, 1],
	],
	roofW: 0.8,
	plan: [0.35, 1, 0.5],
	hatch: [-0.13, -0.04],
	mountY: 0.6,
	cheeks: 0.57,
}

/** The F-32's mantlet in its rounded mount. */
export const KV1_MANTLET: GunLook = {
	// F-32: a small box mantlet standing out of the big rounded mount
	mantlet: 'box',
	mantletW: 0.27,
	mantletH: 0.36,
	mantletD: 0.7,
	brake: 'none',
}

/**
 * KV-1 (1941): tall box hull with a wedge-shaped nose, six road wheels with return rollers, welded turret with an
 * overhanging rear, 76 mm ZiS-5.
 */
export const kv1: TankDef = {
	id: 'kv1',
	nation: 'ussr',
	role: 'heavy',
	engine: 'v2Heavy',
	hp: 1100,
	rating: 4.5,
	speed: 8.5,
	reverse: 3.5,
	accel: 2.4,
	hullTurn: 0.6,
	turretTurn: 0.55,
	gun: turretGun(GUNS.f34, 4.2, 0.42, 2.6),
	armor: { front: 95, side: 75, rear: 70, top: 30, tFront: 95, tSide: 75, tRear: 75 },
	viewRange: 340,
	sight: 3.2,
	viewSector: 44,
	camo: 0.07,
	shape: {
		...KV_TANK_HULL,
		turret: true,
		tW: 2.0,
		tL: 2.6,
		tH: 0.82,
		tZ: 0.2,
		gunLen: 2.33,
		gunR: 0.055,
		openTop: false,
		turretLook: KV1_TURRET,
		gunLook: KV1_MANTLET,
	},
}
