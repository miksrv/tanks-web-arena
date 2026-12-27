import { planeShape } from '../../air'
import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Il-2 (1942): the armoured attack aircraft, the "flying tank": its engine and cockpit inside a steel shell, so it
 * takes more than the Ju 87 does; two 23 mm VYa cannons in the wings and one heavy bomb under it.
 */
export const il2: TankDef = {
	id: 'il2',
	nation: 'ussr',
	role: 'light',
	engine: 'white',
	hp: 560,
	rating: 4,
	speed: 50,
	reverse: 0,
	accel: 6,
	hullTurn: 0.42,
	turretTurn: 0,
	crew: 2,
	gun: {
		...turretGun(GUNS.vya23, 999, 0.2, 0.5, -0.5, 0.5),
		arc: 0,
		magazine: { size: 300, rate: 8 },
		rounds: 300,
	},
	armor: { front: 12, side: 6, rear: 6, top: 6, tFront: 6, tSide: 6, tRear: 6 },
	viewRange: 520,
	camo: 0.05,
	hidden: true,
	air: {
		cruise: 50,
		min: 32,
		dive: 75,
		accel: 6,
		turn: 0.42,
		pitchRate: 0.8,
		bank: 1.0,
		span: 14.6,
		length: 11.6,
		bomb: { caliber: 250, pen: 60, dmg: 600, splash: 14 },
		rearm: 4,
	},
	shape: planeShape(11.6, 14.6),
}
