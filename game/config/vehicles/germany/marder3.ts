import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'
import { PZ38_CHASSIS } from './pz38Chassis'

/**
 * Marder III (1942–43): Pz. 38(t) chassis with four large road wheels; the look of the Ausf. H (Sd.Kfz. 138): a tall open
 * fighting compartment over the middle, closing in round the gun at its front, open behind into a low bay. The gun is
 * the 76 mm Pak 36(r) of the Sd.Kfz. 139: a long thin barrel reaching well past the nose, a double muzzle brake.
 */
export const marder3: TankDef = {
	id: 'marder3',
	nation: 'germany',
	role: 'td',
	engine: 'praga',
	hp: 420,
	rating: 4,
	speed: 12,
	reverse: 2.3,
	accel: 5,
	hullTurn: 1.1,
	turretTurn: 0.5,
	gun: casemateGun(GUNS.pak36r, 4.4, 0.34, 1.9, 0.28),
	armor: { front: 50, side: 12, rear: 10, top: 5, tFront: 15, tSide: 10, tRear: 8 },
	viewRange: 370,
	sight: 3.8,
	camo: 0.36,
	shape: {
		...PZ38_CHASSIS,
		hullH: 0.483,
		turret: false,
		tW: 2.15,
		tL: 2.35,
		tH: 1.25,
		tZ: 0.31,
		gunLen: 3.6,
		gunR: 0.045,
		openTop: true,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.39 },
			outline: [
				[0, 0],
				[1, 0],
				[1, 0.6],
				[0.98, 1],
				[0.01, 1],
				[0, 0.6],
			],
		},
		turretLook: {
			// A tall fighting compartment over the middle, its front closing in round the gun, a low open bay behind
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.766, 0.9],
				[0.745, 1],
				[0.255, 1],
				[0.136, 0.8],
				[0.044, 0.5],
				[0, 0.34],
			],
			roofW: 0.7,
			plan: [0.553, 0.4],
			mountY: 0.64,
			rearBay: { len: 1.275, h: 0.435 },
		},
		gunLook: {
			mantlet: 'box',
			mantletW: 0.14,
			mantletH: 0.5,
			mantletD: 0.4,
			brake: 'double',
		},
	},
}
