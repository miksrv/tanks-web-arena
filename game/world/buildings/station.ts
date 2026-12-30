import * as THREE from 'three'
import { DISTRICTS } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import type { Settlement } from '../terrain'
import type { Railway } from '../terrain/railway'
import { C, frameAt, groundUnder, type BuildContext } from './builder'
import { free } from './districts'
import { framed } from './civic'
import { boxFrame, gables, hipRoof, roofColor, turned } from './houses'
import { brickHouse, warehouse, waterTower } from './kit'
import { inCircle, onLot } from './lots'
import { siding } from './railway'
import { LARGEST, house } from './village'
import { wagon, wagonKind } from './wagons'

// A railway station: one of the districts of `DISTRICTS` (the others are in `districts.ts`).

const D = DISTRICTS

/**
 * A railway station on the line through the centre: one or two sidings beside it with single wagons standing on
 * them, the station building and its platform on the other side, a water tower, goods sheds beyond the sidings and
 * houses along the street behind the station.
 */
export function station(ctx: BuildContext, s: Settlement) {
	const { t, b, rnd } = ctx
	const rw = t.railway
	if (!rw) return
	const S = D.station
	const side = s.side ?? 1
	// The frame of the line: `a` along it from the foot of the district's middle, `q` to its right
	const sc = rw.along(s.x, s.z)
	const o = rw.at(sc)
	const dir = Math.atan2(rw.dz, rw.dx)
	const at = frameAt(o.x, o.z, dir)
	const rot = -dir
	const lines = S.lines[0] + Math.floor(rnd() * (S.lines[1] - S.lines[0] + 1))
	for (let k = 1; k <= lines; k++) siding(ctx, rw, sc - S.half, sc + S.half, side * S.track * k)

	// The station building with its platform: beside the way across, on the first side of it there is room
	const { w, d } = S.house
	const first = rnd() < 0.5 ? 1 : -1
	const stand = [first * 30, -first * 30, first * 46, -first * 46].find((a) => {
		const [x, z] = at(a, -side * (6.2 + d / 2))
		return free(ctx, x, z, w, d, rot)
	})
	if (stand !== undefined) {
		const [hx, hz] = at(stand, -side * (6.2 + d / 2))
		stationHouse(ctx, hx, hz, rot, side)
		const [px, pz] = at(stand, -side * 3.5)
		if (!inCircle(t, px, pz, 18.5)) b.box(36, 0.4, 2.6, C.concrete, px, rw.railTop(sc + stand) + 0.2, pz, rot)
	}
	stationYard(ctx, at, { side, rot, lines, away: -Math.sign(stand ?? first) })

	const sheds = S.sheds[0] + Math.floor(rnd() * (S.sheds[1] - S.sheds[0] + 1))
	for (let k = 0; k < sheds; k++) {
		const [x, z] = at(first * (k ? -34 : 34), side * (S.track * lines + 4 + 4.75))
		if (free(ctx, x, z, 17, 9.5, rot)) warehouse(ctx, x, z, Math.PI / 2 - dir, 9.5, 17)
	}
	for (const lot of s.lots ?? []) {
		if (rnd() < lot.empty) continue
		const brick = rnd() < 0.5
		const [fw, fd] = brick ? LARGEST.brickHouse : LARGEST.house
		const p = onLot(ctx, lot, fw, fd, 2)
		if (!p) continue
		if (brick) brickHouse(ctx, p[0], p[1], -lot.along)
		else house(ctx, p[0], p[1], -lot.along, 'house')
	}

	sidingWagons(ctx, rw, at, { side, rot, lines, sc })
}

type At = (a: number, q: number) => [number, number]

/**
 * What stands about a station: the water tower by the line, on the other side of the way across from the station
 * building (`away`), the signal box by that way, plank huts and stacks of sleepers on both sides of the lines.
 */
