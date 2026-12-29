import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { PZ38_CHASSIS } from './pz38Chassis'

/**
 * Pz. 38(t) Ausf. G (1941): the Czech LT vz. 38 in German service: four big road wheels a side, the riveted
 * superstructure between the fenders behind a low nose deck, the engine deck falling to the tail; the driver on the
 * right, the bow machine gun left of him; a riveted turret with upright front and rear plates, the commander's
 * cupola on the left of its roof, the 37 mm KwK 38(t). The face-hardened 50 mm front of the late series, thin sides.
 * Proportions from the drawing.
 */
export const pz38t: TankDef = {
	id: 'pz38t',
	nation: 'germany',
	role: 'light',
	engine: 'praga',
	hp: 380,
	rating: 2.4,
	speed: 11.7,
	reverse: 2.3,
	accel: 5.5,
	hullTurn: 1.3,
	turretTurn: 1.2,
	gun: turretGun(GUNS.kwk38t, 1.9, 0.4, 1.5),
	armor: { front: 50, side: 30, rear: 20, top: 10, tFront: 50, tSide: 30, tRear: 25 },
	viewRange: 390,
	sight: 3.2,
	viewSector: 62,
	camo: 0.3,
	shape: {
		...PZ38_CHASSIS,
		hullH: 0.685,
		turret: true,
		tW: 1.4,
		tL: 1.83,
		tH: 0.55,
		tZ: -0.02,
		gunLen: 1.2,
		gunR: 0.03,
		openTop: false,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.39 },
			// The nose, the low deck over the transmission up to the upright driver's plate, the roof, the engine deck a
			// little lower behind it and falling to the rear plate
			outline: [
				[0.045, 0],
				[0.95, 0],
				[0.945, 0.12],
				[0.767, 0.33],
				[0.767, 1],
				[0.362, 1],
				[0.36, 0.9],
				[0.152, 0.9],
				[0.06, 0.26],
			],
			baseW: 0.66,
			roofW: 0.66,
			bowMg: true,
			driverRight: true,
		},
		turretLook: {
			kind: 'welded',
			// The front plate leaning a little back, the roof falling to the rear plate
			outline: [
				[0, 0],
				[1, 0],
				[0.93, 1],
				[0.5, 1],
				[0.043, 0.84],
			],
			roofW: 0.88,
			plan: [0.6, 0.62, 0.8],
			mountY: 0.55,
			cupola: [0.15, 0.03],
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.3,
			sleeve: 0.25,
			brake: 'none',
		},
	},
}
