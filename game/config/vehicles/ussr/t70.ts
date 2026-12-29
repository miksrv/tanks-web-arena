import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * T-70 (1942): GAZ light tank, welded faceted turret offset to the left, 45 mm gun, drive sprocket at the front.
 */
export const t70: TankDef = {
	id: 't70',
	nation: 'ussr',
	role: 'light',
	engine: 'gazTwin',
	hp: 420,
	rating: 2.5,
	crew: 2,
	speed: 13,
	reverse: 2.5,
	accel: 6,
	hullTurn: 1.3,
	turretTurn: 1.1,
	gun: turretGun(GUNS.k20, 2.4, 0.42, 1.6),
	armor: { front: 50, side: 25, rear: 20, top: 15, tFront: 45, tSide: 30, tRear: 25 },
	viewRange: 400,
	sight: 3.0,
	viewSector: 56,
	camo: 0.28,
	shape: {
		// The T-60's layout grown: a low hull, the engine on the right beside the turret, the tail sloping down
		hullL: 4.3,
		hullW: 2.4,
		hullH: 0.65,
		trackH: 0.98,
		turret: true,
		tW: 1.22,
		tL: 1.4,
		tH: 0.54,
		tZ: -0.18,
		gunLen: 1.45,
		gunR: 0.038,
		openTop: false,
		hullLook: {
			// One long upper front plate with the driver's hatch from the nose to the roof, a short sloping tail
			outline: [
				[0.025, 0],
				[0.887, 0],
				[0.695, 1],
				[0.18, 1],
				[0.03, 0.4],
			],
			glacis: { run: 0.38, drop: 0.19 },
			lowerNose: 0.2,
			clearance: 0.32,
			lowerTail: { run: 0.41 },
			sideEngine: { side: -1, louvres: true, muffler: 'fender' },
		},
		turretLook: {
			// Welded, six-sided in plan: a narrow front plate, the sides opening out to the middle, all plates sloped
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.75, 1],
				[0.2, 1],
			],
			roofW: 0.64,
			plan: [0.66, 0.58],
			x: 0.29,
			mountY: 0.55,
			hatch: [0, 0.02],
		},
		gunLook: {
			// 20-K: a rounded mantlet over the whole front plate, a thick armoured sleeve round the barrel's root
			mantlet: 'round',
			mantletW: 0.55,
			brake: 'none',
			sleeve: 0.28,
		},
		running: {
			kind: 'tracks',
			wheels: 5,
			wheelR: 0.25,
			span: 0.5,
			trackZ: [0.439, -0.439],
			trackW: 0.34,
			rollers: 3,
			sprocket: 'front',
		},
	},
}
