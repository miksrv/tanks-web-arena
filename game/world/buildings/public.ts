import * as THREE from 'three'
import { STRUCTURES, type Material } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import { C, groundUnder, type BuildContext } from './builder'
import {
	annex,
	houseMaterial,
	boxFrame,
	chimney,
	door,
	footing,
	gables,
	hipRoof,
	roofColor,
	tilted,
	turned,
	walls,
	windows,
	type Body,
} from './houses'
import { gable, rafters } from './roofs'

// The public buildings of a village (BUILDING_KIT.publicForms): the game has nine, a map's villages get the few its kit
// rolled, so one map's village has a school and a smithy and the next one's a shop and a watchtower.

/** The main box of a public building on the lowest ground under it. */
function body(
	ctx: BuildContext,
	x: number,
	z: number,
	rot: number,
	w: number,
	d: number,
	h: number,
	logs: boolean,
): Body {
	const y = groundUnder(ctx.t, x, z, w, d, rot) - 0.3
	return { x, z, rot, w, d, y, h, at: boxFrame(x, z, rot), skin: logs ? 0.2 : 0 }
}

/** The wall of the map's houses and whether it is of logs. */
function houseWall(ctx: BuildContext): [THREE.Color, boolean] {
	const key = STRUCTURES.houseStyle[ctx.t.archetype][0]
	return [C[key], key === 'log' || key === 'logDark']
}

/** A school: a long house under a hipped roof, a row of large windows, a porch in the middle of the long side. */
function school(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const [wall, logs] = houseWall(ctx)
	const m = body(ctx, x, z, rot, 7, 13, 3.3, logs)
	const roof = roofColor(ctx, C[STRUCTURES.houseStyle[ctx.t.archetype][1]])
	footing(ctx, m)
	walls(ctx, m, wall, logs)
	b.shape(hipRoof(m.w + 1.2, 2.4, m.d + 1.2), roof, turned(x, m.y + m.h, z, rot))
	windows(ctx, m, 5, 1.9, 1.15)
	for (const k of [-0.3, 0.3]) {
		const [cx, cz] = m.at(0, k * m.d)
		chimney(ctx, cx, m.y + m.h + 1.4, cz, rot, 1.8)
	}
	ctx.place('house', x, z, m.w, m.d, rot, m.y, m.h + 2.2)
	const side = ctx.look() < 0.5 ? 1 : -1
	const [px, pz] = m.at(side * (m.w / 2 + 1.1), 0)
	if (!annex(ctx, px, pz, 2.2, 2.8, rot)) return
	b.box(2.2, 2.4, 2.8, wall, px, m.y + 1.2, pz, rot)
	b.prism(3.3, 1, 2.5, roof, px, m.y + 2.4, pz, rot + Math.PI / 2)
	const [dx, dz] = m.at(side * (m.w / 2 + 2.24), 0)
	b.box(0.06, 1.9, 1, C.timber, dx, m.y + 1.25, dz, rot)
	ctx.place('house', px, pz, 2.2, 2.8, rot, m.y, 2.8)
}

