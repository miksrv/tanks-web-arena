import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Valentine Mk III (1941), sent to the USSR under Lend-Lease: a small, low infantry tank with thick armour all round
 * and a slow engine; a bogie of three road wheels at each end (a big one outermost, two small inside it), three return
 * rollers, the drive sprocket at the rear; the turret with the 40 mm 2-pounder in a rounded mantlet.
 */
export const valentine: TankDef = {
	id: 'valentine',
	nation: 'ussr',
	paint: 'allied_olive',
	role: 'medium',
	engine: 'gm6046',
	hp: 540,
	rating: 3,
	speed: 7.5,
	reverse: 1.8,
	accel: 3.5,
	hullTurn: 1.05,
	turretTurn: 1.0,
	gun: turretGun(GUNS.qf2, 2.0, 0.36, 1.5),
	armor: { front: 60, side: 60, rear: 55, top: 15, tFront: 65, tSide: 60, tRear: 60 },
	viewRange: 360,
	sight: 3.2,
	marks: 'allied',
	viewSector: 48,
	camo: 0.24,
	shape: {
		hullL: 5.3,
		hullW: 2.63,
		hullH: 0.717,
		trackH: 0.99,
		turret: true,
		tW: 1.45,
		tL: 1.7,
		tH: 0.52,
		tZ: 0.46,
		gunLen: 1.45,
		gunR: 0.035,
		openTop: false,
		hullLook: {
			clearance: 0.46,
			lowerTail: { run: 0.13, knee: [0.03, 0.57] },
			// The low nose plate up to the driver's upright front plate, the flat roof, the engine deck falling to the tail
			outline: [
				[0.004, 0],
				[0.995, 0],
				[0.848, 0.36],
				[0.843, 1],
				[0.225, 1],
				[0.115, 0.52],
				[0.037, 0.36],
			],
			baseW: 0.6,
			roofW: 0.6,
		},
		turretLook: {
			kind: 'round',
			facets: 12,
			roofW: 1,
			bustle: 0.3,
			mountY: 0.46,
			hatch: [0.2, -0.05],
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.35,
			brake: 'none',
		},
		running: {
			kind: 'tracks',
			wheels: 6,
			wheelR: 0.22,
			layout: 'triples',
			span: 0.567,
			shift: -0.03,
			trackW: 0.36,
			trackZ: [0.475, -0.504],
			rollers: 3,
			sprocket: 'rear',
		},
	},
}
