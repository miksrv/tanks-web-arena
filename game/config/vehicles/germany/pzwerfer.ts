import { rockets } from '../../guns'
import type { TankDef } from '../../types'

/**
 * Panzerwerfer 42 (1943): the armoured Opel Maultier half-track: a lorry's big front wheels under an armoured bonnet,
 * the raised driver's cab behind it, the long body six-sided seen from the front, a short track of four road wheels in
 * pairs under its rear; the ten-tube Nebelwerfer on a pedestal on the body roof at the rear.
 */
export const pzwerfer: TankDef = {
	id: 'pzwerfer',
	nation: 'germany',
	role: 'spg',
	engine: 'opel',
	hp: 320,
	rating: 4,
	speed: 14,
	reverse: 4.5,
	accel: 4.5,
	hullTurn: 1.0,
	turretTurn: 0.4,
	gun: rockets('nebelwerfer', 150, 240, 32, 1.5, 4.8, 7, 0.22, 10, 0.785, 6.3), // tubes up to +45°, 10 rockets in 6.3 s
	armor: { front: 10, side: 8, rear: 8, top: 8, tFront: 8, tSide: 8, tRear: 8 },
	viewRange: 320,
	camo: 0.22,
	shape: {
		hullL: 6.0,
		hullW: 2.2,
		hullH: 1.515,
		trackH: 0.84,
		turret: false,
		tW: 1.6,
		tL: 1.8,
		tH: 0.45,
		tZ: -1.6,
		gunLen: 1.6,
		gunR: 0.087,
		openTop: false,
		launcher: 'tubes',
		hullLook: {
			// The nose and the bonnet, the cab's windscreen plate up to its roof, the body roof lower behind it, the rear
			// plate sloping down to the tail
			outline: [
				[0.015, 0],
				[1, 0],
				[1, 0.45],
				[0.977, 0.62],
				[0.71, 0.755],
				[0.679, 1],
				[0.55, 1],
				[0.514, 0.709],
				[0.123, 0.709],
				[0.005, 0.1],
			],
			baseW: 0.6,
			roofW: 0.62,
			waist: { y: 0.38, w: 0.99 },
			clearance: 0.5,
			visors: true,
		},
		running: {
			kind: 'halftrack',
			wheels: 4,
			wheelR: 0.28,
			layout: 'paired',
			pairGap: 1.99,
			span: 0.577,
			shift: 0.005,
			trackW: 0.32,
			frontAxle: 0.365,
			frontWheelR: 0.5,
			trackZ: [0.101, -0.463],
			sprocket: 'front',
		},
	},
}
