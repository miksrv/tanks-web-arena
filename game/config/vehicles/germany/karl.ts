import { howitzer } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Karl-Gerät 040 (1941, at Sevastopol in 1942): the 60 cm siege mortar on its own tracked carrier, 11 m long; eleven
 * small road wheels a side under a long box hull with a flat deck, the mortar in its cradle on the middle of it,
 * between low walls. A stubby barrel with a huge bore over a cradle block as wide as a lorry; the breech sinks into
 * the hull as it rises (up to +70°, ±4° of traverse). Before it fires, the crew lets the hull down onto the ground
 * (`SIEGE`): set up it does not drive. An experiment, offered to nobody for now (`hidden`).
 * Measured off the 1:200 model in `stl-refs/karl/`.
 */
export const karl: TankDef = {
	id: 'karl',
	nation: 'germany',
	role: 'spg',
	engine: 'hl230',
	hp: 1500,
	rating: 7,
	speed: 2.2,
	reverse: 0.5,
	accel: 0.5,
	hullTurn: 0.18,
	turretTurn: 0.08,
	gun: { ...howitzer('karl', 600, 200, 1100, 35, 0.75, 7, 12, 0.07, 1.22), siege: true, rounds: 6, elevRate: 0.3 },
	armor: { front: 30, side: 20, rear: 15, top: 10, tFront: 80, tSide: 40, tRear: 20 },
	viewRange: 300,
	camo: 0,
	hidden: true,
	shape: {
		hullL: 11.2,
		hullW: 3.1,
		hullH: 1.19,
		trackH: 1.2,
		turret: false,
		// The cradle: low walls round the mortar's breech, its trunnions at their front
		tW: 1.7,
		tL: 3.4,
		tH: 0.55,
		tZ: -1.15,
		gunLen: 3,
		gunR: 0.4,
		openTop: true,
		hullLook: {
			clearance: 0.45,
			lowerTail: { run: 0.3 },
			outline: [
				[0, 0],
				[1, 0],
				[1, 0.75],
				[0.985, 1],
				[0.015, 1],
				[0, 0.75],
			],
			// A narrow upper hull between walkways over the tracks, handrails along their outer edges
			baseW: 0.64,
			roofW: 0.6,
			railings: { h: 1.2 },
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			],
			mountY: 0.3,
		},
		gunLook: {
			// The mortar's body round the barrel, rising and falling with it
			mantlet: 'box',
			mantletW: 0.82,
			mantletH: 1.9,
			mantletD: 1.35,
			brake: 'none',
			bore: true,
		},
		running: {
			kind: 'tracks',
			wheels: 11,
			wheelR: 0.27,
			span: 0.73,
			rollers: 6,
			sprocket: 'rear',
		},
	},
}
