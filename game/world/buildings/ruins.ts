import * as THREE from 'three'
import { BUILDING_KIT } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import { C, groundUnder, type BuildContext } from './builder'
import { boxFrame, hipRoof, roofColor, turned } from './houses'
import { ends, gambrel } from './roofs'

// The houses of the town: two to four floors on a street lot, under one of the roofs the map's kit holds. How badly a
// house was hit is rolled from its zone's damage: it stands whole, or half of it fell, or its gable ends are left, or
// it is a burnt-out shell, or one corner over a heap of rubble. Every standing piece of wall is a collider as tall as
// it is drawn; a fallen one is open.

const F = BUILDING_KIT.floor

interface Lot {
	x: number
	z: number
	w: number
	d: number
	rot: number
	y: number
	/** Floors and the height of the walls. */
	floors: number
	h: number
	at: (lx: number, lz: number) => [number, number]
	wall: THREE.Color
}
type End = [number, number]

/**
 * A wall from `a` to `e` in the lot's frame (along one of its axes), in pieces of the heights given: a broken top is
 * a row of steps. Tall pieces get window holes on each floor they reach.
 */
function brokenWall(ctx: BuildContext, lot: Lot, a: End, e: End, heights: number[]) {
	const { b } = ctx
	const alongX = Math.abs(e[0] - a[0]) > Math.abs(e[1] - a[1])
	const len = Math.hypot(e[0] - a[0], e[1] - a[1]) / heights.length
	heights.forEach((h, i) => {
		if (h <= 0) return
		const k = (i + 0.5) / heights.length
		const [x, z] = lot.at(a[0] + (e[0] - a[0]) * k, a[1] + (e[1] - a[1]) * k)
		const ww = alongX ? len : 0.5
		const dd = alongX ? 0.5 : len
		b.box(ww, h, dd, lot.wall, x, lot.y + h / 2, z, lot.rot)
		if (h <= 1.5) return
		ctx.place('ruin', x, z, ww, dd, lot.rot, lot.y, h)
		// A tooth of brickwork left on the top of the piece
		if (ctx.look() < 0.6) b.box(ww * 0.4 + 0.3, 0.6, dd * 0.4 + 0.3, lot.wall, x, lot.y + h + 0.3, z, lot.rot)
		for (let f = 0; f < lot.floors; f++) {
			if (h < 2 + f * F + 1.2) break
			b.box(alongX ? 1.1 : 0.6, 1.3, alongX ? 0.6 : 1.1, C.window, x, lot.y + 2 + f * F, z, lot.rot)
		}
	})
}

/** Lumps of rubble scattered over the lot between (x0, z0) and (x1, z1). */
function rubble(ctx: BuildContext, lot: Lot, n: number, [x0, z0, x1, z1]: [number, number, number, number]) {
	for (let k = 0; k < n; k++) {
		const [px, pz] = lot.at(x0 + ctx.rnd() * (x1 - x0), z0 + ctx.rnd() * (z1 - z0))
		ctx.b.rubble(px, lot.y, pz, 0.8 + ctx.rnd() * 1.6, ctx.rnd)
	}
}
const inside = (lot: Lot, k = 0.4): [number, number, number, number] => [-lot.w * k, -lot.d * k, lot.w * k, lot.d * k]

/** The four sides of a lot as wall ends, in the order −x, +x, −z, +z. */
function sides({ w, d }: Lot): [End, End][] {
	const x = w / 2
	const z = d / 2
	return [
		[[-x, -z], [-x, z]], // prettier-ignore
		[[x, -z], [x, z]], // prettier-ignore
		[[-x, -z], [x, -z]], // prettier-ignore
		[[-x, z], [x, z]], // prettier-ignore
	]
}

/** Heights of a wall's three pieces: now and then gone to the footing, else from `low` up to `low + span`. */
const broken = (rnd: () => number, low: number, span: number) =>
	[0, 1, 2].map(() => (rnd() < 0.2 ? 0.6 : low + rnd() * span))

/** Windows on every floor of the long sides of a standing box `d` long centred at lz = `mid`. */
function windowRows(ctx: BuildContext, lot: Lot, mid: number, d: number) {
	const n = Math.max(1, Math.round(d / 3.2))
	for (const side of [1, -1]) {
		for (let k = 0; k < n; k++) {
			const lz = mid + ((k + 0.5) / n - 0.5) * d
			for (let f = 0; f < lot.floors; f++) {
				const fy = lot.y + 1.9 + f * F
				const [wx, wz] = lot.at(side * (lot.w / 2 + 0.03), lz)
				ctx.b.box(0.06, 1.4, 0.9, C.window, wx, fy, wz, lot.rot)
				const [sx, sz] = lot.at(side * (lot.w / 2 + 0.07), lz)
				ctx.b.box(0.16, 0.1, 1.2, C.trim, sx, fy - 0.78, sz, lot.rot)
			}
		}
	}
}