function stationYard(
	ctx: BuildContext,
	at: At,
	{ side, rot, lines, away }: { side: number; rot: number; lines: number; away: number },
) {
	const { rnd } = ctx
	const S = D.station
	// The first of `spots` (along, across toward the station's side) with room for a w × d building
	const room = (spots: [number, number][], w: number, d: number, gap = 2): [number, number] | undefined =>
		spots.map(([a, q]) => at(a, -side * q)).find(([x, z]) => free(ctx, x, z, w, d, rot, gap))
	const far = -(S.track * lines + 6)
	const tower = room(
		[
			[away * 28, 12],
			[away * 44, 12],
			[away * 16, 13],
			[-away * 58, 12],
			[away * 30, far - 3],
		],
		6,
		6,
	)
	if (tower) waterTower(ctx, tower[0], tower[1], rot)
	// The signal box by the way across, and the small things of a station: sheds, a pump house, stacks of sleepers
	const box = room(
		[
			[away * 11, 8],
			[-away * 11, far],
			[away * 11, far],
		],
		4,
		3.4,
		1,
	)
	if (box) signalBox(ctx, box[0], box[1], rot)
	const huts: [number, number][] = [
		[away * 40, 9],
		[-away * 52, 10],
		[away * 56, far - 1],
		[-away * 14, far - 1],
		[away * 60, 11],
	]
	for (let k = 0, built = 0; k < huts.length && built < S.huts; k++) {
		const keep = rnd() < 0.8
		const p = keep ? room([huts[k]], 4.6, 3.6, 1.5) : undefined
		if (!p) continue
		hut(ctx, p[0], p[1], rot)
		built++
	}
	const stacks: [number, number][] = [
		[away * 20, far - 0.5],
		[-away * 46, far],
		[away * 50, 7.5],
		[-away * 60, far],
	]
	for (const spot of stacks) {
		const keep = rnd() < 0.7
		const p = keep ? room([spot], 5.4, 2.6, 1) : undefined
		if (p) sleeperStack(ctx, p[0], p[1], rot)
	}
}

/** Single wagons on the sidings (the trains of the line itself are the railway's), clear of the way across. */
function sidingWagons(
	ctx: BuildContext,
	rw: Railway,
	at: At,
	{ side, rot, lines, sc }: { side: number; rot: number; lines: number; sc: number },
) {
	const { t, rnd } = ctx
	const S = D.station
	const n = S.wagons[0] + Math.floor(rnd() * (S.wagons[1] - S.wagons[0] + 1))
	const stands: [number, number][] = []
	for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
		const line = 1 + Math.floor(rnd() * lines)
		const a = (rnd() - 0.5) * 2 * (S.half - 9)
		const kind = wagonKind(rnd())
		const load = rnd()
		if (Math.abs(a) < 12 || stands.some(([l, o2]) => l === line && Math.abs(o2 - a) < 15)) continue
		const q = side * S.track * line
		const [x, z] = at(a, q)
		if (inCircle(t, x, z, 8) || t.routeDist(x, z) < 7) continue
		stands.push([line, a])
		wagon(ctx, rw, sc + a, rot, kind, load, q)
		k++
	}
}

/** A signal box: a brick foot, a glazed cabin over it under a hipped cap, steps up its end. */
function signalBox(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b } = ctx
	ctx.structure('brick', () => {
		const y = groundUnder(t, x, z, 4, 3.4, rot) - 0.3
		b.box(4, 2.8, 3.4, C.brick, x, y + 1.4, z, rot)
		b.box(4.3, 2.2, 3.7, C.plank, x, y + 3.9, z, rot)
		b.box(4.36, 1, 3.76, C.window, x, y + 4.1, z, rot)
		b.prism(4.9, 1.3, 4.1, roofColor(ctx, C.roofGrey), x, y + 5, z, rot)
		const [sx, sz] = boxFrame(x, z, rot)(2.5, 0)
		b.box(1, 2.8, 1.2, C.timber, sx, y + 1.4, sz, rot)
		ctx.place('tower', x, z, 4, 3.4, rot, y, 6.2)
	})
}

/** A plank hut with a door and a small window under a low gable: a lamp room, a pump house, a platelayers' store. */
function hut(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b, rnd } = ctx
	const wall = rnd() < 0.5 ? C.plank : C.wallDark
	ctx.structure('wood', () => {
		const y = groundUnder(t, x, z, 4.6, 3.6, rot) - 0.3
		const at = boxFrame(x, z, rot)
		b.box(4.6, 2.5, 3.6, wall, x, y + 1.25, z, rot)
		b.prism(5, 1.2, 4, roofColor(ctx, C.roofGrey), x, y + 2.5, z, rot)
		gables(ctx, at, rot, wall, y + 2.5, [5, 1.2, 4])
		const [dx, dz] = at(0.9, 1.83)
		b.box(0.9, 1.9, 0.06, C.timber, dx, y + 0.95, dz, rot)
		const [wx, wz] = at(-1.1, 1.83)
		b.box(0.8, 0.7, 0.06, C.window, wx, y + 1.6, wz, rot)
		ctx.place('barn', x, z, 4.6, 3.6, rot, y, 3.6)
	})
}

