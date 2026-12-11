import { GUNS, autocannon } from '../../guns'
import type { TankDef } from '../../types'
import { PZ2_RUNNING } from './pz2Chassis'

/**
 * Pz. II C (1938; id `pz2f`, kept for the statistics): a low stepped hull, the superstructure between the fenders
 * behind a short low glacis, five big road wheels on leaf springs with four return rollers, a front sprocket and a
 * spoked idler; the turret off to the left, its sides sloping in and narrowing to the front and the rear, a round
 * nose round the 20 mm KwK 30 and a two-piece hatch in the roof. Proportions from the drawing.
 */
export const pz2f: TankDef = {
	id: 'pz2f',
	nation: 'germany',
	role: 'light',
	engine: 'maybachSix',
	hp: 330,
	rating: 2,
	crew: 3,
	speed: 11,
	reverse: 4.5,
	accel: 6,
	hullTurn: 1.35,
	turretTurn: 1.3,
	gun: autocannon(GUNS.kwk30, 0.55, 0.48, 1.2),
	armor: { front: 35, side: 20, rear: 15, top: 10, tFront: 30, tSide: 15, tRear: 15 },
	viewRange: 380,
	sight: 3.2,
	viewSector: 66,
	camo: 0.32,
	shape: {
		hullL: 4.7,
		hullW: 2.2,
		hullH: 0.59,
		trackH: 1.08,
		turret: true,
		tW: 1.45,
		tL: 1.46,
		tH: 0.47,
		tZ: 0.28,
		gunLen: 0.95,
		gunR: 0.03,
		openTop: false,
		hullLook: {
			// The superstructure: a vertical front plate, the roof falling a little toward the tail; the low glacis ahead
			outline: [
				[0.025, 0],
				[0.775, 0],
				[0.775, 1],
				[0.35, 1],
				[0.075, 0.85],
				[0.025, 0.7],
			],
			baseW: 0.66,
			roofW: 0.66,
			glacis: { run: 0.95, drop: 0.11 },
		},
		turretLook: {
			kind: 'welded',
			// A round nose over the gun, the roof falling slightly toward it, the rear plate leaning back
			outline: [
				[0.02, 0],
				[0.75, 0],
				[0.94, 0.11],
				[0.99, 0.34],
				[0.976, 0.53],
				[0.87, 0.77],
				[0.65, 1],
				[0.084, 1],
			],
			roofW: 0.65,
			plan: [0.4, 0.79, 0.66],
			x: 0.15,
			mountY: 0.47,
			hatch: [-0.05, -0.14],
		},
		gunLook: {
			mantlet: 'box',
			mantletW: 0.48,
			mantletH: 0.24,
			mantletD: 0.12,
			sleeve: 0.35,
			brake: 'single',
		},
		running: { ...PZ2_RUNNING, span: 0.515, shift: -0.007, rollers: 4 },
	},
}
