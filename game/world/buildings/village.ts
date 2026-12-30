import * as THREE from 'three'
import { BUILDING_KIT } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import { shuffled } from '../../core/math'
import type { Lot, Settlement } from '../terrain'
import { C, clearSpot, footprintClear, groundUnder, isWetOrRoad, type BuildContext } from './builder'
import { burntHouse, zoneDamage } from './damage'
import { barn, boxFrame, dwelling, roofColor, walls } from './houses'
import { brickHouse, chapel, warehouse, waterTower } from './kit'
import { onLot } from './lots'
import { PUBLIC_SIZE, publicBuilding } from './public'
import { squareChurch } from './town'

/** The largest w × d footprint of each kind of house (with the roof's overhang). */
export const LARGEST = {
	house: [8.3, 9.6],
	barn: [10.8, 14.6],
	brickHouse: [8.5, 11],
	church: [8.6, 19.8], // the nave and the apse at its east end
	chapel: [5.6, 7.9],
	well: [2.2, 2.2],
} as const

/** A village house or a barn in the style of the map's country, in one of the forms the map's kit holds. */
export function house(ctx: BuildContext, x: number, z: number, rot: number, kind: 'house' | 'barn') {
	if (kind === 'barn') barn(ctx, x, z, rot)
	else dwelling(ctx, x, z, rot)
}

/** An onion dome: a faceted bulb `r` wide on a short neck, its foot at the origin, with a cross on top. */
function onion(ctx: BuildContext, x: number, y: number, z: number, r: number) {
	const profile = [
		[0.42, 0],
		[0.42, 0.25],
		[0.95, 0.75],
		[1, 1.1],
		[0.72, 1.6],
		[0.3, 2.05],
		[0.06, 2.5],
	].map(([px, py]) => new THREE.Vector2(px * r, py * r))
	const at = new THREE.Matrix4().makeTranslation(x, y, z)
	ctx.b.shape(new THREE.LatheGeometry(profile, 8), ctx.t.season === 'winter' ? C.domeSnow : C.dome, at)
	ctx.b.box(0.14, 1.6, 0.14, C.gilt, x, y + r * 2.5 + 0.7, z)
	ctx.b.box(0.8, 0.14, 0.14, C.gilt, x, y + r * 2.5 + 1, z)
}

/**
 * Church: a nave with tall windows and an apse, an onion dome on a drum over it, and a bell tower with an open
 * belfry under a tent roof. A ruined one has no roof and no domes, and a broken tower.
 */
export function church(ctx: BuildContext, x: number, z: number, rot: number, ruined: boolean) {
	ctx.structure('brick', () => {
		const { t, b } = ctx
		const w = 8
		const d = 14
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const h = ruined ? 4.5 : 6
		const wallColor = ruined ? C.brickDark : C.church
		const c = Math.cos(rot)
		const s = Math.sin(rot)
		const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c]
		b.box(w + 0.3, 0.7, d + 0.3, C.stone, x, y + 0.25, z, rot)
		b.box(w, h, d, wallColor, x, y + h / 2, z, rot)
		// Tall windows down both sides
		for (const side of [1, -1]) {
			for (const k of [-0.5, 0.5, 1.5]) {
				const [wx, wz] = at(side * (w / 2 + 0.03), k * 3.2)
				b.box(0.06, Math.min(2.6, h - 2), 0.8, C.window, wx, y + 1.6 + Math.min(2.6, h - 2) / 2, wz, rot)
			}
		}
		const tz = -d / 2 + 2
		const [tx, tzw] = at(0, tz)
		const th = ruined ? 9 : 11
		b.box(4, th, 4, wallColor, tx, y + th / 2, tzw, rot)
		const [dx, dz] = at(0, -d / 2 - 0.03)
		b.box(1.5, 2.6, 0.08, C.timber, dx, y + 1.5, dz, rot)
		if (!ruined) {
			const roof = roofColor(ctx, C.roofGrey)
			b.prism(w + 0.6, 3, d + 0.4, roof, x, y + h, z, rot)
			// The apse at the east end
			const [ax, az] = at(0, d / 2)
			b.shape(new THREE.CylinderGeometry(2.6, 2.6, h - 1, 8), wallColor, placeY(ax, y + (h - 1) / 2, az, rot))
			b.shape(new THREE.ConeGeometry(2.9, 1.8, 8), roof, placeY(ax, y + h - 1 + 0.9, az, rot))
			ctx.place('church', ax, az, 5.2, 5.2, rot, y, h)
			// The dome over the nave on its drum
			const [mx, mz] = at(0, 2.5)
			b.shape(new THREE.CylinderGeometry(1.5, 1.5, 3, 8), wallColor, placeY(mx, y + h + 2.6, mz, rot))
			onion(ctx, mx, y + h + 4.1, mz, 1.9)
			// The belfry: an open stage on posts, a tent roof and a small dome
			for (const [px, pz] of [
				[1.6, 1.6],
				[1.6, -1.6],
				[-1.6, 1.6],
				[-1.6, -1.6],
			]) {
				const [qx, qz] = at(px, tz + pz)
				b.box(0.6, 2.2, 0.6, wallColor, qx, y + th + 1.1, qz, rot)
			}
			b.box(4.3, 0.4, 4.3, wallColor, tx, y + th + 2.4, tzw, rot)
			b.shape(new THREE.ConeGeometry(3.1, 4.2, 4), roof, placeY(tx, y + th + 4.7, tzw, rot + Math.PI / 4))
			onion(ctx, tx, y + th + 6.6, tzw, 0.9)
		}
		ctx.place('church', x, z, w, d, rot, y, h + 3)
		ctx.place('church', tx, tzw, 4, 4, rot, y, th + (ruined ? 0 : 2.6))
	})
}

