import { ZONES, type TankDef } from '../config'
import { OBB } from '../world/obb'
import type { Tank } from './tank'
import type { TankView } from './tankView'

/**
 * A vehicle's hit boxes: hull, turret (or casemate), the commander's cupola on its roof if it has one, and the low
 * open bay behind a casemate (`TurretLook.rearBay`, Marder III), which counts as the casemate.
 */
export function createBoxes(def: TankDef, view: TankView) {
	const s = def.shape
	const r = ZONES.cupolaR
	const hullTop = view.hullTop
	const { z0, z1 } = view.silhouette
	const bay = s.turret ? undefined : s.turretLook?.rearBay
	return {
		hull: new OBB(0, 0, s.hullW / 2, (z1 - z0) / 2, 0, 0, hullTop),
		turret: new OBB(0, 0, s.tW / 2, s.tL / 2, 0, hullTop, hullTop + s.tH),
		cupola: s.turretLook?.cupola && !s.openTop ? new OBB(0, 0, r, r, 0, 0, ZONES.cupolaH) : null,
		bay: bay ? new OBB(0, 0, s.tW / 2, bay.len / 2, 0, hullTop, hullTop + bay.h) : null,
	}
}

/** Move the boxes onto the tank's pose (hull heading, turret traverse). */
export function placeBoxes(t: Tank) {
	const s = t.def.shape
	const top = t.view.hullTop
	// The hull box may lie unevenly about the origin (tracks reaching past the tail, a lorry's long nose)
	const mid = (t.view.silhouette.z0 + t.view.silhouette.z1) / 2
	t.hullBox.set(t.pos.x + t.fx * mid, t.pos.z + t.fz * mid, t.yaw)
	t.hullBox.y0 = t.pos.y
	t.hullBox.y1 = t.pos.y + top
	// The turret ring may sit off the centre line (+x = the hull's left, i.e. (fz, −fx) in the world).
	const side = s.turret ? (s.turretLook?.x ?? 0) : 0
	const cx = t.pos.x + t.fx * s.tZ + t.fz * side
	const cz = t.pos.z + t.fz * s.tZ - t.fx * side
	t.turretBox.set(cx, cz, s.turret ? t.worldTurretYaw : t.yaw)
	t.turretBox.y0 = t.pos.y + top
	t.turretBox.y1 = t.pos.y + top + s.tH
	const cup = t.cupolaBox
	const at = s.turretLook?.cupola
	if (cup && at) {
		// Cupola at (x, z) as shares of the turret width and length from its centre, +x = the left
		const [ax, az] = t.turretBox.toWorld(at[0] * s.tW, at[1] * s.tL)
		cup.set(ax, az, t.turretBox.rot)
		cup.y0 = t.turretBox.y1 - 0.05
		cup.y1 = t.turretBox.y1 + ZONES.cupolaH
	}
	const bay = t.bayBox
	if (bay) {
		const bz = s.tZ - s.tL / 2 - bay.hd
		bay.set(t.pos.x + t.fx * bz, t.pos.z + t.fz * bz, t.yaw)
		const h = bay.y1 - bay.y0
		bay.y0 = t.pos.y + top
		bay.y1 = bay.y0 + h
	}
}
