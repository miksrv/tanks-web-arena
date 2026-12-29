import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * BT-7 (1937): the fast tank on Christie suspension: four big road wheels a side with no return rollers, the idler in
 * front and the drive sprocket at the rear; a narrow hull between wide fenders closing to a pointed nose; the conical
 * turret with a bustle and the 45 mm 20-K in a rounded mantlet. Thin armour, the fastest vehicle on the field.
 */
export const bt7: TankDef = {
	id: 'bt7',
	nation: 'ussr',
	role: 'light',
	engine: 'v2',
	hp: 400,
	rating: 2.3,
	crew: 3,
	speed: 16.8,
	reverse: 3,
	accel: 7,
	hullTurn: 1.25,
	turretTurn: 1.1,
	gun: turretGun(GUNS.k20, 2.4, 0.44, 1.7),
	armor: { front: 22, side: 15, rear: 15, top: 10, tFront: 20, tSide: 15, tRear: 15 },
	viewRange: 380,
	sight: 3.0,
	viewSector: 56,
	camo: 0.26,
	shape: {
		hullL: 5.5,
		hullW: 2.29,
		hullH: 0.856,
		trackH: 0.95,
		turret: true,
		tW: 1.47,
		tL: 1.93,
		tH: 0.63,
		tZ: 0.43,
		gunLen: 1.35,
		gunR: 0.04,
		openTop: false,
		hullLook: {
			clearance: 0.4,
			lowerTail: { run: 0.29, knee: [-0.08, 0.6] },
			// The rear plate sloping in at the bottom, the flat roof over the engine and fighting compartment, the long
			// nose plate falling to the point between the idlers
			outline: [
				[0.005, 0],
				[0.99, 0],
				[1, 0.12],
				[0.81, 1],
				[0.053, 1],
				[0.048, 0.47],
				[0.002, 0.05],
			],
			baseW: 0.71,
			roofW: 0.71,
			plan: [0.68, 0.4],
		},
		turretLook: {
			kind: 'round',
			facets: 12,
			roofW: 0.74,
			bustle: 0.45,
			mountY: 0.52,
			twinHatches: true,
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.42,
			brake: 'none',
		},
		running: {
			kind: 'tracks',
			wheels: 4,
			wheelR: 0.39,
			span: 0.53,
			shift: 0.002,
			trackW: 0.27,
			trackZ: [0.469, -0.469],
			rollers: 0,
			sprocket: 'rear',
		},
	},
}
