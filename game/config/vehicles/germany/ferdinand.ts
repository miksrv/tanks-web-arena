import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Ferdinand (1943): a long hull, its upper front plate leaning a little back over a short lower one; the big casemate over the rear
 * half, its plates leaning in on every side, the 88 mm Pak 43/2 L/71 in a ball mount high in its front plate; Porsche
 * running gear: six big road wheels in pairs on three bogies, no return rollers, a toothed idler at the front and the
 * drive sprocket at the rear.
 */
export const ferdinand: TankDef = {
	id: 'ferdinand',
	nation: 'germany',
	role: 'td',
	engine: 'porsche',
	hp: 1400,
	rating: 7,
	speed: 7,
	reverse: 1.5,
	accel: 2,
	hullTurn: 0.5,
	turretTurn: 0.35,
	gun: casemateGun(GUNS.pak43, 7.2, 0.3, 2.3, 0.24),
	armor: { front: 200, side: 80, rear: 80, top: 30, tFront: 200, tSide: 80, tRear: 80 },
	viewRange: 350,
	sight: 4.4,
	camo: 0.05,
	shape: {
		hullL: 6.8,
		hullW: 3.4,
		hullH: 0.936,
		trackH: 1.2,
		turret: false,
		tW: 3.14,
		tL: 3.58,
		tH: 1.15,
		tZ: -1.57,
		gunLen: 4.46,
		gunR: 0.07,
		openTop: false,
		hullLook: {
			clearance: 0.49,
			lowerTail: { run: 0.47 },
			// The upper front plate leaning a little back over a short sloped lower one; behind it the deck up to the casemate
			outline: [
				[0.02, 0],
				[0.9, 0],
				[0.95, 0.34],
				[0.95, 0.36],
				[0.928, 1],
				[0, 1],
				[0, 0.28],
			],
			// Over the tracks, its upright sides carried on by the casemate's plates; the bevelled front corners seen from above
			baseW: 0.924,
			roofW: 0.924,
			plan: [0.838, 0.665],
		},
		turretLook: {
			kind: 'welded',
			// Front and rear plates leaning in, the roof flat
			outline: [
				[0, 0],
				[1, 0],
				[0.92, 1],
				[0.1, 1],
			],
			roofW: 0.62,
			mountY: 0.48,
		},
		gunLook: {
			mantlet: 'ball',
			ballR: 0.3,
			brake: 'double',
		},
		running: {
			kind: 'tracks',
			wheels: 6,
			wheelR: 0.33,
			span: 0.551,
			shift: -0.007,
			layout: 'paired',
			pairGap: 2.24,
			rollers: 0,
			trackW: 0.64,
			trackZ: [0.45, -0.443],
			sprocket: 'rear',
		},
	},
}
