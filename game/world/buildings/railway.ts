import * as THREE from 'three'
import { RAIL, ROAD_LOOK, STRUCTURES } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import { meshHeight } from '../terrain/roadMesh'
import type { RailCrossing, Railway } from '../terrain/railway'
import { C, type BuildContext } from './builder'
import { trains } from './wagons'

const { sleeperStep: SLEEPER_STEP, railSegment: PIECE, railSample: SAMPLE, gauge: GAUGE } = STRUCTURES
const B = RAIL.bridge
const steel = new THREE.Color(STRUCTURES.steel)
const bed = new THREE.Color(STRUCTURES.bed)
const white = new THREE.Color(STRUCTURES.signalWhite)
const red = new THREE.Color(STRUCTURES.signalArm)
/** The bank's crown: its edge, and the shoulder the bed of ballast under the sleepers ends at. */
const SHOULDER = 2.2
/** Rail top over the crown: the sleeper, then the rail. */
const SLEEPER_H = 0.14
const RAIL_H = 0.16

/**
 * The railway: its bank of ballast (a mesh of its own, sharper than the ground's cells), sleepers and rails along
 * the profile, plank crossings with their signs, the girder bridges over the ways under the line, semaphore signals
 * before them, and one or two goods trains standing on it.
 */
export function railway(ctx: BuildContext, rw: Railway) {
	const rot = Math.atan2(-rw.dz, rw.dx) // builder's local x along the track, local z to its right
	const a = rw.first
	const z = rw.last
	// The bank's mesh, the rails and the sleepers are only a picture: none where nothing is drawn (the ranked server)
	if (ctx.b.visual) track(ctx, rw, rot, a, z)
	for (const c of rw.crossings) if (c.road && !rw.bridgeAt(c.s, 10)) levelCrossing(ctx, rw, rot, c)
	for (const b of rw.bridges) bridge(ctx, rw, rot, b.s)
	for (const c of rw.crossings) {
		if (!c.road && !rw.bridgeAt(c.s)) continue
		const pad = rw.bridgeAt(c.s)?.half ?? 0
		for (const dir of [1, -1]) signal(ctx, rw, rot, c.s - dir * (pad + RAIL.signal.ahead), dir)
	}
	trains(ctx, rw, rot)
}

/** The bank's mesh, the rails and the sleepers from `a` to `z` along the line. */
function track(ctx: BuildContext, rw: Railway, rot: number, a: number, z: number) {
	const foot = feet(ctx, rw, a, z)
	for (let s = a; s < z; s += PIECE) {
		const e = Math.min(z, s + PIECE)
		bank(ctx, rw, rot, s, e, foot)
		rails(ctx, rw, rot, s, e)
	}
	for (let s = a; s < z; s += SLEEPER_STEP) {
		const p = rw.at(s)
		ctx.b.box(0.26, SLEEPER_H, 2.6, C.timber, p.x, rw.railTop(s) + SLEEPER_H / 2, p.z, rot)
	}
}

/** World (x, z) of a point `along` the line and `across` it (+ to the right of the +s way). */
const spot = (rw: Railway, along: number, across: number): [number, number] => {
	const p = rw.at(along)
	return [p.x - rw.dz * across, p.z + rw.dx * across]
}

/**
 * Triangles of a strip in the track's local frame (x along, z across): `n` rows × `m` columns of vertices, `v(i, j)`
 * each one's [x, y, z] with z rising along a row; `keep(i, j)` says which quads are drawn. Faces up and outward.
 */
function strip(
	n: number,
	m: number,
	v: (i: number, j: number) => number[],
	keep: (i: number, j: number) => boolean = () => true,
): THREE.BufferGeometry | null {
	const pos: number[] = []
	for (let i = 0; i + 1 < n; i++) {
		for (let j = 0; j + 1 < m; j++) {
			if (!keep(i, j)) continue
			const A = v(i, j)
			const Bv = v(i + 1, j)
			const Cv = v(i + 1, j + 1)
			const D = v(i, j + 1)
			pos.push(...A, ...Cv, ...Bv, ...A, ...D, ...Cv)
		}
	}
	if (!pos.length) return null
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.computeVertexNormals()
	return geo
}

/** Rows of one piece of track from `a` to `b`, every `SAMPLE` m. */
function rows(a: number, b: number): number[] {
	const out: number[] = []
	for (let s = a; s < b; s += SAMPLE) out.push(s)
	out.push(b)
	return out
}

