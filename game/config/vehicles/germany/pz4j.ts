import type { TankDef } from '../../types'
import { pz4h } from './pz4h'

/**
 * Pz. IV J (1944): the Pz. IV without its Schürzen, the base vehicle of the line (the H with them is its upgrade).
 * Lighter, so quicker off the mark and in a turn; nothing stops HE and its fragments short of the plates.
 */
export const pz4j: TankDef = {
	...pz4h,
	id: 'pz4j',
	rating: 4.3,
	speed: 12.0,
	reverse: 4.6,
	accel: 4.2,
	hullTurn: 1.0,
	camo: 0.15,
	shape: {
		...pz4h.shape,
		hullLook: { ...pz4h.shape.hullLook, skirts: undefined },
		turretLook: pz4h.shape.turretLook && { ...pz4h.shape.turretLook, skirts: undefined },
	},
}
