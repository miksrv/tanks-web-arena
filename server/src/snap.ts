import { AMMO, type AmmoId } from '@game/config'
import { F, type TankSnap } from '@game/protocol'
import type { Tank } from '@game/tank/tank'

// How the battle's numbers are written into a snapshot: rounded, so a message stays short.

export const r2 = (v: number) => Math.round(v * 100) / 100
export const r3 = (v: number) => Math.round(v * 1000) / 1000

/** The shell's id by its definition (a shot carries the definition). */
export const ammoId = (a: (typeof AMMO)[AmmoId]): AmmoId =>
	(Object.keys(AMMO) as AmmoId[]).find((id) => AMMO[id] === a) ?? 'ap'

/** A vehicle as every person who sees it gets it. */
export function tankSnap(t: Tank): TankSnap {
	const flags =
		(t.alive ? F.alive : 0) |
		(t.burning > 0 ? F.burning : 0) |
		(t.tracked > 0 ? F.tracked : 0) |
		(t.shield > 0 ? F.shield : 0)
	return [
		r2(t.pos.x),
		r2(t.pos.z),
		r3(t.yaw),
		r3(t.turretYaw),
		r3(t.gunPitch),
		r2(t.speed),
		r3(t.yawRate),
		Math.round(t.hp),
		flags,
		t.kills,
		Math.round(t.damageDealt),
	]
}
