import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { CASEMATE_152 } from './casemate152'
import { KV_SPG_HULL } from './kvHull'

/**
 * SU-152 (1943): KV-1S chassis with a large casemate, 152 mm ML-20S with a long recoil-cylinder armour jacket and a
 * slotted muzzle brake.
 */
export const su152: TankDef = {
	id: 'su152',
	nation: 'ussr',
	role: 'td',
	engine: 'v2Heavy',
	hp: 950,
	rating: 6,
	speed: 9.5,
	reverse: 2,
	accel: 3,
	hullTurn: 0.7,
	turretTurn: 0.4,
	gun: { ...casemateGun(GUNS.ml20, 16, 0.55, 3.4, 0.17), splash: 5 },
	armor: { front: 75, side: 60, rear: 60, top: 25, tFront: 75, tSide: 60, tRear: 60 },
	viewRange: 340,
	sight: 3.2,
	marks: 'chevrons',
	camo: 0.2,
	shape: {
		...KV_SPG_HULL,
		...CASEMATE_152,
		tL: 2.9,
		tH: 0.78,
		tZ: 0.9,
		tW: 3.1,
		// The front plate leans well back; the casemate narrows in plan toward it over the gun's big housing
		turretLook: {
			...CASEMATE_152.turretLook,
			outline: [
				[0, 0],
				[1, 0],
				[0.845, 1],
				[0.04, 1],
			],
			plan: [0.5, 0.7],
			housing: { len: 0.9, w: 0.34 },
		},
		gunLen: 3.5,
		gunR: 0.1,
		gunLook: {
			mantlet: 'none',
			brake: 'multi',
			sleeve: 1.3,
		},
	},
}
