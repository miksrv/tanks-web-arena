import * as THREE from 'three'
import { placeY } from '../../core/geometryBuilder'
import type { Material } from '../../config'
import type { Lot } from '../terrain'
import { C, type BuildContext } from './builder'
import { flatRoof, framed, grid, toStreet } from './civic'
import { roofColor } from './houses'
import { onLot } from './lots'

// The buildings of a factory besides its halls (BUILDING_KIT.worksForms): the game has five, a map's factory gets two or
// three of them, each once, on a lot a hall would have stood on.

type Frame = ReturnType<typeof framed>

/** A boiler house: a tall brick block with arched strips of glass, a raised vent along the roof, an iron stack beside it. */
function boilerHouse(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const bw = 14
	const lx = -(f.w - bw) / 2
	const h = 9
	f.box(bw + 0.3, 0.8, f.d + 0.3, C.stone, lx, 0, 0)
	f.box(bw, h, f.d, C.brickDark, lx, 0, 0)
	f.box(bw + 0.4, 0.4, f.d + 0.4, C.brick, lx, h - 0.3, 0)
	f.box(bw + 0.2, 0.3, f.d + 0.2, roofColor(ctx, C.roofGrey), lx, h, 0)
	f.box(bw * 0.7, 1.5, 3, C.window, lx, h + 0.3, 0)
	f.box(bw * 0.7 + 0.6, 0.25, 3.8, roofColor(ctx, C.roofGrey), lx, h + 1.8, 0)
	for (const s of [1, -1]) {
		for (const k of [-1.5, -0.5, 0.5, 1.5]) {
			f.box(1.7, 5, 0.1, C.window, lx + k * 3.2, 2, s * (f.d / 2 + 0.04))
			f.box(2.1, 0.3, 0.2, C.brick, lx + k * 3.2, 7, s * (f.d / 2 + 0.06))
		}
	}
	// The stack on its foot, the flue from the block into it
	const sx = f.w / 2 - 2
	const [px, pz] = f.at(sx, 0)
	f.box(3.4, 2.4, 3.4, C.brick, sx, 0, 0)
	b.shape(new THREE.CylinderGeometry(0.8, 1, 16, 10), C.slate, placeY(px, f.y + 10.4, pz, f.rot))
	b.shape(new THREE.CylinderGeometry(1, 1, 0.4, 10), C.brickDark, placeY(px, f.y + 18.2, pz, f.rot))
	f.box(f.w - bw - 1, 1.2, 1.2, C.slate, sx - 2, 3.4, 0)
	ctx.place('factory', ...f.at(lx, 0), bw, f.d, f.rot, f.y, h + 1.6)
	ctx.place('factory', px, pz, 3.4, 3.4, f.rot, f.y, 2.4)
	ctx.place('factory', px, pz, 1.8, 1.8, f.rot, f.y, 18)
}

/** Two iron tanks with domed lids on concrete rings, a pipe rack and a pump house between them. */
function tanks(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const r = 4.1
	for (const s of [1, -1]) {
		const [x, z] = f.at(s * (f.w / 2 - r - 0.3), 0)
		b.shape(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 0.8, 14), C.concrete, placeY(x, f.y + 0.4, z, f.rot))
		b.shape(new THREE.CylinderGeometry(r, r, 7, 14), C.concrete, placeY(x, f.y + 4.2, z, f.rot))
		for (const up of [2.6, 5, 7.5])
			b.shape(new THREE.CylinderGeometry(r + 0.08, r + 0.08, 0.22, 14), C.slate, placeY(x, f.y + up, z, f.rot))
		b.shape(new THREE.ConeGeometry(r + 0.1, 1.3, 14), roofColor(ctx, C.slate), placeY(x, f.y + 8.35, z, f.rot))
		// A round tank between two crossed boxes: no corner of a collider stands out in the open air
		ctx.place('factory', x, z, r * 1.85, r * 1.1, f.rot, f.y, 8.4)
		ctx.place('factory', x, z, r * 1.1, r * 1.85, f.rot, f.y, 8.4)
	}
	f.box(2.2, 2.6, 4, C.brick, 0, 0, 1.5)
	f.box(2.6, 0.2, 4.4, roofColor(ctx, C.roofGrey), 0, 2.6, 1.5)
	f.box(0.9, 1.9, 0.08, C.timber, 0, 0.3, 3.54)
	for (const lz of [-1.6, -2.3]) f.box(f.w - 4 * r + 1, 0.35, 0.35, C.slate, 0, 5.4, lz)
	for (const lx of [-0.8, 0.8]) f.box(0.25, 5.6, 0.25, C.slate, lx, 0, -1.95)
	ctx.place('factory', ...f.at(0, 1.5), 2.2, 4, f.rot, f.y, 2.7)
}