/**
 * A wooden tent church: a log body with an eight-sided drum and a tall tent roof over it, a low porch house at the
 * west end and an apse at the east one. It stands on the same ground as the stone church.
 */
export function woodChurch(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('wood', () => {
		const { t, b } = ctx
		const w = 6.4
		const d = 13
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const at = boxFrame(x, z, rot)
		const roof = roofColor(ctx, C.plank)
		const h = 5.5
		b.box(w + 0.3, 0.7, d + 0.3, C.stone, x, y + 0.25, z, rot)
		// The body under the tent, the porch house before it and the apse behind
		const [mx, mz] = at(0, 0.5)
		walls(ctx, { x: mx, z: mz, rot, w, d: 6.4, y, h, at: boxFrame(mx, mz, rot), skin: 0.2 }, C.logDark, true)
		const [px, pz] = at(0, -4.6)
		walls(
			ctx,
			{ x: px, z: pz, rot, w: 5, d: 3.8, y, h: 3.4, at: boxFrame(px, pz, rot), skin: 0.2 },
			C.logDark,
			true,
		)
		b.prism(5.9, 1.8, 4.2, roof, px, y + 3.4, pz, rot)
		const [ax, az] = at(0, 5.1)
		walls(
			ctx,
			{ x: ax, z: az, rot, w: 4, d: 2.8, y, h: 3.2, at: boxFrame(ax, az, rot), skin: 0.2 },
			C.logDark,
			true,
		)
		b.prism(4.8, 1.5, 3.2, roof, ax, y + 3.2, az, rot)
		b.shape(new THREE.CylinderGeometry(3.3, 3.5, 2.4, 8), C.logDark, placeY(mx, y + h + 1.2, mz, rot + Math.PI / 8))
		b.shape(new THREE.ConeGeometry(4.2, 7.5, 8), roof, placeY(mx, y + h + 2.4 + 3.75, mz, rot + Math.PI / 8))
		onion(ctx, mx, y + h + 9.6, mz, 0.9)
		for (const side of [1, -1]) {
			const [wx, wz] = at(side * (w / 2 + 0.24), 0.5)
			b.box(0.06, 1.6, 0.7, C.window, wx, y + 2.8, wz, rot)
			b.box(
				0.05,
				1.9,
				1,
				C[t.kit.trim],
				wx - side * 0.03 * Math.cos(rot),
				y + 2.8,
				wz + side * 0.03 * Math.sin(rot),
				rot,
			)
		}
		const [dx, dz] = at(0, -6.5 - 0.24)
		b.box(1.3, 2.2, 0.08, C.timber, dx, y + 1.4, dz, rot)
		ctx.place('church', x, z, w, d, rot, y, 3.6)
		ctx.place('church', mx, mz, w, 6.4, rot, y, h + 8)
	})
}

/** Low dry-stone wall, length `len` along `rot`; skipped where it would cross a road or water. */
export function stoneWall(ctx: BuildContext, x: number, z: number, rot: number, len: number) {
	const { t, b } = ctx
	const c = Math.cos(rot)
	const s = Math.sin(rot)
	for (let d = -len / 2; d <= len / 2; d += len / 4) if (isWetOrRoad(t, x + c * d, z + s * d)) return
	ctx.structure('stone', () => {
		const y = t.height(x, z) - 0.2
		b.box(len, 1.1, 0.5, C.stone, x, y + 0.55, z, -rot)
		b.box(len, 0.12, 0.6, C.stone, x, y + 1.12, z, -rot)
		ctx.place('wall', x, z, len, 0.5, -rot, y, 1.1)
	})
}

