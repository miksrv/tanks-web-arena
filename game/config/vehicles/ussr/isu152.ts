import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { CASEMATE_152 } from './casemate152'
import { IS_HULL } from './isHull'

/**
 * ISU-152 (1943): IS chassis with a tall, thick-walled casemate at the front, 152 mm ML-20S in a massive cast mantlet
 * with a slotted muzzle brake. The Soviet heavy assault gun: armour and hit points over the SU-152's.
 */
export const isu152: TankDef = {
	id: 'isu152',
	nation: 'ussr',
	role: 'td',
	engine: 'v2Heavy',
	hp: 1300,
	rating: 7,
	speed: 9.7,
	reverse: 2,
	accel: 2.6,
	hullTurn: 0.6,
	turretTurn: 0.4,
	gun: { ...casemateGun(GUNS.ml20, 14.5, 0.5, 3.2, 0.17), splash: 5 },
	armor: { front: 120, side: 90, rear: 60, top: 30, tFront: 120, tSide: 90, tRear: 60 },
	viewRange: 340,
	sight: 3.4,
	marks: 'chevrons',
	camo: 0.12,
	shape: {
		...IS_HULL,
		...CASEMATE_152,
		// The IS-2's hull under a casemate as wide as the fenders, its plates down to them, narrowing in plan toward the
		// front plate, which carries the glacis on
		tL: 3.2,
		tH: 0.85,
		tZ: 1.2,
		tW: 2.88,
		gunLen: 3.15,
		gunR: 0.1,
		turretLook: {
			...CASEMATE_152.turretLook,
			outline: [
				[0, 0],
				[1, 0],
				[0.83, 1],
				[0.02, 1],
			],
			roofW: 0.8,
			plan: [0.64, 0.78],
			toFenders: true,
			cupola: [-0.28, 0.06],
			hatch: [0.16, 0.11],
			mountY: 0.3,
			x: -0.3,
		},
		gunLook: {
			// ML-20S: a massive rounded cast mantlet, the thick recoil sleeve in front of it, a slotted muzzle brake
			mantlet: 'round',
			mantletW: 0.31,
			mantletH: 0.8,
			sleeve: 0.6,
			brake: 'multi',
		},
	},
}