/** How far out the bank stands over the ground at `s` on one side (the crown's edge where it does not). */
function footAt(ctx: BuildContext, rw: Railway, s: number, side: number): number {
	for (let d = RAIL.top; d < 50; d += 0.25) {
		const [x, z] = spot(rw, s, side * d)
		if (rw.surface(x, z) < ctx.t.ground(x, z) - 0.005) return d
	}
	return 50
}

/** Where the bank's mesh ends on each side, by `s`: the foot, the farthest within ±`FOOT_REACH` rows. */
type Feet = (s: number, side: number) => number
const FOOT_REACH = 5

/**
 * The feet of the bank from `a` to `b` every `SAMPLE` m. The ground's cells make the foot zigzag, so each row takes
 * the farthest of its neighbours': the mesh runs on over the ground a little and its edge stays even.
 */
function feet(ctx: BuildContext, rw: Railway, a: number, b: number): Feet {
	const n = Math.ceil((b - a) / SAMPLE) + 1
	// Where a way crosses on ramps, the bank's sides are the ground's own (with the slope back to full on either side)
	const ramp = (s: number) => rw.slopeAt(s) < RAIL.slope - 0.01
	const raw = [-1, 1].map((side) =>
		Array.from({ length: n }, (_, i) => {
			const s = a + i * SAMPLE
			return ramp(s) ? RAIL.top : footAt(ctx, rw, s, side)
		}),
	)
	const even = raw.map((r) =>
		r.map((f, i) =>
			f <= RAIL.top ? f : Math.max(...r.slice(Math.max(0, i - FOOT_REACH), i + FOOT_REACH + 1)) + 0.3,
		),
	)
	return (s, side) => even[side < 0 ? 0 : 1][Math.min(n - 1, Math.max(0, Math.round((s - a) / SAMPLE)))]
}

/**
 * One row of the bank's mesh at `s`, left to right as [across, y]: on each side a skirt tucked under the ground
 * just past the foot, three points down the slope, the crown's edge and the shoulder; the centre between.
 */
function section(ctx: BuildContext, rw: Railway, s: number, feet: Feet): number[][] {
	const side = (dir: number) => {
		const foot = feet(s, dir)
		const ds = [SHOULDER, RAIL.top, ...[1, 2, 3].map((k) => RAIL.top + ((foot - RAIL.top) * k) / 3), foot + 0.8]
		return ds.map((d, k) => {
			const [x, z] = spot(rw, s, dir * d)
			return [dir * d, onGround(ctx, rw, x, z) + (k === ds.length - 1 ? -0.3 : 0.06)]
		})
	}
	const [x, z] = spot(rw, s, 0)
	return [...side(-1).reverse(), [0, onGround(ctx, rw, x, z) + 0.06], ...side(1)]
}

/** The bank's own surface, or the ground's mesh (its triangles, not the bilinear ground) where that is higher. */
function onGround(ctx: BuildContext, rw: Railway, x: number, z: number): number {
	return Math.max(rw.surface(x, z), meshHeight(ctx.t.heights, x, z))
}

/**
 * The bank's surface from `a` to `b` at its exact height down to its foot (the bed on the crown, the season's
 * ballast down the sides), clear of the roads that cross it and of the ways under a bridge.
 */
function bank(ctx: BuildContext, rw: Railway, rot: number, a: number, b: number, foot: Feet) {
	const mid = (a + b) / 2
	const ss = rows(a, b)
	const grid = ss.map((s) => section(ctx, rw, s, foot))
	const m = grid[0].length
	const centre = (m - 1) / 2
	const ballast = new THREE.Color(STRUCTURES.ballast[ctx.t.season])
	const skirt = ballast.clone().multiplyScalar(0.85)
	const open = (s: number) =>
		rw.crossings.some((c) => c.road && Math.abs(s - c.s) * c.sin < ROAD_LOOK.half + 0.6) ||
		rw.bridges.some((br) => Math.abs(s - br.s) < br.gap)
	const shown = ss.slice(0, -1).map((s, i) => !open((s + ss[i + 1]) / 2))
	const v = (i: number, j: number) => [ss[i] - mid, grid[i][j][1], grid[i][j][0]]
	const p = rw.at(mid)
	const place = placeY(p.x, 0, p.z, rot)
	const bands: [THREE.Color, (j: number) => boolean][] = [
		[bed, (j) => Math.abs(j + 0.5 - centre) < 1],
		[ballast, (j) => Math.abs(j + 0.5 - centre) >= 1 && j > 0 && j < m - 2],
		[skirt, (j) => j === 0 || j === m - 2],
	]
	for (const [color, band] of bands) {
		const geo = strip(ss.length, m, v, (i, j) => shown[i] && band(j))
		if (geo) ctx.b.shape(geo, color, place)
	}
}

