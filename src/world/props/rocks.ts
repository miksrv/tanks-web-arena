import * as THREE from 'three'
import { ROCKS } from '../../config'
import { mergePositions } from './species'

const fract = (v: number) => v - Math.floor(v)

/** Pulls every corner of `geo` in or out by up to `amount` (a share of its distance from the centre), by its place. */
function rough(geo: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
	const p = geo.attributes.position as THREE.BufferAttribute
	const v = new THREE.Vector3()
	for (let i = 0; i < p.count; i++) {
		v.fromBufferAttribute(p, i)
		const k = fract(Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + seed * 9.7) * 43758.5453)
		v.multiplyScalar(1 + (k - 0.5) * 2 * amount)
		p.setXYZ(i, v.x, v.y, v.z)
	}
	return geo
}

const dodeca = (seed: number, amount = 0.14) => rough(new THREE.DodecahedronGeometry(1, 0), amount, seed)
const icosa = (seed: number, amount = 0.16, detail = 0) => rough(new THREE.IcosahedronGeometry(1, detail), amount, seed)
const block = (seed: number) => rough(new THREE.BoxGeometry(1.5, 1.5, 1.5, 2, 2, 2), 0.13, seed)

/** A stone kind: its shape (any size: it is fitted afterwards) and how high its top stands, in rock radii. */
interface RockKind {
	top: number
	shape(): THREE.BufferGeometry
}

/** The ten stones of the game; a map takes a few of them (`rollStone`). */
const KINDS: RockKind[] = [
	// A plain boulder
	{ top: 0.9, shape: () => dodeca(1).scale(1, 0.8, 0.85) },
	// A low slab
	{ top: 0.5, shape: () => dodeca(2, 0.1).scale(1, 0.42, 0.8).rotateZ(0.08) },
	// A standing stone
	{ top: 1.5, shape: () => icosa(3).scale(0.72, 1.35, 0.7) },
	// A stone split in two
	{
		top: 0.95,
		shape: () =>
			mergePositions([
				dodeca(4).scale(0.6, 0.85, 0.75).translate(-0.42, 0, 0),
				icosa(5).scale(0.5, 0.6, 0.6).translate(0.5, -0.2, 0.1),
			]),
	},
	// A leaning spire
	{ top: 1.8, shape: () => rough(new THREE.OctahedronGeometry(1, 1), 0.12, 6).scale(0.62, 1.7, 0.6).rotateZ(0.16) },
	// A rounded, river-worn stone
	{ top: 0.78, shape: () => icosa(7, 0.07, 1).scale(1, 0.72, 0.9) },
	// A squared block
	{ top: 1, shape: () => block(8).scale(1, 0.85, 0.8).rotateY(0.3) },
	// A wedge: one end high, the other in the ground
	{ top: 1.15, shape: () => block(9).scale(1.1, 0.8, 0.75).rotateZ(0.42) },
	// A heap of three
	{
		top: 0.8,
		shape: () =>
			mergePositions([
				icosa(10).scale(0.62, 0.6, 0.6).translate(-0.4, 0, 0.2),
				dodeca(11).scale(0.5, 0.55, 0.5).translate(0.45, -0.1, 0.25),
				icosa(12).scale(0.45, 0.5, 0.45).translate(0.05, -0.1, -0.5),
			]),
	},
	// A flat-topped table
	{ top: 0.7, shape: () => rough(new THREE.CylinderGeometry(0.85, 1, 1, 7, 1), 0.1, 13) },
]

if (KINDS.length !== ROCKS.kinds) throw new Error('ROCKS.kinds must match the stone shapes')

/** Height of a stone's top above the ground, in its radii. */
export const rockTopOf = (kind: number) => KINDS[kind]?.top ?? 1.1

/**
 * The mesh of one stone kind for a rock of radius 1: its footprint fills the unit circle, it stands `top` high and
 * goes `ROCKS.sunk` into the ground. Every face has a tone of its own; with `snow`, the faces looking up are white.
 */
export function rockGeometry(kind: number, snow: THREE.Color | null, stone: THREE.Color): THREE.BufferGeometry {
	const k = KINDS[kind]
	const geo = mergePositions([k.shape()])
	const p = geo.attributes.position as THREE.BufferAttribute
	const { min, max } = new THREE.Box3().setFromBufferAttribute(p)
	let reach = 0
	for (let i = 0; i < p.count; i++) reach = Math.max(reach, Math.hypot(p.getX(i), p.getZ(i)))
	const sy = (k.top + ROCKS.sunk) / (max.y - min.y)
	for (let i = 0; i < p.count; i++)
		p.setXYZ(i, p.getX(i) / reach, (p.getY(i) - min.y) * sy - ROCKS.sunk, p.getZ(i) / reach)
	const col = new Float32Array(p.count * 3)
	const a = new THREE.Vector3()
	const b = new THREE.Vector3()
	const c = new THREE.Vector3()
	for (let i = 0; i < p.count; i += 3) {
		a.fromBufferAttribute(p, i)
		b.fromBufferAttribute(p, i + 1)
		c.fromBufferAttribute(p, i + 2)
		const ny = b.sub(a).cross(c.sub(a)).normalize().y
		const tone = 1 + (fract(Math.sin(i * 7.13 + kind) * 43758.5453) - 0.5) * 2 * ROCKS.faceTone
		const white = snow && ny > ROCKS.snowFacing
		for (let v = 0; v < 3; v++) {
			const o = (i + v) * 3
			col[o] = white ? snow.r / stone.r : tone
			col[o + 1] = white ? snow.g / stone.g : tone
			col[o + 2] = white ? snow.b / stone.b : tone
		}
	}
	geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
	return geo
}