/** The village well, of the kind the map's kit rolled: under a small roof, with a sweep, or a windlass under a lid. */
function well(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('stone', () => {
		const { t, b } = ctx
		const y = t.height(x, z) - 0.2
		const kind = t.kit.well
		const c = Math.cos(rot)
		const s = Math.sin(rot)
		if (kind === 1) {
			// A sweep well: a log frame, a forked post beside it and a long pole across the fork
			b.box(1.5, 0.9, 1.5, C.logDark, x, y + 0.45, z, rot)
			b.box(1.1, 0.06, 1.1, C.window, x, y + 0.91, z, rot)
			b.box(0.3, 4, 0.3, C.timber, x + 2.6 * c, y + 2, z - 2.6 * s, rot)
			const pole = new THREE.Matrix4()
				.makeRotationY(rot)
				.multiply(new THREE.Matrix4().makeRotationZ(0.42))
				.setPosition(x + 1.9 * c, y + 3.9, z - 1.9 * s)
			b.shape(new THREE.BoxGeometry(6.4, 0.16, 0.16), C.timber, pole)
			b.box(0.06, 2.4, 0.06, C.timber, x - 0.75 * c, y + 1.7, z + 0.75 * s, rot)
			ctx.place('well', x, z, 1.5, 1.5, rot, y, 0.9)
			return
		}
		b.box(1.6, 1.0, 1.6, kind === 2 ? C.logDark : C.stone, x, y + 0.5, z, rot)
		for (const k of [-1, 1]) b.box(0.12, 2.2, 0.12, C.timber, x + k * 0.7 * c, y + 1.6, z - k * 0.7 * s, rot)
		if (kind === 2) {
			// A windlass with its crank under a flat lid
			const drum = new THREE.CylinderGeometry(0.16, 0.16, 1.4, 6).rotateZ(Math.PI / 2)
			b.shape(drum, C.plank, placeY(x, y + 1.9, z, rot))
			b.box(0.06, 0.5, 0.06, C.timber, x + 0.85 * c, y + 1.7, z - 0.85 * s, rot)
			b.box(2.3, 0.1, 2, roofColor(ctx, C.plank), x, y + 2.75, z, rot)
		} else b.prism(2.2, 0.7, 2.2, roofColor(ctx, C.roof), x, y + 2.6, z, rot)
		ctx.place('well', x, z, 1.6, 1.6, rot, y, 2.6)
	})
}

/** A house and a barn facing each other across the yard. */
function farm(ctx: BuildContext, s: Settlement) {
	const { x: cx, z: cz, rot } = s
	const { rnd } = ctx
	const c = Math.cos(rot)
	const sn = Math.sin(rot)
	// Positions use the street frame (angle `rot` from +x toward +z); a box turns the other way, hence the minus
	const hrot = -rot + (rnd() - 0.5) * 0.2
	const brick = rnd() < ctx.t.kit.brick
	const brot = -rot + Math.PI / 2 + (rnd() - 0.5) * 0.2
	// Each building slides across the yard's axis off a road (or is left out)
	const [hw, hd] = brick ? LARGEST.brickHouse : LARGEST.house
	const hp = clearSpot(ctx.t, cx + c * 9, cz + sn * 9, hw, hd, hrot, -sn, c)
	if (hp && brick) brickHouse(ctx, hp[0], hp[1], hrot)
	else if (hp) house(ctx, hp[0], hp[1], hrot, 'house')
	const bp = clearSpot(ctx.t, cx - c * 10, cz - sn * 10, ...LARGEST.barn, brot, -sn, c)
	if (bp) house(ctx, bp[0], bp[1], brot, 'barn')
	if (s.walls) stoneWall(ctx, cx - sn * 12, cz + c * 12, rot, 18)
}

/**
 * The church, chapel or well in the middle of a village. Boxes turn opposite to the street frame's angle: `-rot`
 * squares a building with the lanes. It slides diagonally, between the lanes, off a road through the middle, or is
 * left out; returns where it stands.
 */
function centrePiece(ctx: BuildContext, s: Settlement): [number, number] | null {
	const { rot } = s
	const middle = s.church ? (ctx.t.kit.chapel ? 'chapel' : 'church') : 'well'
	const diag = rot + Math.PI / 4
	const [w, d] = LARGEST[middle]
	const at = clearSpot(ctx.t, s.x, s.z, w, d, -rot, Math.cos(diag), Math.sin(diag))
	if (at && middle === 'chapel') chapel(ctx, at[0], at[1], -rot)
	else if (at && middle === 'church' && ctx.t.kit.woodChurch) woodChurch(ctx, at[0], at[1], -rot)
	else if (at && middle === 'church') church(ctx, at[0], at[1], -rot, false)
	else if (at) well(ctx, at[0], at[1], -rot)
	return at
}

