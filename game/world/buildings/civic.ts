import * as THREE from 'three'
import { placeY } from '../../core/geometryBuilder'
import type { Lot } from '../terrain'
import { C, groundUnder, type BuildContext } from './builder'
import { boxFrame, hipRoof, roofColor, turned } from './houses'
import { onLot } from './lots'

// The public buildings of a town (BUILDING_KIT.civicForms): the game has four, a map's town gets one or two of them, each
// once, on a lot a house would have stood on. The front (+z in a form's own frame) looks at the street.

interface Frame {
	x: number
	z: number
	y: number
	rot: number
	w: number
	d: number
	at: (lx: number, lz: number) => [number, number]
	/** A box at the frame's (lx, lz), its bottom `up` m over the floor. */
	box: (w: number, h: number, d: number, color: THREE.Color, lx: number, up: number, lz: number) => void
}

/** The w × d frame of a building at (x, z), for forms drawn in their own coordinates. */
export function framed(ctx: BuildContext, x: number, z: number, rot: number, w: number, d: number): Frame {
	const y = groundUnder(ctx.t, x, z, w, d, rot) - 0.3
	const at = boxFrame(x, z, rot)
	return {
		x,
		z,
		y,
		rot,
		w,
		d,
		at,
		box: (bw, bh, bd, color, lx, up, lz) => {
			const [px, pz] = at(lx, lz)
			ctx.b.box(bw, bh, bd, color, px, y + up + bh / 2, pz, rot)
		},
	}
}

/** Rows of windows on the front and the back, `n` across, and `m` deep on both sides, one row a floor. */
export function grid(f: Frame, floors: number, floor: number, n: number, m: number, size: [number, number]) {
	for (let i = 0; i < floors; i++) {
		const up = 1.2 + i * floor
		for (const s of [1, -1]) {
			for (let k = 0; k < n; k++) {
				const lx = ((k + 0.5) / n - 0.5) * f.w * 0.94
				f.box(size[0], size[1], 0.06, C.window, lx, up, s * (f.d / 2 + 0.03))
				f.box(size[0] + 0.3, 0.1, 0.16, C.trim, lx, up - 0.12, s * (f.d / 2 + 0.06))
			}
			for (let k = 0; k < m; k++) {
				f.box(0.06, size[1], size[0], C.window, s * (f.w / 2 + 0.03), up, ((k + 0.5) / m - 0.5) * f.d * 0.94)
			}
		}
	}
}

/** A flat roof behind a parapet `up` over the floor. */
export function flatRoof(ctx: BuildContext, f: Frame, wall: THREE.Color, up: number) {
	f.box(f.w - 0.1, 0.3, f.d - 0.1, roofColor(ctx, C.roofGrey), 0, up, 0)
	for (const s of [1, -1]) {
		f.box(f.w + 0.3, 0.8, 0.25, wall, 0, up - 0.1, s * (f.d / 2 + 0.025))
		f.box(0.25, 0.8, f.d - 0.2, wall, s * (f.w / 2 + 0.025), up - 0.1, 0)
	}
}

/** A town hall: two floors under a hipped roof, a clock tower with a spire over the door. */
function townHall(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const wall = ctx.look() < 0.5 ? C.plaster : C.wall
	const roof = roofColor(ctx, C.roof)
	const h = 7.4
	f.box(f.w + 0.3, 0.8, f.d + 0.3, C.stone, 0, 0, 0)
	f.box(f.w, h, f.d, wall, 0, 0, 0)
	f.box(f.w + 0.2, 0.2, f.d + 0.2, C.trim, 0, 3.7, 0)
	f.box(f.w + 0.4, 0.3, f.d + 0.4, C.trim, 0, h - 0.2, 0)
	// The ridge along the front: a hipped roof turned a quarter
	b.shape(hipRoof(f.d + 0.9, 3, f.w + 0.9), roof, turned(f.x, f.y + h, f.z, f.rot + Math.PI / 2))
	grid(f, 2, 3.4, 5, 3, [1.1, 1.8])
	const tz = f.d / 2 - 1.4
	f.box(3.8, 13, 3.8, wall, 0, 0, tz)
	f.box(4.2, 0.3, 4.2, C.trim, 0, 10, tz)
	f.box(4.2, 0.3, 4.2, C.trim, 0, 13, tz)
	f.box(1.7, 1.7, 3.92, C.whitewash, 0, 10.8, tz)
	f.box(0.14, 0.8, 3.98, C.window, 0, 11.6, tz)
	f.box(3.92, 1.7, 1.7, C.whitewash, 0, 10.8, tz)
	const [tx, tzw] = f.at(0, tz)
	b.shape(new THREE.ConeGeometry(2.9, 4.4, 4), roof, placeY(tx, f.y + 15.4, tzw, f.rot + Math.PI / 4))
	f.box(1.8, 2.8, 3.9, C.timber, 0, 0.5, tz)
	f.box(1.2, 1.8, 3.9, C.window, 0, 5, tz)
	ctx.place('ruin', f.x, f.z, f.w, f.d, f.rot, f.y, h + 2.6)
	ctx.place('ruin', tx, tzw, 3.8, 3.8, f.rot, f.y, 16.5)
}