/** The roof of a standing house, of one of the kinds the map's kit holds. */
function townRoof(ctx: BuildContext, lot: Lot) {
	const { b } = ctx
	const { x, z, w, d, rot, y, h } = lot
	const kinds = ctx.t.kit.townRoofs
	const kind = kinds[Math.floor(ctx.look() * kinds.length)]
	const roof = roofColor(ctx, ctx.look() < 0.5 ? C.roof : C.roofGrey)
	const stack = (lx: number, lz: number, up: number) => {
		const [cx, cz] = lot.at(lx, lz)
		b.box(0.8, up, 0.8, C.brickDark, cx, y + h + up / 2, cz, rot)
	}
	if (kind === 4) {
		// A mansard: steep slopes with dormers under a low cap
		const p = gambrel(w + 0.7, 3.6)
		b.profile(p, d + 0.5, roof, x, y + h, z, rot)
		ends(ctx, lot.at, rot, lot.wall, y + h, p, d + 0.5)
		const n = Math.max(2, Math.round(d / 4))
		for (const side of [1, -1]) {
			for (let k = 0; k < n; k++) {
				const [mx, mz] = lot.at(side * (w / 2 - 0.9), ((k + 0.5) / n - 0.5) * d * 0.85)
				b.box(1.7, 1.7, 1.3, lot.wall, mx, y + h + 1.05, mz, rot)
				b.box(1.76, 1, 0.8, C.window, mx, y + h + 1.1, mz, rot)
				b.box(2, 0.16, 1.6, C.slate, mx, y + h + 1.95, mz, rot)
			}
		}
		stack(-w * 0.15, d * 0.25, 4.6)
	} else if (kind === 5) {
		// A steep roof between two gable walls that climb in steps
		b.prism(w + 0.3, 3.6, d - 0.7, roof, x, y + h, z, rot)
		for (const end of [1, -1]) {
			const [ex, ez] = lot.at(0, end * (d / 2 - 0.2))
			for (let k = 0; k < 4; k++) {
				const sw = w * (1 - k * 0.25)
				b.box(sw, 1.05, 0.45, lot.wall, ex, y + h + 0.5 + k * 1.05, ez, rot)
				b.box(sw + 0.16, 0.12, 0.6, C.trim, ex, y + h + 1.05 + k * 1.05, ez, rot)
			}
			const [ax, az] = lot.at(0, end * (d / 2 + 0.05))
			b.box(1, 1.3, 0.06, C.window, ax, y + h + 1.2, az, rot)
		}
		stack(w * 0.22, 0, 3.4)
	} else if (kind === 1) {
		// A gable along the lot with the wall running up into both ends
		b.prism(w + 0.8, 2.8, d + 0.6, roof, x, y + h, z, rot)
		for (const end of [1, -1]) {
			const [gx, gz] = lot.at(0, end * (d / 2 + 0.3))
			b.prism(w * 0.84, 2.35, 0.2, lot.wall, gx, y + h, gz, rot)
		}
		stack(-w * 0.25, d * 0.3, 3)
		stack(w * 0.25, -d * 0.3, 3)
	} else if (kind === 2) {
		// Flat behind a parapet, the head of the stairs standing on it: the slab lies below the parapet's top, the
		// parapet is four walls round it (a solid box would share its top with the slab and flicker)
		b.box(w - 0.1, 0.55, d - 0.1, roof, x, y + h + 0.175, z, rot)
		for (const s of [1, -1]) {
			const [ex, ez] = lot.at(0, s * (d / 2 + 0.025))
			b.box(w + 0.3, 0.8, 0.25, lot.wall, ex, y + h + 0.3, ez, rot)
			const [sx, sz] = lot.at(s * (w / 2 + 0.025), 0)
			b.box(0.25, 0.8, d - 0.2, lot.wall, sx, y + h + 0.3, sz, rot)
		}
		const [ax, az] = lot.at(w * 0.15, -d * 0.2)
		b.box(3, 2.2, 3.4, lot.wall, ax, y + h + 1.5, az, rot)
		b.box(3.4, 0.2, 3.8, roof, ax, y + h + 2.7, az, rot)
		stack(-w * 0.3, d * 0.25, 2)
	} else {
		b.shape(hipRoof(w + 0.9, 2.6, d + 0.9), roof, turned(x, y + h, z, rot))
		stack(-w * 0.22, -d * 0.2, 2.6)
	}
	if (kind !== 3) return
	// A turret on one corner, a floor taller than the house, under a pointed roof
	const [tx, tz] = lot.at((ctx.look() < 0.5 ? 1 : -1) * (w / 2 - 1.2), d / 2 - 1.2)
	b.box(3.2, h + F, 3.2, lot.wall, tx, y + (h + F) / 2, tz, rot)
	b.box(3.5, 0.25, 3.5, C.trim, tx, y + h + F, tz, rot)
	b.shape(new THREE.ConeGeometry(2.6, 3.4, 4), roof, placeY(tx, y + h + F + 1.7, tz, rot + Math.PI / 4))
	for (let f = 0; f <= lot.floors; f++) b.box(1, 1.4, 3.3, C.window, tx, y + 1.9 + f * F, tz, rot)
}

