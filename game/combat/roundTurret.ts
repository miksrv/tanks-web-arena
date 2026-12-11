import { ZONES } from '../config'
import type { OBB } from '../world/obb'
import type { BoxHit } from './armor'

/**
 * The angle a shell meets a round turret at, between the box's flat face (`flat`) and the cylinder the box stands
 * for (`ZONES.roundTurret`): on the cylinder the plate turns away the farther off the turret's middle the shell's
 * line passes, and past its edge the shell glances off.
 */
export function roundAngle(box: OBB, h: BoxHit, dx: number, dz: number, len: number, flat: number): number {
	const flatLen = Math.hypot(dx, dz)
	if (flatLen < 1e-6) return flat
	// The point and the shell's line in the box's frame, the box scaled to a unit circle
	const px = h.lx - box.x
	const pz = h.lz - box.z
	const ax = (dx * box.cos - dz * box.sin) / flatLen
	const az = (dx * box.sin + dz * box.cos) / flatLen
	const pu = (px * box.cos - pz * box.sin) / box.hw
	const pv = (px * box.sin + pz * box.cos) / box.hd
	const n = Math.hypot(ax / box.hw, az / box.hd)
	const du = ax / box.hw / n
	const dv = az / box.hd / n
	const off = Math.abs(pu * dv - pv * du)
	let cyl = Math.PI / 2
	if (off < 1) {
		// Where the line enters the circle, and the ellipse's normal there
		const s = -(pu * du + pv * dv) - Math.sqrt(1 - off * off)
		const nu = (pu + du * s) / box.hw
		const nv = (pv + dv * s) / box.hd
		const cos = (Math.abs(nu * ax + nv * az) / (Math.hypot(nu, nv) || 1)) * (flatLen / len)
		cyl = Math.acos(Math.min(1, cos))
	}
	return flat + (cyl - flat) * ZONES.roundTurret
}
