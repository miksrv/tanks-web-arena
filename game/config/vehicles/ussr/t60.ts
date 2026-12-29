import { GUNS, autocannon } from '../../guns'
import type { TankDef } from '../../types'

/**
 * T-60 (1941): small tank with an octagonal turret offset to the left and a 20 mm TNSh gun.
 */
export const t60: TankDef = {
	id: 't60',
	nation: 'ussr',
	role: 'light',
	engine: 'gaz',
	hp: 340,
	rating: 2,
	crew: 2,
	speed: 12,
	reverse: 2.5,
	accel: 6.5,
	hullTurn: 1.4,
	turretTurn: 1.3,
	gun: autocannon(GUNS.tnsh, 0.55, 0.5, 1.2),
	armor: { front: 35, side: 15, rear: 15, top: 10, tFront: 25, tSide: 15, tRear: 15 },
	viewRange: 390,
	sight: 2.8,
	viewSector: 54,
	camo: 0.34,
	shape: {
		// A low hull: the tracks stand nearly as high as the roof, the upper hull only a band over the fenders
		hullL: 4.1,
		hullW: 2.3,
		hullH: 0.55,
		trackH: 0.95,
		turret: true,
		tW: 1.15,
		tL: 1.15,
		tH: 0.48,
		tZ: -0.2,
		gunLen: 1.3,
		gunR: 0.022,
		openTop: false,
		hullLook: {
			// A low glacis between the tracks up to the driver's cab, the upper front plate from there to the roof
			outline: [
				[0.06, 0],
				[0.75, 0],
				[0.6, 1],
				[0.1, 1],
			],
			glacis: { run: 0.85, drop: 0.25 },
			lowerNose: 0.35,
			clearance: 0.3,
			lowerTail: { run: 0.47 },
			cab: { w: 0.4, len: 0.6 },
			sideEngine: { side: -1 },
		},
		turretLook: {
			kind: 'round',
			facets: 8,
			roofW: 0.6,
			x: 0.33,
			// One big round hatch in the middle of the roof, a little behind the centre
			hatch: [0, -0.05],
		},
		gunLook: {
			// TNSh-20: a thick jacket over the recoiling part ahead of the mantlet, a thin long barrel
			mantlet: 'box',
			mantletW: 0.5,
			brake: 'none',
			sleeve: 0.39,
		},
		running: {
			kind: 'tracks',
			wheels: 4,
			wheelR: 0.22,
			trackW: 0.32,
			span: 0.508,
			trackZ: [0.452, -0.452],
			rollers: 3,
			sprocket: 'front',
		},
	},
}