/** A village shop: a canopy on posts over the front, a wide window, a signboard, crates by the wall. */
function shop(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const [wall, logs] = houseWall(ctx)
	const m = body(ctx, x, z, rot, 6.5, 8, 3, logs)
	const roof = roofColor(ctx, C[STRUCTURES.houseStyle[ctx.t.archetype][1]])
	const end = ctx.look() < 0.5 ? 1 : -1
	footing(ctx, m)
	walls(ctx, m, wall, logs)
	b.prism(m.w + 1, 2.1, m.d + 0.8, roof, x, m.y + m.h - 0.05, z, rot)
	gables(ctx, m.at, rot, wall, m.y + m.h - 0.05, [m.w + 1, 2.1, m.d + 0.8])
	windows(ctx, m, 2, 1.7)
	const face = end * (m.d / 2 + m.skin + 0.05)
	const [dx, dz] = m.at(-1.6, face)
	b.box(1, 2, 0.06, C.timber, dx, m.y + 1.3, dz, rot)
	const [wx, wz] = m.at(1.1, face)
	b.box(2.6, 1.5, 0.05, C[ctx.t.kit.trim], wx, m.y + 1.75, wz, rot)
	b.box(2.3, 1.2, 0.07, C.window, ...lift(m.at(1.1, face + end * 0.03), m.y + 1.75), rot)
	const [sx, sz] = m.at(0, face + end * 0.03)
	b.box(3.4, 0.5, 0.06, C.trim, sx, m.y + 2.75, sz, rot)
	// The canopy
	const [cx, cz] = m.at(0, end * (m.d / 2 + 1.2))
	b.box(m.w + 0.3, 0.12, 2.4, roof, cx, m.y + 2.5, cz, rot)
	for (const k of [-1, 1]) {
		const [px, pz] = m.at(k * (m.w / 2 - 0.3), end * (m.d / 2 + 2.2))
		b.box(0.18, 2.2, 0.18, C.timber, px, m.y + 1.4, pz, rot)
	}
	b.box(m.w - 0.2, 0.3, 2.2, C.plank, cx, m.y + 0.3, cz, rot)
	ctx.place('house', x, z, m.w, m.d, rot, m.y, m.h + 2)
	const side = ctx.look() < 0.5 ? 1 : -1
	const [bx, bz] = m.at(side * (m.w / 2 + 0.9), -end * m.d * 0.2)
	if (!annex(ctx, bx, bz, 1.4, 2.4, rot)) return
	b.box(1.1, 0.9, 1.1, C.plank, bx, m.y + 0.6, bz, rot + 0.2)
	const [ex, ez] = m.at(side * (m.w / 2 + 0.9), -end * m.d * 0.2 + 1.2)
	b.box(0.9, 0.7, 0.9, C.timber, ex, m.y + 0.5, ez, rot - 0.3)
	ctx.place('wall', bx, bz, 1.2, 2.4, rot, m.y, 1)
}

/** A smithy: a low house with a wide dark door, a tall stone stack and an awning over the anvil. */
function smithy(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 5.5, 6.5, 2.7, false)
	const wall = C[STRUCTURES.houseStyle[ctx.t.archetype][2]]
	const roof = roofColor(ctx, C.roofGrey)
	const end = ctx.look() < 0.5 ? 1 : -1
	const side = ctx.look() < 0.5 ? 1 : -1
	footing(ctx, m)
	walls(ctx, m, wall, false)
	b.prism(m.w + 0.9, 1.6, m.d + 0.7, roof, x, m.y + m.h, z, rot)
	gables(ctx, m.at, rot, wall, m.y + m.h, [m.w + 0.9, 1.6, m.d + 0.7])
	const [dx, dz] = m.at(0, end * (m.d / 2 + 0.04))
	b.box(2.6, 2.1, 0.08, C.window, dx, m.y + 1.35, dz, rot)
	const [sx, sz] = m.at(-side * (m.w / 2 + 0.6), -end * m.d * 0.2)
	b.box(1.3, 6, 1.3, C.stone, sx, m.y + 3, sz, rot)
	b.box(1.6, 0.2, 1.6, C.brickDark, sx, m.y + 6.1, sz, rot)
	ctx.place('barn', sx, sz, 1.3, 1.3, rot, m.y, 6)
	ctx.place('barn', x, z, m.w, m.d, rot, m.y, m.h + 1.6)
	const [ax, az] = m.at(side * (m.w / 2 + 1.5), 0)
	if (!annex(ctx, ax, az, 3, m.d * 0.7, rot)) return
	b.shape(new THREE.BoxGeometry(3.3, 0.12, m.d * 0.7), roof, tilted(ax, m.y + 2.4, az, rot, -side * 0.22))
	for (const k of [-1, 1]) {
		const [px, pz] = m.at(side * (m.w / 2 + 2.8), k * m.d * 0.3)
		b.box(0.2, 2.1, 0.2, C.timber, px, m.y + 1.05, pz, rot)
	}
	b.box(0.5, 0.6, 0.5, C.timber, ax, m.y + 0.5, az, rot)
	b.box(0.3, 0.25, 0.8, C.slate, ax, m.y + 0.92, az, rot)
	const [qx, qz] = m.at(side * (m.w / 2 + 1), m.d * 0.25)
	b.shape(new THREE.CylinderGeometry(0.4, 0.35, 0.9, 8), C.timber, placeY(qx, m.y + 0.65, qz, rot))
}

