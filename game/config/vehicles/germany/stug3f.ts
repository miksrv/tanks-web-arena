import type { TankDef } from '../../types'
import { stug3 } from './stug3'

/**
 * StuG III F/8 (1942): the StuG III before the G: the same long 75 mm, but a box mantlet instead of the cast
 * "Saukopf", a plain hatch instead of the commander's cupola, 50 + 30 mm bolted on the front instead of 80 mm, and no
 * Schürzen. Lighter and quicker, its tracks and crew open to HE and its fragments.
 */
export const stug3f: TankDef = {
	...stug3,
	id: 'stug3f',
	rating: 4.3,
	speed: 11.6,
	reverse: 4.7,
	accel: 4.6,
	hullTurn: 1.0,
	armor: { ...stug3.armor, front: 80, tFront: 80 },
	camo: 0.33,
	shape: {
		...stug3.shape,
		hullLook: { ...stug3.shape.hullLook, skirts: undefined },
		turretLook: stug3.shape.turretLook && { ...stug3.shape.turretLook, cupola: undefined },
		gunLook: { mantlet: 'box', mantletW: 0.32, mantletH: 0.36, mantletD: 0.3, brake: 'double' },
	},
}
