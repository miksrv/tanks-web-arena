import * as THREE from 'three'
import { BUILDING_KIT, POINTS } from '../../config'
import type { Terrain } from '../terrain'
import { C, footprintClear, frameAt, groundUnder, isWetOrRoad, nearRailway, type BuildContext } from './builder'
import { zoneDamage } from './damage'
import { roofColor } from './houses'
import { ruin } from './ruins'
import { church } from './village'

type Hall = [along: number, across: number, length: number, depth: number]

/**
 * On the square of a point in the town (its flag's pad), with `margin` m to spare: nothing is built there. The rest
 * of the point's circle is the town as it stands.
 */
const inCircle = (t: Terrain, x: number, z: number, margin: number) =>
	t.neutrals.some((n) => Math.hypot(n.x - x, n.z - z) < POINTS.pad + margin)

/** The town: houses of two to four floors, each hit as hard as the zone's damage rolls, on a street grid aligned with the main street (the bridge road), skipping the river. */
export function town(ctx: BuildContext, cx: number, cz: number, r: number, rot: number) {
	ctx.rubble = true
	const { t, rnd } = ctx
	const pitch = 24
	const damage = zoneDamage(cx, cz, BUILDING_KIT.damage.town)
	const w = t.riverWidth / 2
	const at = frameAt(cx, cz, rot)
	// The church stands on one bank beside the main street
	const side = rnd() < 0.5 ? 1 : -1
	// A railway or a road through the middle of the town: the church moves along the main street, off them
	const chRot = -rot + 0.2
	const free = (p: [number, number]) =>
		!nearRailway(t, p[0], p[1], 18) &&
		!inCircle(t, p[0], p[1], 10) &&
		footprintClear(t, p[0], p[1], 8.6, 14.4, chRot)
	let ch: [number, number] | null = at((t.hasRiver ? w + 36 : 20) * side, 18)
	for (let k = 1; k < 4 && !free(ch); k++) ch = at((20 + k * 14) * side, 18)
	if (!free(ch)) ch = null
	if (ch) church(ctx, ch[0], ch[1], chRot, true)
	const [chx, chz] = ch ?? [Infinity, Infinity]
	for (let ga = -3; ga <= 3; ga++) {
		for (let gs = -3; gs <= 3; gs++) {
			if (gs === 0) continue // the main street
			const [x, z] = at(ga * pitch + (rnd() - 0.5) * 4, gs * pitch + (rnd() - 0.5) * 4)
			if (Math.hypot(x - cx, z - cz) > r - 10) continue
			if (Math.abs(t.riverDist(x, z)) < w + 24) continue
			if (Math.hypot(x - chx, z - chz) < 16 || inCircle(t, x, z, 12)) continue
			if (isWetOrRoad(t, x, z) || nearRailway(t, x, z, 14) || rnd() < 0.15) continue
			const bw = 9 + rnd() * 5
			const bd = 9 + rnd() * 5
			const brot = -rot + (rnd() - 0.5) * 0.2
			if (!footprintClear(t, x, z, bw, bd, brot)) continue
			ruin(ctx, x, z, bw, bd, brot, damage)
		}
	}
	ctx.rubble = false
}

/** Factory district in the centre: brick halls and a chimney behind a yard wall, each hall hit as the zone's damage rolls. */
export function factory(ctx: BuildContext, cx: number, cz: number, r: number, rot: number) {
	ctx.rubble = true
	const { t, rnd } = ctx
	const w = t.riverWidth / 2
	const at = frameAt(cx, cz, rot)
	const halls: Hall[] = [
		[-34, 30, 30, 15],
		[-34, -30, 24, 14],
		[34, 32, 28, 15],
		[34, -28, 26, 13],
		[0, 55, 22, 12],
	]
	const fits = (x: number, z: number, hl: number, hd: number) => {
		if (Math.hypot(x - cx, z - cz) > r - 8 || Math.abs(t.riverDist(x, z)) < w + hd / 2 + 10) return false
		// The whole footprint must be on dry ground off the roads (boxes turn opposite to the district's heading)
		if (!footprintClear(t, x, z, hl, hd, -rot)) return false
		if (nearRailway(t, x, z, Math.hypot(hl, hd) / 2 + 6) || inCircle(t, x, z, Math.hypot(hl, hd) / 2)) return false
		return ctx.list.every((o) => o.kind !== 'factory' || Math.hypot(o.box.x - x, o.box.z - z) > (hl + hd) / 2 + 4)
	}
	let any = false
	const damage = zoneDamage(cx, cz, BUILDING_KIT.damage.factory)
	for (const [a0, s0, hl, hd] of halls) {
		if (rnd() < 0.2) continue
		// Down to half its walls, or gutted (the walls stand, the roof is gone), or whole
		const hit = rnd()
		const state = hit < damage * 0.6 ? 'ruined' : hit < damage ? 'gutted' : 'whole'
		// Slide the hall away from the river (and sideways) until it fits; a meander or a road may be in the way
		let spot: [number, number] | null = null
		for (let k = 0; k < 6 && !spot; k++) {
			const p = at(a0 + Math.sign(a0 || 1) * k * 10, s0 + (k % 2 ? 8 : 0))
			if (fits(p[0], p[1], hl, hd)) spot = p
		}
		if (!spot) continue
		hall(ctx, spot[0], spot[1], hl, hd, rot, state)
		any = true
	}
	if (any) chimney(ctx, at, w)
	// A yard wall is too thin for a heap: it falls to its footing like any other wall
	ctx.rubble = false
	yardWalls(ctx, at, w, rot)
}