/** A cinema: a windowless hall behind a tall stepped front with strips of glass, a marquee and a sign. */
function cinema(ctx: BuildContext, f: Frame) {
	const wall = ctx.look() < 0.5 ? C.whitewash : C.wall
	const h = 8
	const front = f.d / 2 - 1.6
	f.box(f.w + 0.2, 0.6, f.d + 0.2, C.stone, 0, 0, 0)
	f.box(f.w, h, f.d, wall, 0, 0, 0)
	flatRoof(ctx, f, wall, h)
	f.box(f.w * 0.7, h + 2, 3.4, wall, 0, 0, front)
	f.box(f.w * 0.36, h + 3.4, 3.5, wall, 0, 0, front)
	f.box(f.w * 0.36 + 0.3, 0.2, 3.8, C.trim, 0, h + 3.4, front)
	for (const k of [-1.5, -0.5, 0.5, 1.5]) f.box(0.9, 4.6, 3.6, C.window, k * 1.35, 4, front)
	f.box(f.w * 0.6, 0.3, 2, C.trim, 0, 3.2, f.d / 2 + 0.6)
	f.box(f.w * 0.5, 2.3, 0.1, C.window, 0, 0.6, f.d / 2 + 0.16)
	f.box(4.6, 0.9, 3.7, C.roof, 0, h + 1.6, front)
	for (const s of [1, -1]) {
		for (let k = 0; k < 4; k++) f.box(0.2, h, 0.6, C.trim, s * (f.w / 2 + 0.05), 0, ((k + 0.5) / 4 - 0.6) * f.d)
	}
	const [px, pz] = f.at(0, front)
	ctx.place('ruin', f.x, f.z, f.w, f.d, f.rot, f.y, h + 0.6)
	ctx.place('ruin', px, pz, f.w * 0.7, 3.4, f.rot, f.y, h + 3)
}

/** A fire station: three gates for the engines, rooms over them, a tall hose tower at the back. */
function fireStation(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const h = 6.6
	const roof = roofColor(ctx, C.roofGrey)
	f.box(f.w + 0.2, 0.5, f.d + 0.2, C.stone, 0, 0, 0)
	f.box(f.w, h, f.d, C.brick, 0, 0, 0)
	f.box(f.w + 0.2, 0.25, f.d + 0.2, C.trim, 0, 3.8, 0)
	f.box(f.w + 0.4, 0.3, f.d + 0.4, C.trim, 0, h - 0.2, 0)
	b.shape(hipRoof(f.d + 0.8, 2.2, f.w + 0.8), roof, turned(f.x, f.y + h, f.z, f.rot + Math.PI / 2))
	for (const k of [-1, 0, 1]) {
		f.box(3.4, 3.3, 0.08, C.trim, k * f.w * 0.31, 0.3, f.d / 2 + 0.04)
		f.box(2.9, 3, 0.12, C.roof, k * f.w * 0.31, 0.3, f.d / 2 + 0.06)
		f.box(1.6, 1.3, 0.08, C.window, k * f.w * 0.31, 4.5, f.d / 2 + 0.04)
		f.box(1, 1.3, 0.08, C.window, k * f.w * 0.31, 4.5, -f.d / 2 - 0.04)
	}
	const lx = (ctx.look() < 0.5 ? 1 : -1) * (f.w / 2 - 1.7)
	const lz = -f.d / 2 + 1.7
	f.box(3, 13, 3, C.brick, lx, 0, lz)
	f.box(3.5, 0.3, 3.5, C.trim, lx, 10.4, lz)
	for (const up of [5, 8, 11]) {
		f.box(0.7, 1.2, 3.1, C.window, lx, up, lz)
		f.box(3.1, 1.2, 0.7, C.window, lx, up, lz)
	}
	const [tx, tz] = f.at(lx, lz)
	b.shape(new THREE.ConeGeometry(2.6, 1.8, 4), roof, placeY(tx, f.y + 13.9, tz, f.rot + Math.PI / 4))
	ctx.place('ruin', f.x, f.z, f.w, f.d, f.rot, f.y, h + 1.8)
	ctx.place('ruin', tx, tz, 3, 3, f.rot, f.y, 14)
}

