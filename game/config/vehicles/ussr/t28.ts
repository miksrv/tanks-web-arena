import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * T-28 (1935): the big three-turreted medium tank: the main turret with the short 76 mm KT-28 and the frame aerial
 * round it, two machine-gun turrets on the front deck either side of the driver (they turn, they do not fire), the
 * suspension of twelve small road wheels a side behind armoured screens, a big idler high in front and the drive
 * sprocket at the rear. Thin armour and a slow shell; tall and long, easy to see.
 */
export const t28: TankDef = {
	id: 't28',
	nation: 'ussr',
	role: 'medium',
	engine: 'v2',
	hp: 650,
	rating: 3,
	speed: 11,
	reverse: 4,
	accel: 3.8,
	hullTurn: 0.85,
	turretTurn: 0.8,
	gun: turretGun(GUNS.kt28, 3.6, 0.5, 2.0),
	armor: { front: 30, side: 20, rear: 20, top: 15, tFront: 20, tSide: 20, tRear: 20 },
	viewRange: 370,
	sight: 2.8,
	viewSector: 50,
	camo: 0.08,
	shape: {
		hullL: 7.28,
		hullW: 2.8,
		hullH: 0.958,
		trackH: 1.42,
		turret: true,
		tW: 1.8,
		tL: 2.36,
		tH: 0.63,
		tZ: 0.36,
		gunLen: 0.95,
		gunR: 0.06,
		openTop: false,
		hullLook: {
			// The nose plate up to the low front deck the machine-gun turrets stand on, the raised fighting compartment
			// under the main turret, the engine deck lower behind it, the rear plate
			outline: [
				[0.004, 0],
				[1, 0],
				[0.922, 0.14],
				[0.695, 0.14],
				[0.695, 1],
				[0.43, 1],
				[0.43, 0.73],
				[0.19, 0.73],
				[0.012, 0.53],
			],
			baseW: 0.7,
			roofW: 0.7,
			skirts: 'low',
			engineDeck: [0.02, 0.42],
			tarp: true,
			mgTurrets: { x: 0.72, z: 1.92, r: 0.5, h: 0.53 },
		},
		turretLook: {
			kind: 'round',
			facets: 12,
			roofW: 0.94,
			bustle: 0.6,
			mountY: 0.52,
			twinHatches: true,
			railAntenna: true,
		},
		gunLook: {
			// The KT-28 in its armoured box: a short barrel ahead of a deep mantlet
			mantlet: 'box',
			mantletW: 0.3,
			mantletH: 0.4,
			mantletD: 0.5,
			brake: 'none',
		},
		running: {
			kind: 'tracks',
			wheels: 12,
			wheelR: 0.17,
			span: 0.703,
			trackW: 0.4,
			trackZ: [0.5, -0.52],
			rollers: 4,
			sprocket: 'rear',
		},
	},
}