/** A stack of spare sleepers by the track: hull-low cover that a shell scatters. */
function sleeperStack(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b } = ctx
	ctx.structure('wood', () => {
		const y = groundUnder(t, x, z, 5.4, 2.6, rot) - 0.1
		for (let k = 0; k < 5; k++) {
			// Each layer lies across the one under it
			const across = k % 2 === 1
			b.box(across ? 5 : 5.4, 0.26, across ? 2.6 : 2.3, C.timber, x, y + 0.13 + k * 0.27, z, rot)
		}
		ctx.place('wall', x, z, 5.4, 2.6, rot, y, 1.4)
	})
}

/**
 * The station building of the map's form: a long plastered range with a taller middle block whose gable looks at the
 * platform, a timber station with a clock turret, or a brick range between two pavilions.
 */
function stationHouse(ctx: BuildContext, x: number, z: number, rot: number, side: number) {
	const { t, b, rnd } = ctx
	if (t.kit.stationHouse === 1) return timberStation(ctx, x, z, rot, side)
	if (t.kit.stationHouse === 2) return pavilionStation(ctx, x, z, rot, side)
	const { w, d } = D.station.house
	const wall = rnd() < 0.5 ? C.plaster : C.brick
	ctx.structure('brick', () => {
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const at = boxFrame(x, z, rot)
		const roof = roofColor(ctx, C.roof)
		const h = 4.4
		b.box(w + 0.3, 0.7, d + 0.3, C.stone, x, y + 0.25, z, rot)
		b.box(w, h, d, wall, x, y + h / 2, z, rot)
		// The range's ridge runs along its length: a prism turned a quarter
		b.prism(d + 0.8, 2.3, w + 0.6, roof, x, y + h, z, rot + Math.PI / 2)
		const mid = 7.6
		b.box(mid, h + 2.6, d + 0.9, wall, x, y + (h + 2.6) / 2, z, rot)
		b.prism(mid + 0.8, 2.4, d + 1.5, roof, x, y + h + 2.6, z, rot)
		gables(ctx, at, rot, wall, y + h + 2.6, [mid + 0.8, 2.4, d + 1.5])
		// Doors in the middle block on both fronts, a clock over the one to the platform, windows along the range
		for (const f of [1, -1]) {
			const [dx, dz] = at(0, f * (d / 2 + 0.5))
			b.box(1.6, 2.5, 0.08, C.timber, dx, y + 1.5, dz, rot)
			for (const k of [-3, -2, 2, 3]) {
				const [wx, wz] = at(k * 3.2, f * (d / 2 + 0.03))
				b.box(1.1, 1.7, 0.06, C.window, wx, y + 2.3, wz, rot)
				b.box(1.4, 0.12, 0.16, C.trim, wx, y + 1.35, wz, rot)
			}
		}
		const [cx, cz] = at(0, side * (d / 2 + 0.5))
		b.box(0.9, 0.9, 0.1, C.trim, cx, y + h + 1.5, cz, rot)
		ctx.place('station', x, z, w, d, rot, y, h + 2.3)
		ctx.place('station', x, z, mid, d + 0.9, rot, y, h + 5)
	})
}