/** The village's public buildings, built first, while there is room: a few of the kinds the map has, each once. Returns the lots left. */
function publicBuildings(ctx: BuildContext, lots: readonly Lot[]): Lot[] {
	const { t, rnd } = ctx
	const kinds = t.kit.publicForms
	const first = Math.floor(rnd() * kinds.length)
	const left = shuffled(lots, rnd)
	for (let i = 0; i < Math.min(BUILDING_KIT.publicPerVillage, kinds.length); i++) {
		const form = kinds[(first + i) % kinds.length]
		const [fw, fd] = PUBLIC_SIZE[form]
		for (let k = 0; k < Math.min(8, left.length); k++) {
			const p = onLot(ctx, left[k], fw, fd, 2)
			if (!p) continue
			publicBuilding(ctx, form, p[0], p[1], -left[k].along)
			left.splice(k, 1)
			break
		}
	}
	return left
}

/** Village: houses along its streets (`Settlement.lots`), a church or a well in the middle, garden walls. */
export function village(ctx: BuildContext, s: Settlement) {
	if (s.variant === 'farm') {
		farm(ctx, s)
		return
	}
	const { t, rnd } = ctx
	const { kit } = t
	const { x: cx, z: cz, r, rot } = s
	// The village round a point has its church by the square; one in the country its church or well in the middle
	const central = s.kind === 'town'
	if (central) squareChurch(ctx, s, false)
	else centrePiece(ctx, s)
	// The share of the village's houses that burnt down
	const damage = zoneDamage(cx, cz, BUILDING_KIT.damage.village)
	const lots = central ? (s.lots ?? []).filter((l) => rnd() >= l.empty) : shuffled(s.lots ?? [], rnd)
	const left = publicBuildings(ctx, lots)
	let n = central ? left.length : 7 + Math.floor(rnd() * 4)
	for (const lot of left) {
		if (n <= 0) break
		const barn = rnd() < 0.25
		const store = barn && kit.warehouse
		const brick = !barn && rnd() < kit.brick
		const sway = -lot.along + (rnd() - 0.5) * 0.12
		if (store) {
			// Its long side to the street
			const p = onLot(ctx, lot, 17.5, 9.5, 1.5)
			if (!p) continue
			warehouse(ctx, p[0], p[1], Math.PI / 2 - lot.along, 9.5, 17.5)
			n--
			continue
		}
		// The largest footprint of the kind (its size is rolled when it is built)
		const [fw, fd] = barn ? LARGEST.barn : brick ? LARGEST.brickHouse : LARGEST.house
		const p = onLot(ctx, lot, fw, fd, 2)
		if (!p) continue
		if (barn) house(ctx, p[0], p[1], sway, 'barn')
		else if (brick) brickHouse(ctx, p[0], p[1], sway)
		else if (rnd() < damage) burntHouse(ctx, p[0], p[1], sway)
		else house(ctx, p[0], p[1], sway, 'house')
		n--
	}
	if (kit.waterTower && !ctx.list.some((b) => b.kind === 'tower')) villageTower(ctx, s)
	// Stone garden walls: low, solid, good for hull-down shooting
	if (!s.walls) return
	for (let k = 0; k < 3; k++) {
		const a = rot + k * 2.1 + rnd()
		const d = r * (0.6 + rnd() * 0.3)
		stoneWall(
			ctx,
			cx + Math.cos(a) * d,
			cz + Math.sin(a) * d,
			a + Math.PI / 2 + (rnd() - 0.5) * 0.5,
			12 + rnd() * 8,
		)
	}
}

/** The map's water tower at the edge of a village, clear of its houses and lanes. */
function villageTower(ctx: BuildContext, s: Settlement) {
	const { t, rnd } = ctx
	const a0 = rnd() * Math.PI * 2
	for (let k = 0; k < 8; k++) {
		const a = a0 + k * 0.8
		const d = s.r * (0.65 + (k % 2) * 0.2)
		const x = s.x + Math.cos(a) * d
		const z = s.z + Math.sin(a) * d
		if (ctx.list.some((b) => Math.hypot(b.box.x - x, b.box.z - z) < Math.max(b.box.hw, b.box.hd) + 6)) continue
		if (!footprintClear(t, x, z, 6, 6, -a)) continue
		waterTower(ctx, x, z, -a)
		return
	}
}