/** A town house that stands whole: a plinth, a band at every floor, a door to the street, now and then a shop or a balcony. */
function standing(ctx: BuildContext, lot: Lot) {
	const { b } = ctx
	const { x, z, w, d, rot, y, h } = lot
	b.box(w + 0.3, 0.8, d + 0.3, C.stone, x, y + 0.3, z, rot)
	b.box(w, h, d, lot.wall, x, y + h / 2, z, rot)
	for (let f = 1; f < lot.floors; f++) b.box(w + 0.2, 0.2, d + 0.2, C.trim, x, y + 0.4 + f * F, z, rot)
	b.box(w + 0.4, 0.3, d + 0.4, C.trim, x, y + h - 0.1, z, rot)
	townRoof(ctx, lot)
	windowRows(ctx, lot, 0, d * 0.8)
	const face = d / 2 + 0.04
	const shop = ctx.look() < 0.4
	const [dx, dz] = lot.at(shop ? -w * 0.3 : 0, face)
	b.box(1.3, 2.3, 0.08, C.timber, dx, y + 1.5, dz, rot)
	b.box(1.9, 0.2, 0.9, C.stone, dx, y + 0.35, dz, rot)
	if (shop) {
		// A shop on the ground floor: a wide window under a signboard
		const [sx, sz] = lot.at(w * 0.14, face)
		b.box(w * 0.5, 1.7, 0.08, C.window, sx, y + 1.7, sz, rot)
		b.box(w * 0.56, 0.5, 0.14, C[ctx.t.kit.trim], sx, y + 2.9, sz, rot)
	}
	if (lot.floors > 2 && ctx.look() < 0.6) {
		const [bx, bz] = lot.at(0, face + 0.45)
		b.box(2.4, 0.15, 0.9, C.stone, bx, y + 0.9 + F, bz, rot)
		b.box(2.4, 0.8, 0.06, C.slate, bx + 0.42 * Math.sin(rot), y + 1.4 + F, bz + 0.42 * Math.cos(rot), rot)
		b.box(1, 2, 0.08, C.window, ...lift(lot.at(0, face), y + 2 + F), rot)
	}
	ctx.place('ruin', x, z, w, d, rot, y, h + 2.4)
}
const lift = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z]

/** Half the house is whole under its roof, the other half is down to broken walls. */
function half(ctx: BuildContext, lot: Lot) {
	const { b } = ctx
	const { w, d, rot, y, h } = lot
	const end = ctx.look() < 0.5 ? 1 : -1
	const [mx, mz] = lot.at(0, (end * d) / 4)
	b.box(w, h, d / 2, lot.wall, mx, y + h / 2, mz, rot)
	b.box(w + 0.3, 0.25, d / 2 + 0.15, C.trim, mx, y + h - 0.1, mz, rot)
	b.prism(w + 0.7, 2.4, d / 2 + 0.3, roofColor(ctx, C.roofGrey), mx, y + h, mz, rot)
	// The torn end: the gable under the roof's cut, dark where the rooms of each floor open
	const [gx, gz] = lot.at(0, 0)
	b.prism(w, 2.4, 0.4, lot.wall, gx, y + h, gz, rot)
	for (let f = 0; f < lot.floors; f++) b.box(w * 0.7, 1.9, 0.34, C.window, gx, y + 1.6 + f * F, gz, rot)
	windowRows(ctx, lot, (end * d) / 4, d * 0.4)
	ctx.place('ruin', mx, mz, w, d / 2, rot, y, h + 2.2)
	const [left, right, back, front] = sides(lot)
	brokenWall(ctx, lot, ...(end > 0 ? back : front), broken(ctx.rnd, 1, 3))
	for (const [a, e] of [left, right]) {
		const far = ctx.rnd() < 0.3 ? 0 : 0.8 + ctx.rnd() * 2
		brokenWall(ctx, lot, [a[0], 0], [a[0], end > 0 ? a[1] : e[1]], [h * (0.4 + ctx.rnd() * 0.4), far])
	}
	rubble(ctx, lot, 3, [-w * 0.35, -end * 0.8, w * 0.35, (-end * d) / 2 + end * 0.6])
}