/** A granary: a small log store on stone posts under a roof with wide eaves, steps up to its door. */
function granary(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 4.5, 5.5, 2.4, true)
	const lift = 0.9
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 0, 1]) {
			const [px, pz] = m.at(sx * (m.w / 2 - 0.4), sz * (m.d / 2 - 0.4))
			b.box(0.6, lift + 0.3, 0.6, C.stone, px, m.y + lift / 2, pz, rot)
		}
	}
	const raised: Body = { ...m, y: m.y + lift }
	walls(ctx, raised, C.logDark, true)
	const roof = roofColor(ctx, C.plank)
	b.prism(m.w + 1.8, 1.9, m.d + 1.4, roof, x, raised.y + m.h - 0.05, z, rot)
	gables(ctx, m.at, rot, C.logDark, raised.y + m.h - 0.05, [m.w + 1.8, 1.9, m.d + 1.4])
	const end = ctx.look() < 0.5 ? 1 : -1
	door(ctx, raised, end, 0.9, 1.6)
	for (const k of [0, 1]) {
		const [sx, sz] = m.at(0, end * (m.d / 2 + 0.5 + k * 0.45))
		b.box(1.1, 0.2, 0.45, C.plank, sx, m.y + lift - 0.1 - k * 0.4, sz, rot)
	}
	ctx.place('barn', x, z, m.w, m.d, rot, m.y, lift + m.h + 1.8)
}

/** A fire watchtower: four braced legs, a railed platform under a small tent roof, a ladder up one side. */
function watchtower(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 3.2, 3.2, 9, false)
	const top = m.y + m.h
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			const [px, pz] = m.at(sx * 1.4, sz * 1.4)
			b.box(0.3, m.h + 2.2, 0.3, C.timber, px, m.y + (m.h + 2.2) / 2, pz, rot)
		}
	}
	for (const y of [3, 6]) {
		for (const k of [-1, 1]) {
			const [ax, az] = m.at(k * 1.4, 0)
			b.box(0.16, 0.2, 2.8, C.timber, ax, m.y + y, az, rot)
			const [bx, bz] = m.at(0, k * 1.4)
			b.box(2.8, 0.2, 0.16, C.timber, bx, m.y + y, bz, rot)
		}
	}
	b.box(4, 0.25, 4, C.plank, x, top, z, rot)
	for (const k of [-1, 1]) {
		const [ax, az] = m.at(k * 1.95, 0)
		b.box(0.1, 0.9, 4, C.plank, ax, top + 0.6, az, rot)
		const [bx, bz] = m.at(0, k * 1.95)
		b.box(4, 0.9, 0.1, C.plank, bx, top + 0.6, bz, rot)
	}
	b.shape(new THREE.ConeGeometry(3.3, 1.9, 4), roofColor(ctx, C.roofGrey), placeY(x, top + 3.1, z, rot + Math.PI / 4))
	const [lx, lz] = m.at(0, 1.75)
	b.shape(new THREE.BoxGeometry(0.7, m.h + 0.4, 0.1), C.plank, placeY(lx, m.y + m.h / 2, lz, rot))
	ctx.place('tower', x, z, 3.2, 3.2, rot, m.y, m.h + 4)
}

/** The village council: whitewashed walls, tall windows and a porch of four columns under a pediment. */
function council(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 7.5, 10, 3.8, false)
	const wall = ctx.look() < 0.5 ? C.whitewash : C.plaster
	const roof = roofColor(ctx, ctx.look() < 0.5 ? C.roof : C.roofGrey)
	const end = ctx.look() < 0.5 ? 1 : -1
	footing(ctx, m)
	walls(ctx, m, wall, false)
	b.box(m.w + 0.3, 0.25, m.d + 0.3, C.trim, x, m.y + m.h - 0.1, z, rot)
	b.prism(m.w + 0.9, 2.3, m.d + 0.7, roof, x, m.y + m.h, z, rot)
	gables(ctx, m.at, rot, wall, m.y + m.h, [m.w + 0.9, 2.3, m.d + 0.7])
	windows(ctx, m, 4, 2.1, 1.5)
	door(ctx, m, end, 1.4, 2.4)
	chimney(ctx, ...lift(m.at(m.w * 0.2, -end * m.d * 0.2), m.y + m.h + 1.2), rot, 1.8)
	ctx.place('house', x, z, m.w, m.d, rot, m.y, m.h + 2.2)
	const pw = m.w * 0.7
	const [px, pz] = m.at(0, end * (m.d / 2 + 1.1))
	if (!annex(ctx, px, pz, pw, 2.2, rot)) return
	b.box(pw, 0.4, 2.2, C.stone, px, m.y + 0.3, pz, rot)
	for (let k = 0; k < 4; k++) {
		const [cx, cz] = m.at((k / 3 - 0.5) * (pw - 0.6), end * (m.d / 2 + 1.9))
		b.shape(new THREE.CylinderGeometry(0.2, 0.24, 3, 8), C.trim, placeY(cx, m.y + 2, cz, rot))
	}
	b.box(pw + 0.2, 0.35, 2.4, C.trim, px, m.y + 3.65, pz, rot)
	b.prism(pw + 0.4, 1.2, 2.6, roof, px, m.y + 3.8, pz, rot)
	ctx.place('house', px, pz, pw, 2.2, rot, m.y, 4.6)
}

