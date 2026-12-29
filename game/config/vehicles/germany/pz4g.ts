import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { pz4j } from './pz4j'

/**
 * Pz. IV G (1942), measured off `stl-refs/pzkpfw-iv/` (`pz4g-hull.stl`, `pz4g-turret-l43.stl`): the first Pz. IV
 * with a long gun, the 75 mm KwK 40 L/43 with a ball-shaped single-baffle brake: shorter than the J's L/48, so a
 * little less to it through armour; bolted-on plates in front, no spare links there nor a bin on the turret, lighter and quicker.
 */
export const pz4g: TankDef = {
	...pz4j,
	id: 'pz4g',
	hp: 680,
	rating: 4.0,
	speed: 12.5,
	reverse: 2.4,
	accel: 4.4,
	hullTurn: 1.05,
	gun: turretGun(GUNS.kwk40l43, 4.0, 0.37, 2.0),
	armor: { front: 80, side: 30, rear: 20, top: 12, tFront: 50, tSide: 30, tRear: 30 },
	camo: 0.16,
	shape: {
		...pz4j.shape,
		gunLen: 3.0,
		hullLook: { ...pz4j.shape.hullLook, spareTracks: false },
		// No stowage bin on the turret rear yet
		turretLook: pz4j.shape.turretLook && { ...pz4j.shape.turretLook, stowage: undefined },
		gunLook: { mantlet: 'box', mantletW: 0.4, mantletH: 0.43, mantletD: 0.25, sleeve: 0.4, brake: 'single' },
	},
}