type HallState = 'whole' | 'gutted' | 'ruined'

/**
 * A factory hall. Whole, it is a brick block with piers, tall windows and the map's roof; gutted, its four walls
 * stand open to the sky over the roof's trusses; ruined, the walls are broken down in steps round a floor of rubble.
 */
function hall(ctx: BuildContext, x: number, z: number, hl: number, hd: number, rot: number, state: HallState) {
	ctx.structure('brick', () => {
		const { t, b, rnd } = ctx
		const y = groundUnder(t, x, z, hl, hd, -rot) - 0.3
		const h = 8
		const col = rnd() < 0.5 ? C.brick : C.brickDark
		const local = frameAt(x, z, rot)
		// `rot` is the district's heading in the frameAt convention; boxes and colliders turn the other way (see yardWalls)
		b.box(hl + 0.3, 0.9, hd + 0.3, C.stone, x, y + 0.3, z, -rot)
		// `wh`: how tall the wall stands at window column k of long side i (0: the +1 side, 1: the −1 side)
		const glazing = (wall: (k: number, i: number) => number) => {
			for (const [i, side] of [1, -1].entries()) {
				const wh = (k: number) => wall(k, i)
				for (let k = -2; k <= 2; k++) {
					if (wh(k) < h * 0.55 + 1.4) continue
					const [wx, wz] = local(k * hl * 0.17, side * (hd / 2 - 0.3))
					b.box(2.0, 2.4, 0.66, C.window, wx, y + h * 0.55, wz, -rot)
				}
				// Brick piers between the windows
				for (let k = -3; k <= 2; k++) {
					const ph = Math.min(wh(k), wh(k + 1))
					const [px, pz] = local((k + 0.5) * hl * 0.17, side * (hd / 2 + 0.06))
					if (ph > 1) b.box(0.55, ph, 0.14, C.brickDark, px, y + ph / 2, pz, -rot)
				}
			}
		}
		if (state === 'whole') {
			b.box(hl, h, hd, col, x, y + h / 2, z, -rot)
			hallRoof(ctx, x, y + h, z, hl, hd, rot)
			glazing(() => h)
			ctx.place('factory', x, z, hl, hd, -rot, y, h + 2)
			return
		}
		// The walls in pieces: the long ones in six, the ends in two; each piece its own height and its own collider
		const ruined = state === 'ruined'
		const tall = () => (!ruined ? h : rnd() < 0.2 ? 0.8 : 2 + rnd() * 6)
		const long = [1, -1].map(() => Array.from({ length: 6 }, tall))
		;[1, -1].forEach((side, i) => {
			long[i].forEach((ph, k) => {
				const [px, pz] = local(((k + 0.5) / 6 - 0.5) * hl, side * (hd / 2 - 0.3))
				b.box(hl / 6, ph, 0.6, col, px, y + ph / 2, pz, -rot)
				if (ph > 1.5) ctx.place('factory', px, pz, hl / 6, 0.6, -rot, y, ph)
			})
			for (const k of [0, 1]) {
				const ph = tall()
				const [px, pz] = local(side * (hl / 2 - 0.3), (k - 0.5) * hd * 0.5)
				b.box(0.6, ph, hd / 2, col, px, y + ph / 2, pz, -rot)
				if (ph > 1.5) ctx.place('factory', px, pz, 0.6, hd / 2, -rot, y, ph)
				if (!ruined) b.prism(hd / 2, 1, 0.6, col, px, y + ph, pz, -rot + Math.PI / 2)
			}
		})
		glazing((k, i) => long[i][Math.max(0, Math.min(5, k + 3))])
		// What is left of the roof: bare trusses over a gutted hall, heaps on the floor of a ruined one
		for (let k = -2; k <= 2 && !ruined; k++) {
			if (rnd() < 0.3) continue
			const [tx, tz] = local(k * hl * 0.17, 0)
			b.box(0.3, 0.3, hd, C.slate, tx, y + h - 0.2, tz, -rot)
			b.prism(0.3, 1.6, hd, C.slate, tx, y + h, tz, -rot + Math.PI / 2)
		}
		for (let k = 0; k < (ruined ? 5 : 2); k++) {
			const [px, pz] = local((rnd() - 0.5) * hl * 0.8, (rnd() - 0.5) * hd * 0.7)
			b.rubble(px, y, pz, 1 + rnd() * 1.8, rnd)
		}
	})
}