/** A club: a whitewashed hall whose front rises over the roof, a signboard, wide steps and a flagpole. */
function club(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 8, 12, 4, false)
	const wall = ctx.look() < 0.5 ? C.whitewash : C.plaster
	const end = ctx.look() < 0.5 ? 1 : -1
	footing(ctx, m)
	walls(ctx, m, wall, false)
	b.prism(m.w + 0.8, 1.8, m.d + 0.3, roofColor(ctx, C.roofGrey), x, m.y + m.h, z, rot)
	rafters(ctx, m.at, rot, m.y + m.h, gable(m.w, 1.7), m.d)
	windows(ctx, m, 4, 2.2, 1.6)
	// The front: a wall higher than the ridge, stepped, with pilasters
	const face = end * (m.d / 2 + 0.25)
	b.box(m.w + 0.5, 4.8, 0.5, wall, ...lift(m.at(0, face), m.y + 2.4), rot)
	b.box(m.w * 0.55, 1.7, 0.5, wall, ...lift(m.at(0, face), m.y + 5.6), rot)
	b.box(m.w * 0.55 + 0.2, 0.16, 0.7, C.trim, ...lift(m.at(0, face), m.y + 6.5), rot)
	for (const k of [-1.5, -0.5, 0.5, 1.5]) {
		b.box(0.4, 4.4, 0.2, C.trim, ...lift(m.at(k * 2.4, face + end * 0.3), m.y + 2.5), rot)
	}
	b.box(1.6, 2.5, 0.1, C.timber, ...lift(m.at(0, face + end * 0.28), m.y + 1.6), rot)
	b.box(3.4, 0.7, 0.1, C.roof, ...lift(m.at(0, face + end * 0.28), m.y + 5.3), rot)
	b.box(4.5, 0.35, 1, C.stone, ...lift(m.at(0, face + end * 0.7), m.y + 0.3), rot)
	b.box(0.12, 9, 0.12, C.timber, ...lift(m.at(m.w / 2 + 0.6, face), m.y + 4.5), rot)
	ctx.place('house', x, z, m.w, m.d + 0.6, rot, m.y, m.h + 1.8)
}

/** A fire shed: two wide doors for the carts, a lookout tower with a bell on one corner. */
function fireShed(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 7.5, 8, 3.2, false)
	const wall = C[STRUCTURES.houseStyle[ctx.t.archetype][2]]
	const roof = roofColor(ctx, C.roof)
	const end = ctx.look() < 0.5 ? 1 : -1
	const side = ctx.look() < 0.5 ? 1 : -1
	footing(ctx, m)
	walls(ctx, m, wall, false)
	b.prism(m.w + 0.9, 2, m.d + 0.7, roof, x, m.y + m.h, z, rot)
	gables(ctx, m.at, rot, wall, m.y + m.h, [m.w + 0.9, 2, m.d + 0.7])
	rafters(ctx, m.at, rot, m.y + m.h, gable(m.w, 1.9), m.d)
	for (const k of [-1, 1]) {
		b.box(2.7, 2.6, 0.06, C[ctx.t.kit.trim], ...lift(m.at(k * 1.6, end * (m.d / 2 + 0.03)), m.y + 1.5), rot)
		b.box(2.3, 2.3, 0.1, C.roof, ...lift(m.at(k * 1.6, end * (m.d / 2 + 0.05)), m.y + 1.45), rot)
	}
	const [tx, tz] = m.at(side * (m.w / 2 - 1.1), -end * (m.d / 2 - 1.1))
	b.box(2.3, 8, 2.3, C.plank, tx, m.y + 4, tz, rot)
	b.box(2.9, 0.2, 2.9, C.timber, tx, m.y + 8, tz, rot)
	for (const i of [-1, 1]) {
		for (const j of [-1, 1]) {
			const [px, pz] = boxFrame(tx, tz, rot)(i * 1.1, j * 1.1)
			b.box(0.18, 1.8, 0.18, C.timber, px, m.y + 9, pz, rot)
		}
	}
	b.shape(new THREE.CylinderGeometry(0.2, 0.42, 0.6, 8), C.gilt, placeY(tx, m.y + 9.3, tz, rot))
	b.shape(new THREE.ConeGeometry(2.2, 1.6, 4), roof, placeY(tx, m.y + 10.7, tz, rot + Math.PI / 4))
	ctx.place('barn', x, z, m.w, m.d, rot, m.y, m.h + 1.8)
	ctx.place('barn', tx, tz, 2.3, 2.3, rot, m.y, 10)
}

