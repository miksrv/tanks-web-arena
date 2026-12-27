import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Pz. II Luchs (1943): thin fenders raised over the tracks, the superstructure between them with stowage bins hung on its
 * left side, big interleaved road wheels; a wide welded turret without a cupola, its sides
 * sloping in, and a wide rounded mantlet. Proportions from the drawing.
 */
export const luchs: TankDef = {
	id: 'luchs',
	nation: 'germany',
	role: 'light',
	engine: 'maybachSix',
	hp: 400,
	rating: 2.7,
	speed: 16,
	reverse: 6,
	accel: 6.5,
	hullTurn: 1.4,
	turretTurn: 1.2,
	gun: turretGun(GUNS.kwk38, 2.7, 0.39, 1.5),
	armor: { front: 35, side: 25, rear: 20, top: 15, tFront: 35, tSide: 25, tRear: 20 },
	viewRange: 410,
	sight: 3.4,
	viewSector: 70,
	camo: 0.26,
	shape: {
		hullL: 4.63,
		hullW: 2.5,
		hullH: 0.94,
		trackH: 0.92,
		turret: true,
		tW: 1.5,
		tL: 1.55,
		tH: 0.53,
		tZ: 0.07,
		gunLen: 1.55,
		gunR: 0.04,
		openTop: false,
		hullLook: {
			clearance: 0.4,
			lowerTail: { run: 0.5, knee: [-0.25, 0.51] },
			// The hull side up to the raised fenders, a low deck ahead of the superstructure at their height, the
			// superstructure from its vertical front plate to the tail
			outline: [
				[0.005, 0],
				[0.986, 0],
				[0.954, 0.465],
				[0.787, 0.465],
				[0.787, 1],
				[0.284, 1],
				[0.029, 0.94],
				[0.029, 0.3],
			],
			baseW: 0.72,
			roofW: 0.72,
			raisedFenders: 1.22,
			fenderBoxes: 3,
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[0.97, 0.8],
				[0.92, 1],
				[0.135, 1],
			],
			roofW: 0.8,
			plan: [0.6, 1, 0.84],
			mountY: 0.41,
			hatch: [0.17, -0.22],
		},
		gunLook: {
			mantlet: 'round',
			mantletW: 0.72,
			mantletH: 0.36,
			sleeve: 0.25,
			brake: 'single',
		},
		running: {
			kind: 'tracks',
			wheels: 5,
			wheelR: 0.33,
			span: 0.425,
			shift: 0.026,
			trackW: 0.36,
			trackZ: [0.428, -0.375],
			layout: 'interleaved',
			sprocket: 'front',
		},
	},
}