/** The gable ends stand to their full height with a chimney stack between them; the long walls are down. */
function gableEnds(ctx: BuildContext, lot: Lot) {
	const { b } = ctx
	const [left, right, back, front] = sides(lot)
	const h = lot.h
	for (const [a, e] of [back, front]) {
		brokenWall(ctx, lot, a, e, [h, h, h])
		const [gx, gz] = lot.at(0, a[1])
		b.prism(lot.w, 2.6, 0.5, lot.wall, gx, lot.y + h, gz, lot.rot)
	}
	for (const [a, e] of [left, right]) brokenWall(ctx, lot, a, e, broken(ctx.rnd, 0.8, h * 0.4))
	const [sx, sz] = lot.at(lot.w * 0.15, 0)
	b.box(1, h + 2.5, 1, C.brickDark, sx, lot.y + (h + 2.5) / 2, sz, lot.rot)
	ctx.place('ruin', sx, sz, 1, 1, lot.rot, lot.y, h + 2.5)
	// Charred beams still lying from gable to gable
	for (const k of [-0.3, 0.25]) {
		const [rx, rz] = lot.at(k * lot.w, 0)
		b.box(0.25, 0.25, lot.d - 0.6, C.timber, rx, lot.y + h - 0.3 - Math.abs(k) * 2, rz, lot.rot)
	}
	rubble(ctx, lot, 3, inside(lot, 0.35))
}

/** A burnt-out shell: four broken walls round a floor of rubble. */
function shell(ctx: BuildContext, lot: Lot) {
	for (const [a, e] of sides(lot)) brokenWall(ctx, lot, a, e, broken(ctx.rnd, 2, lot.h - 2))
	rubble(ctx, lot, 4, inside(lot))
}

/** One corner stands over a heap of what the rest of the house became. */
function corner(ctx: BuildContext, lot: Lot) {
	const [left, right, back, front] = sides(lot)
	const tall = () => lot.h * (0.75 + ctx.rnd() * 0.25)
	const flip = ctx.look() < 0.5
	// The corner's two walls fall away from it in steps; the other two are a line of footings
	brokenWall(ctx, lot, ...(flip ? right : left), [tall(), lot.h * (0.3 + ctx.rnd() * 0.25), 0.6])
	brokenWall(ctx, lot, back[flip ? 1 : 0], back[flip ? 0 : 1], [tall(), lot.h * (0.25 + ctx.rnd() * 0.25), 0.6])
	brokenWall(ctx, lot, ...(flip ? left : right), [0.6, 0, 0.6])
	brokenWall(ctx, lot, ...front, [0.6, 0.6, 0])
	// The heap: a low mound with lumps on it, solid enough to stop a hull
	const [hx, hz] = lot.at((flip ? -1 : 1) * lot.w * 0.12, lot.d * 0.12)
	const mound = new THREE.SphereGeometry(1, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2)
	ctx.b.shape(mound.scale(lot.w * 0.3, 1.5, lot.d * 0.3), C.rubble, turned(hx, lot.y + 0.2, hz, lot.rot))
	ctx.place('ruin', hx, hz, lot.w * 0.36, lot.d * 0.36, lot.rot, lot.y, 1.4)
	rubble(ctx, lot, 5, inside(lot))
}

/** The states of a house that was hit, from the lightest to the heaviest. */
const HIT = [half, gableEnds, shell, corner]
const WALLS = ['brick', 'plaster', 'wall', 'whitewash', 'brickDark'] as const

/**
 * A town house on a w × d lot in a zone of the given damage (0 whole … 1 flattened): the more of it, the fewer houses
 * stand and the worse the rest are hit.
 */
export function ruin(ctx: BuildContext, x: number, z: number, w: number, d: number, rot: number, damage: number) {
	ctx.structure('brick', () => {
		const y = groundUnder(ctx.t, x, z, w, d, rot) - 0.3
		const [f0, f1] = BUILDING_KIT.townFloors
		const floors = f0 + Math.floor(ctx.rnd() * (f1 - f0 + 1))
		const wall = C[WALLS[Math.floor(ctx.look() * WALLS.length)]].clone().multiplyScalar(0.9 + ctx.look() * 0.2)
		const lot: Lot = { x, z, w, d, rot, y, floors, h: floors * F + 0.5, at: boxFrame(x, z, rot), wall }
		const roll = ctx.rnd()
		if (roll >= damage) standing(ctx, lot)
		else HIT[Math.min(HIT.length - 1, Math.floor((roll / damage) * (0.6 + damage) * 2.6))](ctx, lot)
	})
}