/** A sawmill: a long roof on posts over the saw bench, stacks of logs and of sawn planks under it. */
function sawmill(ctx: BuildContext, x: number, z: number, rot: number) {
	const { b } = ctx
	const m = body(ctx, x, z, rot, 7, 12, 3.6, false)
	const roof = roofColor(ctx, C.plank)
	for (const i of [-1, 1]) {
		for (let k = 0; k < 4; k++) {
			b.box(0.3, m.h, 0.3, C.timber, ...lift(m.at(i * 3.2, (k / 3 - 0.5) * 11.4), m.y + m.h / 2), rot)
		}
		b.box(0.25, 0.3, 11.8, C.timber, ...lift(m.at(i * 3.2, 0), m.y + m.h - 0.1), rot)
	}
	b.prism(m.w + 1, 1.7, m.d + 0.8, roof, x, m.y + m.h, z, rot)
	rafters(ctx, m.at, rot, m.y + m.h, gable(m.w, 1.6), m.d)
	// Logs across one end, planks at the other, the bench with its blade between them
	const logs = m.at(0, -3.6)
	for (const [row, n] of [
		[0, 5],
		[1, 4],
		[2, 3],
	]) {
		for (let k = 0; k < n; k++) {
			const log = new THREE.CylinderGeometry(0.42, 0.42, 5.6, 7).rotateZ(Math.PI / 2)
			const [lx, lz] = m.at(0, -3.6 + (k - (n - 1) / 2) * 0.86)
			b.shape(log, C.log, placeY(lx, m.y + 0.65 + row * 0.74, lz, rot))
		}
	}
	const planks = m.at(-1.2, 3.8)
	b.box(2.6, 2, 3.4, C.plank, planks[0], m.y + 1.2, planks[1], rot)
	b.box(2.7, 0.1, 3.5, C.timber, planks[0], m.y + 1.4, planks[1], rot)
	const bench = m.at(0.6, 0.3)
	b.box(1.2, 0.9, 3, C.timber, bench[0], m.y + 0.7, bench[1], rot)
	const blade = new THREE.CylinderGeometry(0.6, 0.6, 0.06, 12).rotateZ(Math.PI / 2)
	b.shape(blade, C.concrete, placeY(bench[0], m.y + 1.25, bench[1], rot))
	// Open under the roof: only what lies there stops anything
	ctx.place('wall', logs[0], logs[1], 5.6, 4.2, rot, m.y, 2.5)
	ctx.place('wall', planks[0], planks[1], 2.6, 3.4, rot, m.y, 2.2)
	ctx.place('wall', bench[0], bench[1], 1.2, 3, rot, m.y, 1.2)
	for (const i of [-1, 1])
		for (const k of [-0.5, 0.5]) ctx.place('barn', ...m.at(i * 3.2, k * 11.4), 0.3, 0.3, rot, m.y, m.h)
}

const lift = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z]

const FORMS = [school, shop, smithy, granary, watchtower, council, club, fireShed, sawmill]
/** The ground each form needs, with its porch, canopy or awning: [w, d]. */
export const PUBLIC_SIZE: readonly (readonly [number, number])[] = [
	[11, 14.5],
	[9, 13],
	[11, 8],
	[6.5, 8.5],
	[4.5, 4.5],
	[9, 14.5],
	[9.6, 14],
	[8.6, 9],
	[8.2, 13],
]

/** A public building of form `form` (an index into the game's forms, from the map's kit). */
export function publicBuilding(ctx: BuildContext, form: number, x: number, z: number, rot: number) {
	ctx.structure(MATERIAL[form] ?? houseMaterial(ctx), () => FORMS[form](ctx, x, z, rot))
}
/** What each form is built of (null: what the map's houses are). */
const MATERIAL: readonly (Material | null)[] = [null, null, 'brick', 'wood', 'wood', 'brick', 'brick', 'wood', 'wood']
