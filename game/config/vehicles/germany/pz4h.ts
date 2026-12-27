import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { PZ4_CHASSIS } from './pz4Chassis'

/**
 * Pz. IV H (1943): the Pz. IV J's upgrade (`pz4j`): stepped front with spare track links, side doors in the turret,
 * eight road wheels on bogies, 75 mm KwK 40 L/48 with a double-baffle muzzle brake, and Schürzen on the hull sides and
 * around the turret: heavier and slower, next to nothing against AP, but HE bursts on them and its fragments wound the
 * crew and reach the ammunition less often.
 */
export const pz4h: TankDef = {
	id: 'pz4h',
	nation: 'germany',
	role: 'medium',
	engine: 'hl120',
	hp: 720,
	rating: 4.5,
	// Five tonnes of Schürzen over the J: slower to get going and to turn
	speed: 11.0,
	reverse: 4.3,
	accel: 3.7,
	hullTurn: 0.9,
	turretTurn: 0.85,
	gun: turretGun(GUNS.kwk40, 4.3, 0.36, 2.0),
	armor: { front: 85, side: 35, rear: 25, top: 20, tFront: 55, tSide: 35, tRear: 30 },
	viewRange: 390,
	sight: 3.8,
	viewSector: 60,
	camo: 0.14,
	shape: {
		...PZ4_CHASSIS,
		hullH: 0.894,
		turret: true,
		tW: 1.85,
		tL: 1.75,
		tH: 0.6,
		tZ: -0.04,
		gunLen: 2.85,
		gunR: 0.06,
		openTop: false,
		hullLook: {
			clearance: 0.42,
			lowerTail: { run: 0.5 },
			bowMg: true,
			outline: [
				[0.006, 0],
				[0.985, 0],
				[0.98, 0.22],
				[0.818, 0.31],
				[0.818, 1],
				[0.11, 1],
				[0.087, 0.97],
				[0.006, 0.06],
			],
			baseW: 0.78,
			roofW: 0.78,
			spareTracks: true,
			skirts: 'tall',
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[1, 0.55],
				[0.92, 1],
				[0.05, 1],
				[0, 0.85],
			],
			roofW: 0.72,
			plan: [0.55, 0.65],
			mountY: 0.57,
			cupola: [0, -0.3],
			stowage: 0.85,
			sideDoors: true,
			skirts: true,
		},
		gunLook: {
			mantlet: 'box',
			mantletW: 0.4,
			mantletH: 0.43,
			mantletD: 0.25,
			sleeve: 0.5,
			brake: 'double',
		},
	},
}