/** A timber cooling tower: a boarded cone narrowing upward over an open foot, on a basin. */
function coolingTower(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const { x, z, y, rot } = f
	b.shape(new THREE.CylinderGeometry(6, 6, 1.1, 12), C.concrete, placeY(x, y + 0.55, z, rot))
	b.shape(new THREE.CylinderGeometry(3.9, 5.6, 12, 12), C.plank, placeY(x, y + 7.4, z, rot))
	for (const [up, r] of [
		[2, 5.62],
		[6, 5],
		[10, 4.4],
		[13.3, 3.98],
	])
		b.shape(new THREE.CylinderGeometry(r, r + 0.08, 0.35, 12), C.timber, placeY(x, y + up, z, rot))
	b.shape(new THREE.CylinderGeometry(3.6, 3.6, 0.1, 12), C.window, placeY(x, y + 13.42, z, rot))
	ctx.place('factory', x, z, 10.4, 6, rot, y, 8)
	ctx.place('factory', x, z, 6, 10.4, rot, y, 8)
	ctx.place('factory', x, z, 6.6, 6.6, rot, y, 13.4)
}

/** The factory's office: three floors of windows under a flat roof, a sign along its edge, a porch. */
function office(ctx: BuildContext, f: Frame) {
	const wall = ctx.look() < 0.5 ? C.plaster : C.brick
	const h = 9.4
	f.box(f.w + 0.3, 0.8, f.d + 0.3, C.stone, 0, 0, 0)
	f.box(f.w, h, f.d, wall, 0, 0, 0)
	for (const up of [3.6, 6.6]) f.box(f.w + 0.16, 0.18, f.d + 0.16, C.trim, 0, up, 0)
	flatRoof(ctx, f, wall, h)
	grid(f, 3, 3, 7, 3, [1.4, 1.6])
	f.box(f.w * 0.55, 1.1, 0.2, C.roof, 0, h + 1, f.d / 2 - 0.4)
	for (const k of [-1, 0, 1]) f.box(0.14, 1, 0.14, C.slate, k * f.w * 0.24, h + 0.2, f.d / 2 - 0.4)
	f.box(3.4, 0.25, 1.4, C.concrete, 0, 3, f.d / 2 + 0.6)
	f.box(2, 2.5, 0.14, C.timber, 0, 0.4, f.d / 2 + 0.06)
	ctx.place('factory', f.x, f.z, f.w, f.d, f.rot, f.y, h + 0.7)
}

/** A gantry crane over an open yard: two iron frames carry its beam, under it lie stacks of beams and castings. */
function gantry(ctx: BuildContext, f: Frame) {
	const h = 8.4
	for (const s of [1, -1]) {
		const lx = s * (f.w / 2 - 0.8)
		for (const lz of [-3, 3]) f.box(0.55, h, 0.55, C.slate, lx, 0, lz)
		f.box(0.4, 0.5, 6.4, C.slate, lx, 3.4, 0)
		f.box(1.2, 0.7, 7.4, C.stone, lx, 0, 0)
		f.box(0.6, 0.6, 6.6, C.slate, lx, h - 0.6, 0)
		ctx.place('wall', ...f.at(lx, 0), 1.2, 7.4, f.rot, f.y, 1)
		for (const lz of [-3, 3]) ctx.place('factory', ...f.at(lx, lz), 0.55, 0.55, f.rot, f.y, h)
	}
	for (const lz of [-0.8, 0.8]) f.box(f.w + 1, 0.9, 0.4, C.trimOchre, 0, h, lz)
	const hook = (ctx.look() - 0.5) * f.w * 0.5
	f.box(1.8, 1.1, 2.4, C.brickDark, hook, h + 0.9, 0)
	f.box(0.08, 3, 0.08, C.slate, hook, h - 3, 0)
	f.box(0.5, 0.5, 0.5, C.trimOchre, hook, h - 3.4, 0)
	for (const [lx, lz, w, tall] of [
		[-4.6, -1.8, 6.4, 1.9],
		[-4.2, 2.4, 5.6, 1.3],
		[4.4, 0.4, 5, 2.3],
	]) {
		const layers = Math.round(tall / 0.5)
		for (let k = 0; k < layers; k++)
			f.box(w - (k % 2) * 0.5, 0.42, 2.6, k % 2 ? C.slate : C.brickDark, lx, 0.2 + k * 0.5, lz)
		ctx.place('wall', ...f.at(lx, lz), w, 2.6, f.rot, f.y, tall + 0.2)
	}
}

const FORMS: { size: [number, number]; material: Material; build: (ctx: BuildContext, f: Frame) => void }[] = [
	{ size: [19, 11], material: 'brick', build: boilerHouse },
	{ size: [19, 9], material: 'brick', build: tanks },
	{ size: [12, 12], material: 'wood', build: coolingTower },
	{ size: [18, 10.5], material: 'brick', build: office },
	{ size: [20, 9], material: 'brick', build: gantry },
]

/** The factory's building of form `form` on a lot, if it fits there. */
export function worksBuilding(ctx: BuildContext, form: number, lot: Lot): boolean {
	const { size, material, build } = FORMS[form]
	const p = onLot(ctx, lot, ...size, 3)
	if (!p) return false
	// The open yard under the crane leaves no heap: there is no building to fall into one
	ctx.rubble = build !== gantry
	ctx.structure(material, () => build(ctx, framed(ctx, p[0], p[1], toStreet(lot), ...size)))
	ctx.rubble = true
	return true
}
