import * as THREE from 'three'
import { BUILDING_KIT, STREETS } from '../../config'
import type { Lot, Settlement } from '../terrain'
import { C, footprintClear, frameAt, groundUnder, isWetOrRoad, nearRailway, type BuildContext } from './builder'
import { civicBuilding } from './civic'
import { zoneDamage } from './damage'
import { roofColor } from './houses'
import { warehouse } from './kit'
import { inCircle, onLot } from './lots'
import { arch } from './roofs'
import { ruin } from './ruins'
import { church } from './village'
import { worksBuilding } from './works'

/**
 * The church by the square in the middle of a town, off the main street; it moves along the street, away from the
 * middle, off a river, a railway or a road, or is left out.
 */
export function squareChurch(ctx: BuildContext, s: Settlement, ruined: boolean) {
	const { t, rnd } = ctx
	const at = frameAt(s.x, s.z, s.rot)
	const side = rnd() < 0.5 ? 1 : -1
	const from = t.hasRiver ? t.riverWidth / 2 + 36 : 20
	for (let k = 0; k < 4; k++) {
		const [x, z] = at((from + k * 14) * side, 17)
		if (nearRailway(t, x, z, 18) || inCircle(t, x, z, 10) || !footprintClear(t, x, z, 8.6, 14.4, -s.rot)) continue
		church(ctx, x, z, -s.rot, ruined)
		return
	}
}

/**
 * The town: houses of two to four floors along its streets (`Settlement.lots`), a warehouse here and there, each hit as
 * hard as the zone's damage rolls, skipping the river.
 */
export function town(ctx: BuildContext, s: Settlement) {
	const { rnd } = ctx
	ctx.rubble = true
	const damage = zoneDamage(s.x, s.z, BUILDING_KIT.damage.town)
	squareChurch(ctx, s, true)
	const civic = [...ctx.t.kit.civicForms]
	for (const lot of s.lots ?? []) {
		if (rnd() < lot.empty) continue
		if (civic.length && rnd() < BUILDING_KIT.civicChance) {
			// Shelled out, it is a ruin like the houses about it
			const stands = rnd() >= damage * BUILDING_KIT.civicDamage
			const form = civic.shift()
			if (stands && form !== undefined && civicBuilding(ctx, form, lot)) continue
		}
		if (rnd() < 0.08) {
			// Its long side to the street
			const p = onLot(ctx, lot, 15, 9.5, 2)
			if (p) warehouse(ctx, p[0], p[1], Math.PI / 2 - lot.along, 9.5, 15)
			continue
		}
		const w = 10.5 + rnd() * 3.5
		const d = 9.5 + rnd() * 3.5
		const p = onLot(ctx, lot, w, d, 2)
		if (p) ruin(ctx, p[0], p[1], w, d, -lot.along, damage)
	}
	ctx.rubble = false
}

/**
 * Factory district: brick halls and warehouses along its streets, each hall hit as the zone's damage rolls, a chimney
 * behind them, and lengths of yard wall where a lot is empty.
 */
export function factory(ctx: BuildContext, s: Settlement) {
	const { t, rnd } = ctx
	ctx.rubble = true
	const damage = zoneDamage(s.x, s.z, BUILDING_KIT.damage.factory)
	const bare: Lot[] = []
	let any = false
	const works = [...t.kit.worksForms]
	for (const lot of s.lots ?? []) {
		if (rnd() < lot.empty) {
			bare.push(lot)
			continue
		}
		if (works.length && rnd() < BUILDING_KIT.worksChance && worksBuilding(ctx, works[0], lot)) {
			works.shift()
			continue
		}
		if (rnd() < 0.2) {
			const l = 17 + rnd() * 4
			const p = onLot(ctx, lot, l, 9.5, 3)
			if (p) warehouse(ctx, p[0], p[1], Math.PI / 2 - lot.along, 9.5, l)
			continue
		}
		// Down to half its walls, or gutted (the walls stand, the roof is gone), or whole
		const hit = rnd()
		const state = hit < damage * 0.6 ? 'ruined' : hit < damage ? 'gutted' : 'whole'
		const l = 21 + rnd() * 6
		const d = 12.5 + rnd() * 2.5
		const p = onLot(ctx, lot, l, d, 3)
		if (!p) continue
		hall(ctx, p[0], p[1], l, d, lot.along, state)
		any = true
	}
	if (any) chimney(ctx, frameAt(s.x, s.z, s.rot), t.riverWidth / 2)
	// A yard wall is too thin for a heap: it falls to its footing like any other wall
	ctx.rubble = false
	for (const lot of bare) if (rnd() < 0.7) yardWall(ctx, lot)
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
					const [px, pz] = local((k + 0.5) * hl * 0.17, side * (hd / 2 + 0.1))
					if (ph > 1) b.box(0.55, ph, 0.2, C.brickDark, px, y + ph / 2, pz, -rot)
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

/** A hall's roof at `y`, of the kind the map's kit rolled: one wide gable, a saw-tooth of skylights, flat with a lantern, barrel vaults, a clerestory. */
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
	} else if (t.kit.hallRoof === 3) {
		// Barrel vaults side by side across the hall
		const local = frameAt(x, z, rot)
		const n = Math.max(2, Math.round(hl / 8))
		for (let k = 0; k < n; k++) {
			const [px, pz] = local(((k + 0.5) / n - 0.5) * hl, 0)
			b.profile(arch(hl / n, 2.2), hd + 0.4, roof, px, y, pz, -rot)
		}
	} else if (t.kit.hallRoof === 4) {
		// A clerestory: low slopes either side of a glazed middle with a roof of its own, along the hall
		b.prism(hd + 0.6, 1.6, hl + 0.4, roof, x, y, z, -rot + Math.PI / 2)
		b.box(hl * 0.86, 1.6, hd * 0.34, C.window, x, y + 1.7, z, -rot)
		b.prism(hd * 0.34 + 0.8, 0.8, hl * 0.86 + 0.5, roof, x, y + 2.5, z, -rot + Math.PI / 2)
	} else b.prism(hl + 0.6, 2.2, hd + 0.4, roof, x, y, z, -rot)
}

/** Chimney beside the main hall, moved along until it is clear of the river and the roads. */
function chimney(ctx: BuildContext, at: (a: number, s: number) => [number, number], riverHalf: number) {
	const { t, b } = ctx
	const blocked = (x: number, z: number) => Math.abs(t.riverDist(x, z)) < riverHalf + 12 || isWetOrRoad(t, x, z)
	// In the yard behind a row, between the streets
	const yard = STREETS.factory.block / 2
	const near = (x: number, z: number) => ctx.list.some((o) => Math.hypot(o.box.x - x, o.box.z - z) < o.box.hw + 4)
	const bad = (p: [number, number]) => blocked(...p) || near(...p)
	let [x, z] = at(-14, yard)
	for (let k = 1; k < 8 && bad([x, z]); k++) [x, z] = at(-14 - k * 8, k % 2 ? -yard : yard)
	if (bad([x, z])) return
	if (inCircle(t, x, z, 4)) return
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

/** A length of yard wall along the street, on the line of the fronts. */
function yardWall(ctx: BuildContext, lot: Lot) {
	const { t, b } = ctx
	const p = onLot(ctx, lot, 16, 0.5, 2)
	if (!p) return
	const [x, z] = p
	const y = t.height(x, z) - 0.3
	ctx.structure('brick', () => {
		b.box(16, 2.0, 0.5, C.brick, x, y + 1.0, z, -lot.along)
		ctx.place('wall', x, z, 16, 0.5, -lot.along, y, 2.0)
	})
}