/**
 * A station's siding: a second track from `a` to `z` along the line, `across` m to its right, on the level ground
 * the line runs at through a town: a low bank of ballast, sleepers and rails. Only a picture.
 */
export function siding(ctx: BuildContext, rw: Railway, a: number, z: number, across: number) {
	if (!ctx.b.visual) return
	const rot = Math.atan2(-rw.dz, rw.dx)
	const ballast = new THREE.Color(STRUCTURES.ballast[ctx.t.season])
	const skirt = ballast.clone().multiplyScalar(0.85)
	for (let s = a; s < z; s += PIECE) {
		const e = Math.min(z, s + PIECE)
		const mid = (s + e) / 2
		const ss = rows(s, e)
		const p = rw.at(mid)
		// Its own low bank of ballast, as wide as the line's crown (two lines' banks meet), its edges down in the ground
		const offs = [-RAIL.top - 1.6, -RAIL.top, -SHOULDER, SHOULDER, RAIL.top, RAIL.top + 1.6]
		const lift = [-0.35, 0.03, 0.08, 0.08, 0.03, -0.35]
		const v = (i: number, j: number) => [ss[i] - mid, rw.railTop(ss[i]) + lift[j], across + offs[j]]
		const bands: [THREE.Color, (j: number) => boolean][] = [
			[bed, (j) => j === 2],
			[ballast, (j) => j === 1 || j === 3],
			[skirt, (j) => j === 0 || j === 4],
		]
		for (const [color, band] of bands) {
			const geo = strip(ss.length, 6, v, (_, j) => band(j))
			if (geo) ctx.b.shape(geo, color, placeY(p.x, 0, p.z, rot))
		}
		rails(ctx, rw, rot, s, e, across)
	}
	for (let s = a; s < z; s += SLEEPER_STEP) {
		const [x, y] = spot(rw, s, across)
		ctx.b.box(0.26, SLEEPER_H, 2.6, C.timber, x, rw.railTop(s) + SLEEPER_H / 2, y, rot)
	}
}

/** The two rails from `a` to `b`, laid along the profile on the sleepers, `across` m to the right of the line. */
function rails(ctx: BuildContext, rw: Railway, rot: number, a: number, b: number, across = 0) {
	const mid = (a + b) / 2
	const ss = rows(a, b)
	const p = rw.at(mid)
	const w = 0.07
	for (const side of [-1, 1]) {
		const c = across + (side * GAUGE) / 2
		// Left side up, the head, right side down: each face looks outward
		const cols = [c - w, c - w, c + w, c + w]
		const up = [0, RAIL_H, RAIL_H, 0]
		const geo = strip(ss.length, 4, (i, j) => [ss[i] - mid, rw.railTop(ss[i]) + SLEEPER_H + up[j], cols[j]])
		if (geo) ctx.b.shape(geo, steel, placeY(p.x, 0, p.z, rot))
	}
}

/** A level crossing: planks between and beside the rails, and a cross on a post by the road on each side. */
function levelCrossing(ctx: BuildContext, rw: Railway, rot: number, c: RailCrossing) {
	const { b } = ctx
	const top = rw.railTop(c.s)
	const p = rw.at(c.s)
	const len = (ROAD_LOOK.half * 2 + 1) / c.sin
	for (const off of [-1.15, 0, 1.15]) {
		const [x, z] = spot(rw, c.s, off)
		b.box(len, 0.1, off ? 0.6 : 1.2, C.plank, x, top + SLEEPER_H + 0.08, z, rot)
	}
	// Along the road on either side of the line, on its right verge
	const { rx: rdx, rz: rdz } = c
	const yaw = Math.atan2(rdx, rdz)
	for (const k of [-1, 1]) {
		const out = 11 * k
		const verge = 6 * k
		const x = p.x + rdx * out + rdz * verge
		const z = p.z + rdz * out - rdx * verge
		const g = ctx.t.ground(x, z)
		b.box(0.14, 2.6, 0.14, white, x, g + 1.3, z, yaw)
		for (const tilt of [-0.6, 0.6]) {
			const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, yaw, tilt, 'YXZ'))
			m.setPosition(x - rdx * 0.1 * k, g + 2.35, z - rdz * 0.1 * k)
			b.shape(new THREE.BoxGeometry(1.5, 0.2, 0.04), white, m)
		}
	}
}

