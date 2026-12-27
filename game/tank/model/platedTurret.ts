import * as THREE from 'three'
import type { ShapeDef, TurretLook } from '../../config'
import { C, type TankBuilder } from './builder'

type Pt = readonly [x: number, z: number]

/** Triangles with flat normals, as the builder takes them. */
function flat(pos: number[]): THREE.BufferGeometry {
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.computeVertexNormals()
	return geo
}

/** The whole plan in metres: one side from the front to the rear, then the other side back to the front. */
function planOf(look: TurretLook, tw: number, tl: number): Pt[] {
	const side = (look.platedPlan ?? []).map(([x, z]): Pt => [x * tw, z * tl])
	return [...side, ...side.map(([x, z]): Pt => [-x, z]).reverse()]
}

/**
 * A turret welded from plates round a plan of any shape (`TurretLook.platedPlan`), its walls breaking at the heights
 * of `platedProfile`; open at the top over an open compartment (its plates seen from inside too, and a floor), roofed
 * otherwise. Returns where the gun's trunnions stand and the roof's front edge.
 */
export function platedBody(tb: TankBuilder, s: ShapeDef, look: TurretLook, base: THREE.Color) {
	const { tW: tw, tL: tl, tH: th } = s
	const plan = planOf(look, tw, tl)
	const rows = look.platedProfile ?? [
		[0, 1],
		[1, 1],
	]
	const pos: number[] = []
	const at = (p: Pt, [y, k]: readonly [number, number]) => [p[0] * k, y * th, p[1] * k]
	for (let r = 0; r + 1 < rows.length; r++) {
		for (let i = 0; i < plan.length; i++) {
			const a = plan[i]
			const b = plan[(i + 1) % plan.length]
			// Counter-clockwise seen from outside: a → b at the foot, back from b to a above it
			const [a0, b0, a1, b1] = [at(a, rows[r]), at(b, rows[r]), at(a, rows[r + 1]), at(b, rows[r + 1])]
			pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1)
		}
	}
	const top = rows[rows.length - 1]
	const foot = rows[0]
	const cap = (row: readonly [number, number], up: boolean) => {
		const out: number[] = []
		const shape = plan.map(([x, z]) => new THREE.Vector2(x, z))
		for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(shape, [])) {
			const [p, q, w] = [at(plan[i], row), at(plan[j], row), at(plan[k], row)]
			out.push(...(up ? [...p, ...w, ...q] : [...p, ...q, ...w]))
		}
		return out
	}
	if (!s.openTop) pos.push(...cap(top, true))
	tb.part(flat(pos), base, new THREE.Matrix4(), true)
	if (s.openTop) {
		// The same plates seen from inside, and the floor a little over the foot
		const inside: number[] = []
		for (let i = 0; i < pos.length; i += 9)
			inside.push(...pos.slice(i, i + 3), ...pos.slice(i + 6, i + 9), ...pos.slice(i + 3, i + 6))
		inside.push(...cap([foot[0] + 0.1, foot[1] * 0.97], true))
		tb.part(flat(inside), C.interior, new THREE.Matrix4(), false)
	}
	const front = Math.max(...plan.map(([, z]) => z))
	return { front: (look.mountZ ?? front) + 0.05, roofFront: front * top[1] }
}
