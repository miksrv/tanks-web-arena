import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { su57 } from './su57'

/**
 * M17 MGMC (Lend-Lease, 1944), measured off `stl-refs/halftrack-m16-m17/` (`m17-roller.stl`, `m16-turret.stl`): the
 * International M5 half-track, the T48's family, with the M45 mount in its open body: four 12.7 mm machine guns in
 * pairs either side of the gunner's shield, their belts in the chests outboard, turning all round. It fires on while
 * the trigger is held (`gun.magazine`) and nearly straight up; fast, and its plates stop only rifle fire. In a
 * battle with aircraft each side has an anti-aircraft vehicle (`aa`).
 */
export const m17: TankDef = {
	id: 'm17',
	nation: 'ussr',
	paint: 'allied_olive',
	role: 'light',
	engine: 'white',
	hp: 280,
	rating: 3.5,
	speed: 18,
	reverse: 2.5,
	accel: 5.5,
	hullTurn: 1.0,
	turretTurn: 1.8,
	gun: {
		...turretGun(GUNS.m2hb, 9, 0.5, 1.4, -0.1, 1.5),
		bloomShot: 0.22,
		elevRate: 1.2,
		magazine: { size: 64, rate: 12 },
		rounds: 640,
	},
	armor: { front: 12, side: 6, rear: 6, top: 5, tFront: 6, tSide: 6, tRear: 6 },
	viewRange: 370,
	camo: 0.28,
	aa: true,
	shape: {
		...su57.shape,
		// The hull's top is the body walls' edge; the mount stands on it, its pedestal down to the floor
		hullH: 1.25,
		hullZ: [-3.1, 3.25], // the M5's body is longer than the M3's
		tZ: -1.4,
		turret: true,
		tW: 0.9,
		tL: 0.9,
		tH: 0.4,
		gunLen: 0.8,
		gunR: 0.025,
		openTop: true,
		hullLook: {
			...su57.shape.hullLook,
			openBody: { z0: -3.05, z1: 0.24, depth: 0.75 },
		},
		turretLook: { kind: 'round', facets: 10, mountY: 0.75, pedestal: 0.75 },
		gunLook: { mantlet: 'none', brake: 'none', quad: { dx: 1.3, dy: 0.18, chests: true } },
	},
}