/** A timber station: boarded walls with light trims under a hipped roof, a canopy to the platform, a clock turret. */
function timberStation(ctx: BuildContext, x: number, z: number, rot: number, side: number) {
	const { b } = ctx
	const { w, d } = D.station.house
	ctx.structure('wood', () => {
		const f = framed(ctx, x, z, rot, w, d)
		const roof = roofColor(ctx, C.roof)
		const trim = C[ctx.t.kit.trim]
		const h = 4.2
		// The canopy stands on the building's own ground: the walls are narrower by it
		const wd = d - 1.8
		const mid = (-side * 1.8) / 2
		const face = mid + (side * wd) / 2
		f.box(w + 0.2, 0.6, wd + 0.2, C.stone, 0, 0, mid)
		f.box(w, h, wd, C.plank, 0, 0, mid)
		const [mx, mz] = f.at(0, mid)
		b.shape(hipRoof(wd + 1, 2.6, w + 1), roof, turned(mx, f.y + h, mz, rot + Math.PI / 2))
		f.box(w - 1, 0.16, 2.2, roof, 0, 3.4, face + side * 1)
		for (let k = 0; k < 7; k++) {
			const lx = (k / 6 - 0.5) * (w - 1.6)
			f.box(0.2, 3.4, 0.2, C.timber, lx, 0, face + side * 1.8)
			f.box(0.14, h, wd + 0.1, trim, lx + 0.9, 0, mid)
		}
		for (const s of [1, -1]) {
			for (const k of [-3, -2, -1, 1, 2, 3]) {
				f.box(1.4, 1.9, 0.08, trim, k * 3.3, 1.1, mid + s * (wd / 2 + 0.05))
				f.box(1.1, 1.6, 0.12, C.window, k * 3.3, 1.25, mid + s * (wd / 2 + 0.06))
			}
			f.box(1.6, 2.5, 0.12, C.timber, 0, 0.4, mid + s * (wd / 2 + 0.06))
		}
		// The turret over the door, a clock on each front
		f.box(3, 5, 3, C.plank, 0, h, mid)
		f.box(3.3, 0.2, 3.3, trim, 0, h + 5, mid)
		f.box(1.3, 1.3, 3.1, C.whitewash, 0, h + 3.3, mid)
		f.box(3.1, 1.3, 1.3, C.whitewash, 0, h + 3.3, mid)
		b.shape(new THREE.ConeGeometry(2.4, 2.6, 4), roof, placeY(mx, f.y + h + 6.5, mz, rot + Math.PI / 4))
		ctx.place('station', mx, mz, w, wd, rot, f.y, h + 2.2)
		ctx.place('station', mx, mz, 3, 3, rot, f.y, h + 6)
	})
}

/** A brick station: a low arcaded range between two pavilions of two floors under hipped roofs. */
function pavilionStation(ctx: BuildContext, x: number, z: number, rot: number, side: number) {
	const { b } = ctx
	const { w, d } = D.station.house
	ctx.structure('brick', () => {
		const f = framed(ctx, x, z, rot, w, d)
		const roof = roofColor(ctx, C.roofGrey)
		const h = 4.4
		const pw = 6.6
		const tall = 7.2
		const run = w - 2 * pw
		f.box(w + 0.3, 0.7, d + 0.3, C.stone, 0, 0, 0)
		f.box(run + 0.4, h, d - 1.2, C.brick, 0, 0, 0)
		b.prism(d - 0.4, 2, run, roof, x, f.y + h, z, rot + Math.PI / 2)
		// The arcade: tall dark arches between light piers, the clock over the middle one
		for (const s of [1, -1]) {
			for (const k of [-1, 0, 1]) f.box(2, 3.1, 0.1, C.window, k * run * 0.31, 0.6, s * (d / 2 - 0.56))
			for (const k of [-1.5, -0.5, 0.5, 1.5])
				f.box(0.45, h - 0.4, 0.3, C.trim, k * run * 0.31, 0.3, s * (d / 2 - 0.5))
		}
		f.box(2.6, 2.2, 0.5, C.brick, 0, h - 0.2, side * (d / 2 - 0.6))
		f.box(1.3, 1.3, 0.6, C.whitewash, 0, h + 0.3, side * (d / 2 - 0.6))
		for (const e of [1, -1]) {
			const lx = e * (w / 2 - pw / 2)
			const [px, pz] = f.at(lx, 0)
			f.box(pw, tall, d, C.brick, lx, 0, 0)
			f.box(pw + 0.2, 0.2, d + 0.2, C.trim, lx, 3.7, 0)
			f.box(pw + 0.4, 0.3, d + 0.4, C.trim, lx, tall - 0.2, 0)
			b.shape(hipRoof(pw + 0.8, 2.4, d + 0.8), roof, turned(px, f.y + tall, pz, rot))
			for (const s of [1, -1]) {
				for (const up of [1.3, 4.6]) {
					for (const k of [-1.5, 1.5]) f.box(1.1, 1.7, 0.08, C.window, lx + k, up, s * (d / 2 + 0.04))
				}
			}
			for (const up of [1.3, 4.6])
				for (const k of [-2.6, 0, 2.6]) f.box(0.08, 1.7, 1.1, C.window, e * (w / 2 + 0.04), up, k)
			ctx.place('station', px, pz, pw, d, rot, f.y, tall + 2)
		}
		ctx.place('station', x, z, run, d - 1.2, rot, f.y, h + 1.8)
	})
}