/** A hall's roof at `y`, of the kind the map's kit rolled: one wide gable, a saw-tooth of skylights, or flat with a lantern. */
function hallRoof(ctx: BuildContext, x: number, y: number, z: number, hl: number, hd: number, rot: number) {
	const { b, t } = ctx
	const roof = roofColor(ctx, C.roofGrey)
	if (t.kit.hallRoof === 1) {
		const local = frameAt(x, z, rot)
		const n = Math.max(3, Math.round(hl / 6))
		for (let k = 0; k < n; k++) {
			const [px, pz] = local(((k + 0.5) / n - 0.5) * hl, 0)
			b.prism(hl / n, 1.9, hd + 0.4, roof, px, y, pz, -rot)
		}
	} else if (t.kit.hallRoof === 2) {
		b.box(hl + 0.5, 0.5, hd + 0.5, C.brickDark, x, y + 0.25, z, -rot)
		b.box(hl * 0.7, 1.4, hd * 0.3, C.window, x, y + 1.1, z, -rot)
		b.box(hl * 0.7 + 0.6, 0.22, hd * 0.3 + 0.6, roof, x, y + 1.9, z, -rot)
	} else b.prism(hl + 0.6, 2.2, hd + 0.4, roof, x, y, z, -rot)
}

/** Chimney beside the main hall, moved along until it is clear of the river and the roads. */
function chimney(ctx: BuildContext, at: (a: number, s: number) => [number, number], riverHalf: number) {
	const { t, b } = ctx
	const blocked = (x: number, z: number) => Math.abs(t.riverDist(x, z)) < riverHalf + 12 || isWetOrRoad(t, x, z)
	let [x, z] = at(-50, 12)
	for (let k = 0; k < 4 && blocked(x, z); k++) [x, z] = at(-50 - k * 10, 12 + k * 6)
	if (inCircle(t, x, z, 4)) return
	if (Math.abs(t.riverDist(x, z)) <= riverHalf + 12 || t.biome(x, z) === 'water') return
	const y = t.height(x, z) - 0.3
	ctx.structure('brick', () => {
		b.shape(
			new THREE.CylinderGeometry(1.0, 1.5, 24, 10),
			C.brickDark,
			new THREE.Matrix4().makeTranslation(x, y + 12, z),
		)
		ctx.place('factory', x, z, 3, 3, 0, y, 24)
	})
}

/** Yard wall with gaps along the main street on both sides. */
function yardWalls(ctx: BuildContext, at: (a: number, s: number) => [number, number], riverHalf: number, rot: number) {
	const { t, b, rnd } = ctx
	for (const s of [-1, 1]) {
		for (let a = -70; a <= 70; a += 24) {
			if (rnd() < 0.3) continue
			const [x, z] = at(a, s * 14)
			if (Math.abs(t.riverDist(x, z)) < riverHalf + 20 || isWetOrRoad(t, x, z) || inCircle(t, x, z, 9)) continue
			const y = t.height(x, z) - 0.3
			ctx.structure('brick', () => {
				b.box(16, 2.0, 0.5, C.brick, x, y + 1.0, z, -rot)
				ctx.place('wall', x, z, 16, 0.5, -rot, y, 2.0)
			})
		}
	}
}