/**
 * A girder bridge over the way under the line: two plate girders with their ribs, a deck, handrails, stone piers
 * at the edges of the opening and the abutments at the ends of the deck. The piers are solid; the deck is a
 * collider over the heads of what passes under it.
 */
function bridge(ctx: BuildContext, rw: Railway, rot: number, s: number) {
	const br = rw.bridgeAt(s)
	if (!br) return
	const { b, t } = ctx
	const top = br.top
	const len = br.half * 2
	const p = rw.at(s)
	const under = top - B.girder
	for (const side of [-1, 1]) {
		const [x, z] = spot(rw, s, side * 1.45)
		b.box(len, B.girder, 0.22, steel, x, top - B.girder / 2 - 0.05, z, rot)
		b.box(len, 0.08, 0.5, steel, x, under + 0.04, z, rot) // the bottom flange
		for (let k = -br.half + 1; k < br.half - 0.5; k += 2) {
			const [rx, rz] = spot(rw, s + k, side * 1.6)
			b.box(0.1, B.girder - 0.2, 0.1, steel, rx, top - B.girder / 2 - 0.05, rz, rot)
		}
		// Handrail: posts and a bar along each edge of the deck
		const [hx, hz] = spot(rw, s, side * (B.deck - 0.1))
		b.box(len, 0.06, 0.06, steel, hx, top + 1.05, hz, rot)
		for (let k = -br.half; k <= br.half + 0.01; k += 2.5) {
			const [px, pz] = spot(rw, s + k, side * (B.deck - 0.1))
			b.box(0.07, 1.1, 0.07, steel, px, top + 0.5, pz, rot)
		}
	}
	b.box(len, 0.3, B.deck * 2, C.concrete, p.x, top - 0.2, p.z, rot) // the deck under the ballast
	b.box(len, 0.04, 3.2, bed, p.x, top + 0.02, p.z, rot)
	// Piers at the edges of the opening, abutments where the deck rests on the bank
	for (const end of [-1, 1]) {
		const [x, z] = spot(rw, s + end * (br.gap + 0.7), 0)
		const g = Math.min(t.ground(x, z), br.ground) - 0.4
		const h = under - g
		b.box(1.4, h, B.deck * 2 + 0.6, C.stone, x, g + h / 2, z, rot)
		b.box(1.8, 0.3, B.deck * 2 + 1, C.concrete, x, under - 0.15, z, rot)
		ctx.place('wall', x, z, 1.4, B.deck * 2 + 0.6, rot, g + 0.5, h)
		const [ax, az] = spot(rw, s + end * (br.half - 0.6), 0)
		b.box(1.2, 2.2, B.deck * 2 + 1.4, C.stone, ax, top - 1.4, az, rot)
	}
	ctx.place('girder', p.x, p.z, len, B.deck * 2, rot, under + 0.5, B.girder - 0.2)
}

/**
 * A semaphore signal on the right of the way trains take toward the crossing (`dir` +1: the +s way): a lattice
 * mast on a concrete foot, its arm raised (the line is clear) and a lamp case under it.
 */
function signal(ctx: BuildContext, rw: Railway, rot: number, s: number, dir: number) {
	if (s < rw.first || s > rw.last || rw.bridgeAt(s, 6)) return
	const { b } = ctx
	const { height: H, offset } = RAIL.signal
	const [x, z] = spot(rw, s, offset * dir)
	const g = rw.railTop(s)
	b.box(0.7, 0.5, 0.7, C.concrete, x, g + 0.1, z, rot)
	b.box(0.2, H, 0.2, steel, x, g + H / 2, z, rot)
	b.box(0.32, 0.12, 0.32, steel, x, g + H + 0.06, z, rot) // the finial
	b.box(0.3, 0.45, 0.3, C.window, x, g + H - 1.5, z, rot) // the lamp case
	// The arm points away from the track, raised 45°, its face toward the trains
	const out = dir // across: +1 to the right of the +s way
	const [ax, az] = spot(rw, s, offset * dir + out * 0.65)
	const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.7 * out, rot, 0, 'YXZ'))
	m.setPosition(ax, g + H - 0.55 + 0.45, az)
	b.shape(new THREE.BoxGeometry(0.06, 0.24, 1.4), red, m)
	const stripe = m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.04 * dir, 0, 0.35 * out))
	b.shape(new THREE.BoxGeometry(0.02, 0.25, 0.14), white, stripe)
	ctx.place('wall', x, z, 0.6, 0.6, rot, g, H)
}
