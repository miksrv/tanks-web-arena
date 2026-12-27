import { planeShape } from '../../air'
import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Ju 87 D "Stuka" (1942): the dive bomber, gull wings and fixed spatted gear; a lighter airframe than the Il-2's but
 * a bigger bomb (an SC 500) and a steeper, faster dive; two 20 mm MG 151 cannons in the wings.
 */
export const ju87: TankDef = {
	id: 'ju87',
	nation: 'germany',
	role: 'light',
	engine: 'hl120',
	hp: 440,
	rating: 4,
	speed: 52,
	reverse: 0,
	accel: 6,
	hullTurn: 0.45,
	turretTurn: 0,
	crew: 2,
	gun: {
		...turretGun(GUNS.mg151, 999, 0.2, 0.5, -0.5, 0.5),
		arc: 0,
		magazine: { size: 360, rate: 10 },
		rounds: 360,
	},
	armor: { front: 8, side: 4, rear: 4, top: 4, tFront: 4, tSide: 4, tRear: 4 },
	viewRange: 520,
	camo: 0.05,
	hidden: true,
	air: {
		cruise: 52,
		min: 30,
		dive: 82,
		accel: 6,
		turn: 0.45,
		pitchRate: 0.85,
		bank: 1.0,
		span: 15,
		length: 11.5,
		bomb: { caliber: 500, pen: 70, dmg: 700, splash: 16 },
		rearm: 4,
	},
	shape: planeShape(11.5, 15),
}
