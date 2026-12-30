import { GUNS, casemateGun } from '../../guns'
import type { TankDef } from '../../types'

/**
 * T48 (Lend-Lease, 1943; the SU-57 in Soviet service, the id keeps that name): an M3 half-track with a long 57 mm gun
 * behind a winged shield in the open body, firing over the cab and the bonnet. Fast, with a quick hard-hitting gun
 * for its size and armour that stops only rifle fire.
 */
export const su57: TankDef = {
	id: 'su57',
	nation: 'ussr',
	paint: 'allied_olive',
	role: 'td',
	engine: 'white',
	hp: 300,
	rating: 3.5,
	speed: 16,
	reverse: 2.5,
	accel: 5,
	hullTurn: 1.0,
	turretTurn: 0.6,
	gun: casemateGun(GUNS.m1, 2.9, 0.34, 1.7, 0.45),
	armor: { front: 13, side: 7, rear: 7, top: 5, tFront: 16, tSide: 7, tRear: 7 },
	viewRange: 370,
	sight: 3.6,
	marks: 'allied',
	camo: 0.3,
	shape: {
		hullL: 6.0,
		hullW: 2.2,
		hullZ: [-2.75, 3.25], // the body ends short of the tail, the bonnet reaches past the nose
		hullH: 0.95,
		trackH: 0.7,
		turret: false,
		// The casemate is the open armoured body behind the cab, its top as high as the windscreen armour
		tW: 2.2,
		tL: 2.94,
		tH: 0.55,
		tZ: -1.23,
		gunLen: 1.85,
		gunR: 0.04,
		openTop: true,
		hullLook: {
			outline: [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			],
			bonnet: { len: 1.79, w: 0.68 },
		},
		turretLook: {
			kind: 'welded',
			outline: [
				[0, 0],
				[1, 0],
				[1, 1],
				[0, 1],
			],
			mountY: 1, // the trunnions level with the body's top edge, the barrel over the cab and the bonnet
		},
		gunLook: {
			mantlet: 'shield',
			mantletW: 0.39,
			brake: 'none',
			wings: { len: 1.05, h: 0.4 },
		},
		running: {
			kind: 'halftrack',
			wheels: 4,
			wheelR: 0.16,
			span: 0.39,
			frontAxle: 0.39,
			frontWheelR: 0.49,
			trackZ: [0.015, -0.39],
			bandH: 1.1,
			trackW: 0.35,
			sprocket: 'front',
		},
	},
}
