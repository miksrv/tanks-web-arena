import { COMBAT, ZONES } from '../config'
import type { Tank } from '../tank/tank'
import type { BoxHit, HitResult, ShellSpec } from './armor'

// The barrel: the one part of a vehicle that is struck outside its boxes.

/**
 * Where the segment (in the level frame) comes within the barrel's radius of its axis (parameter 0..1), or −1. The
 * barrel is a line from a little ahead of the trunnions to the muzzle (`TankView.barrelLine`), turned and raised as
 * the gun stands; a wreck has none (its turret may lie elsewhere).
 */
export function barrelHit(tank: Tank, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
	const line = tank.view.barrelLine
	if (!line || !tank.alive) return -1
	const a = tank.worldTurretYaw
	const sa = Math.sin(a)
	const ca = Math.cos(a)
	const sp = Math.sin(tank.gunPitch)
	const cp = Math.cos(tank.gunPitch)
	// The turret's pivot on the hull (+x = the hull's left: (fz, −fx) in the world)
	const px = tank.pos.x + tank.fx * line.pz + tank.fz * line.px
	const py = tank.pos.y + line.py
	const pz = tank.pos.z + tank.fz * line.pz - tank.fx * line.px
	// A point `l` m along the bore from the trunnions, `line.y` over them in the gun's frame
	const fwd = (l: number) => line.gz - line.y * sp + l * cp
	const up = (l: number) => line.gy + line.y * cp + l * sp
	const f0 = fwd(line.from)
	const f1 = fwd(line.to)
	const cx = px + sa * f0
	const cy = py + up(line.from)
	const cz = pz + ca * f0
	const ex = px + sa * f1 - cx
	const ey = py + up(line.to) - cy
	const ez = pz + ca * f1 - cz
	// The closest approach of the two segments
	const dx = bx - ax
	const dy = by - ay
	const dz = bz - az
	const rx = ax - cx
	const ry = ay - cy
	const rz = az - cz
	const dd = dx * dx + dy * dy + dz * dz
	const ee = ex * ex + ey * ey + ez * ez
	const de = dx * ex + dy * ey + dz * ez
	const dr = dx * rx + dy * ry + dz * rz
	const er = ex * rx + ey * ry + ez * rz
	const den = dd * ee - de * de
	if (dd < 1e-9 || ee < 1e-9) return -1
	let s = den > 1e-9 ? Math.min(1, Math.max(0, (de * er - dr * ee) / den)) : 0
	const u = Math.min(1, Math.max(0, (de * s + er) / ee))
	s = Math.min(1, Math.max(0, (de * u - dr) / dd))
	const gx = rx + dx * s - ex * u
	const gy = ry + dy * s - ey * u
	const gz = rz + dz * s - ez * u
	const gap = gx * gx + gy * gy + gz * gz
	if (gap > line.r * line.r) return -1
	// Where it enters the barrel, a little before the closest point
	return Math.max(0, s - Math.sqrt((line.r * line.r - gap) / dd))
}

/**
 * A shell on the barrel: it goes no further and does the vehicle no harm (HE bursts there, against the turret
 * front), but may damage the gun: the surer the larger its calibre against the gun's own. `nominal`: that front
 * plate; `spread`: the roll of the burst's damage.
 */
export function barrelStrike(tank: Tank, h: BoxHit, nominal: number, shell: ShellSpec, spread: number): HitResult {
	const chance = Math.min(1, Math.max(ZONES.barrelChanceMin, shell.caliber / tank.def.gun.caliber))
	const burst = shell.dmg * COMBAT.heNonPenFactor * spread - nominal * COMBAT.heArmorFactor
	const gunHit = Math.random() < chance
	return {
		t: h.t,
		x: h.x,
		y: h.y,
		z: h.z,
		part: 'gun',
		face: 'front',
		zone: null,
		nominal,
		effective: nominal,
		angle: 0,
		penetrated: false,
		ricochet: false,
		damage: shell.ammo.he ? Math.max(0, burst) : 0,
		tracked: false,
		fire: false,
		gunHit,
		engine: false,
		ring: false,
		crew: null,
		crew2: null,
		// As with HE fragments: the hit did something though nothing went through
		frag: gunHit,
		ammoRack: null,
	}
}