/** A school: three floors of wide windows, the middle of the front brought forward under a pediment. */
function gymnasium(ctx: BuildContext, f: Frame) {
	const { b } = ctx
	const wall = ctx.look() < 0.5 ? C.brick : C.plaster
	const roof = roofColor(ctx, C.roofGrey)
	const h = 9.6
	f.box(f.w + 0.3, 0.9, f.d + 0.3, C.stone, 0, 0, 0)
	f.box(f.w, h, f.d, wall, 0, 0, 0)
	for (const up of [3.7, 6.7]) f.box(f.w + 0.16, 0.18, f.d + 0.16, C.trim, 0, up, 0)
	f.box(f.w + 0.4, 0.3, f.d + 0.4, C.trim, 0, h - 0.2, 0)
	b.prism(f.d + 0.8, 2.2, f.w + 0.6, roof, f.x, f.y + h, f.z, f.rot + Math.PI / 2)
	grid(f, 3, 3, 5, 3, [1.6, 1.7])
	// The middle: pilasters, a pediment, the door
	const mw = f.w * 0.36
	f.box(mw, h + 0.6, f.d + 1, wall, 0, 0, 0)
	const [cx, cz] = f.at(0, 0)
	b.prism(mw + 0.6, 1.8, f.d + 1.3, roof, cx, f.y + h + 0.6, cz, f.rot)
	for (const s of [1, -1]) {
		for (const k of [-1, 0, 1]) f.box(0.45, h - 0.6, 0.2, C.trim, k * (mw / 2 - 0.25), 0.6, s * (f.d / 2 + 0.55))
		for (const k of [-0.5, 0.5]) {
			for (const up of [4.2, 7.2]) f.box(1.2, 1.7, 0.1, C.window, k * (mw / 2 - 0.2), up, s * (f.d / 2 + 0.52))
		}
	}
	f.box(1.7, 2.6, 0.24, C.timber, 0, 0.5, f.d / 2 + 0.6)
	ctx.place('ruin', f.x, f.z, f.w, f.d, f.rot, f.y, h + 2)
}

const FORMS: { size: [number, number]; build: (ctx: BuildContext, f: Frame) => void }[] = [
	{ size: [13.5, 10.5], build: townHall },
	{ size: [13.5, 12], build: cinema },
	{ size: [13, 9.5], build: fireStation },
	{ size: [14, 10], build: gymnasium },
]

/** How a building on `lot` is turned so that its front (+z in its own frame) looks at the street. */
export const toStreet = (lot: Lot) =>
	-lot.along + (-Math.sin(lot.along) * lot.nx + Math.cos(lot.along) * lot.nz > 0 ? Math.PI : 0)

/** The town's public building of form `form` on a lot, if it fits there. */
export function civicBuilding(ctx: BuildContext, form: number, lot: Lot): boolean {
	const { size, build } = FORMS[form]
	const p = onLot(ctx, lot, ...size, 2)
	if (!p) return false
	ctx.structure('brick', () => build(ctx, framed(ctx, p[0], p[1], toStreet(lot), ...size)))
	return true
}
