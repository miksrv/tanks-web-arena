import * as THREE from 'three'
import type { ShapeDef } from '../../config'
import { C, type TankBuilder } from './builder'

const UP = new THREE.Vector3(0, 1, 0)

/** A thin round rod from a to b. */
function rod(tb: TankBuilder, a: THREE.Vector3, b: THREE.Vector3, r: number) {
	const d = b.clone().sub(a)
	const m = new THREE.Matrix4().compose(
		a.clone().add(b).multiplyScalar(0.5),
		new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()),
		new THREE.Vector3(1, 1, 1),
	)
	tb.part(new THREE.CylinderGeometry(r, r, d.length(), 5), C.steel, m)
}

/**
 * A machine-gun turret (T-28) in its own frame, its foot at y 0: a ten-sided drum a little narrower at the roof, a
 * hatch on it, the ball-mounted machine gun and a vision slot facing +z.
 */
export function buildMgTurret(tb: TankBuilder, r: number, h: number, base: THREE.Color) {
	tb.cyl(r * 0.94, r, h, 10, base, 0, h / 2, 0, true)
	tb.cyl(r * 0.5, r * 0.5, 0.04, 10, base, 0, h + 0.02, -r * 0.15, true)
	tb.part(new THREE.SphereGeometry(0.1, 8, 6), base, new THREE.Matrix4().makeTranslation(0, h * 0.5, r * 0.95), true)
	tb.cyl(0.018, 0.018, 0.45, 6, C.steel, 0, h * 0.5, r + 0.25, false, Math.PI / 2)
	tb.box(0.2, 0.035, 0.03, C.window, r * 0.45, h * 0.72, r * 0.87, false, 0.5)
}

/**
 * The frame aerial round a turret (`TurretLook.railAntenna`, T-28): an oval rail level with the roof and out past
 * its sides, on eight posts leaning out from the turret walls.
 */
export function railAntenna(tb: TankBuilder, s: ShapeDef) {
	const ax = s.tW / 2 + 0.45
	const az = s.tL / 2 + 0.2
	const y = s.tH + 0.03
	const n = 20
	const at = (i: number) => {
		const t = (i / n) * Math.PI * 2
		return new THREE.Vector3(Math.sin(t) * ax, y, Math.cos(t) * az)
	}
	for (let i = 0; i < n; i++) rod(tb, at(i), at(i + 1), 0.015)
	for (let i = 0; i < 8; i++) {
		const t = ((i + 0.5) / 8) * Math.PI * 2
		const foot = new THREE.Vector3(Math.sin(t) * s.tW * 0.46, s.tH * 0.4, Math.cos(t) * s.tL * 0.4)
		rod(tb, foot, at((i + 0.5) * (n / 8)), 0.018)
	}
}
