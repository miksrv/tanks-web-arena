import { GUNS, turretGun } from '../../guns'
import type { TankDef } from '../../types'
import { KV1_MANTLET, KV1_TURRET, kv1 } from '../ussr/kv1'

/**
 * Pz.Kpfw. KV-1 753(r): captured KV-1 in German service (1942–43), rearmed with a 75 mm KwK 40 L/48 with a muzzle
 * brake, with a commander's cupola. Hull, turret and armour as on the Soviet KV-1; German optics see slightly farther.
 */
export const kv1r: TankDef = {
	id: 'kv1r',
	nation: 'germany',
	role: 'heavy',
	engine: 'v2Heavy',
	hp: 1100,
	rating: 5,
	speed: 8.5,
	reverse: 3.5,
	accel: 2.4,
	hullTurn: 0.6,
	turretTurn: 0.55,
	gun: turretGun(GUNS.kwk40, 4.4, 0.38, 2.3),
	armor: { front: 95, side: 75, rear: 70, top: 30, tFront: 95, tSide: 75, tRear: 75 },
	viewRange: 350,
	sight: 3.4,
	viewSector: 52,
	camo: 0.07,
	// The Soviet KV-1 as it was captured: its hull, turret and gun mount; the German gun and cupola
	shape: {
		...kv1.shape,
		gunLen: 2.85,
		gunR: 0.06,
		turretLook: { ...KV1_TURRET, cupola: [0.2, -0.22] },
		gunLook: { ...KV1_MANTLET, brake: 'double' },
	},
}
