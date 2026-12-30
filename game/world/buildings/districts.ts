import * as THREE from 'three'
import { DISTRICTS, STRUCTURES, TERRAIN_GEN } from '../../config'
import { placeY } from '../../core/geometryBuilder'
import type { OBB } from '../obb'
import type { Settlement } from '../terrain'
import { fortPillboxes } from '../terrain/districts'
import { C, footprintClear, frameAt, groundUnder, type BuildContext } from './builder'
import { flatRoof, framed } from './civic'
import { boxFrame, gables, roofColor } from './houses'
import { warehouse } from './kit'
import { inCircle } from './lots'
import { revetment, revetmentFits } from './revetments'
import { arch, ends, gable, rafters } from './roofs'
import { LARGEST, house } from './village'

// The buildings of the districts of `DISTRICTS`: an airfield, a quarry and a fortified position (a station: `station.ts`).
// Where each stands and what it does to the ground is in `terrain/districts.ts`.

const D = DISTRICTS
const steel = new THREE.Color(STRUCTURES.steel)
const earth = new THREE.Color(STRUCTURES.revetment.earth)
const sandbag = new THREE.Color(STRUCTURES.revetment.sandbag)
const drum = new THREE.Color(STRUCTURES.tankPaint[0])
const aircraftPaint = new THREE.Color(D.paint.aircraft)
const burnt = new THREE.Color(D.paint.burnt)
const windsock = new THREE.Color(D.paint.windsock)

/**
 * Room for a w × d building at (x, z): dry ground off the roads and the railway, off the square of a point, and
 * `gap` m clear of what stands there already.
 */
export function free(ctx: BuildContext, x: number, z: number, w: number, d: number, rot: number, gap = 2): boolean {
	const round = Math.hypot(w, d) / 2
	if (!footprintClear(ctx.t, x, z, w, d, rot) || inCircle(ctx.t, x, z, round)) return false
	const own = { x, z, hw: w / 2, hd: d / 2, cos: Math.cos(rot), sin: Math.sin(rot) }
	return ctx.list.every(({ box }) => apart(own, box, gap) || apart(box, own, gap))
}

type Rect = Pick<OBB, 'x' | 'z' | 'hw' | 'hd' | 'cos' | 'sin'>

/** Box `o` lies more than `gap` m off one of the sides of box `b`. */
function apart(b: Rect, o: Rect, gap: number): boolean {
	const dx = o.x - b.x
	const dz = o.z - b.z
	// How far `o` reaches along each axis of `b`
	const c = Math.abs(b.cos * o.cos + b.sin * o.sin)
	const s = Math.abs(b.sin * o.cos - b.cos * o.sin)
	return (
		Math.abs(dx * b.cos - dz * b.sin) > b.hw + o.hw * c + o.hd * s + gap ||
		Math.abs(dx * b.sin + dz * b.cos) > b.hd + o.hw * s + o.hd * c + gap
	)
}

// ---------------------------------------------------------------- airfield

/**
 * A field airfield: timber hangars in a row with their doors to the runway, barracks behind them, a control tower, a
 * fuel store, and burnt-out aircraft on the apron between the hangars and the runway.
 */
export function airfield(ctx: BuildContext, s: Settlement) {
	const { t, b, rnd } = ctx
	const A = D.airfield
	const side = s.side ?? 1
	const at = frameAt(s.x, s.z, s.rot)
	// Boxes with their length along the runway
	const rot = -s.rot
	for (const a of A.hangars) {
		const keep = rnd() < 0.8
		const [x, z] = at(a, -side * (8 + A.hangar.d / 2))
		if (keep && free(ctx, x, z, A.hangar.w, A.hangar.d, rot)) hangar(ctx, x, z, rot, side)
	}
	for (const a of A.huts) {
		const keep = rnd() < 0.75
		const [x, z] = at(a, -side * 52)
		if (keep && free(ctx, x, z, 18, 9.5, rot)) warehouse(ctx, x, z, Math.PI / 2 - s.rot, 9.5, 18)
	}
	for (const a of A.houses) {
		const keep = rnd() < 0.65
		const [x, z] = at(a, -side * 76)
		if (keep && free(ctx, x, z, ...LARGEST.house, rot)) house(ctx, x, z, rot, 'house')
	}
	// The control tower on the apron, past the road before the hangars; behind that road where there is no room
	const tower = A.tower.map(([a, q]) => at(a, side * q)).find(([x, z]) => free(ctx, x, z, 6, 6, rot))
	if (tower) controlTower(ctx, tower[0], tower[1], rot)
	const end = rnd() < 0.5 ? 1 : -1
	const [fx, fz] = at(end * 84, -side * 30)
	if (free(ctx, fx, fz, 6.5, A.fuel * 4, rot)) fuelStore(ctx, fx, fz, rot)
	// The apron: between the road before the hangars and the runway's edge
	const n = A.wrecks[0] + Math.floor(rnd() * (A.wrecks[1] - A.wrecks[0] + 1))
	const parked: number[] = []
	for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
		const a = (rnd() - 0.5) * 150
		const q = side * (15 + rnd() * (A.aside - A.half - 23))
		const turn = rnd() * Math.PI * 2
		const whole = rnd() < 0.3
		if (Math.abs(a) < 14 || parked.some((o) => Math.abs(o - a) < 26)) continue
		const [x, z] = at(a, q)
		if (!free(ctx, x, z, 10.4, 10.4, turn, 0)) continue
		parked.push(a)
		aircraft(ctx, x, z, turn, !whole)
		k++
	}
	// A windsock by the runway: a mast with a striped cone (nothing to drive into)
	const [wx, wz] = at(-end * 70, side * (A.aside - A.half - 4))
	const wy = t.height(wx, wz)
	b.box(0.14, 6.5, 0.14, steel, wx, wy + 3.25, wz, rot)
	// Its wide mouth at the mast, the tip streaming away from it
	const cone = new THREE.ConeGeometry(0.45, 2.2, 8).rotateZ(-Math.PI / 2)
	b.shape(cone, windsock, placeY(wx + Math.cos(s.rot) * 1.2, wy + 6.2, wz + Math.sin(s.rot) * 1.2, rot))
}

/**
 * A hangar of the map's form, its doors in the end toward the runway (`side`): timber under a wide gable, a barrel roof of
 * sheet iron on low walls, or brick with a flat roof and a tower at each corner of the front.
 */
function hangar(ctx: BuildContext, x: number, z: number, rot: number, side: number) {
	const { t, b, rnd } = ctx
	const { w, d, h } = D.airfield.hangar
	const wall = rnd() < 0.5 ? C.plank : C.wallDark
	const form = t.kit.hangar
	if (form === 2) {
		ctx.structure('brick', () => brickHangar(ctx, x, z, rot, side))
		return
	}
	ctx.structure('wood', () => {
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const eaves = form === 1 ? 2.6 : h - 3
		const at = boxFrame(x, z, rot)
		b.box(w, eaves, d, wall, x, y + eaves / 2, z, rot)
		const roof = roofColor(ctx, C.roofGrey)
		if (form === 1) {
			const p = arch(w + 0.4, h - eaves)
			b.profile(p, d + 0.4, roof, x, y + eaves, z, rot)
			ends(ctx, at, rot, wall, y + eaves, p, d + 0.4)
			for (let k = -2; k <= 2; k++) {
				const [sx, sz] = at(0, k * d * 0.22)
				b.profile(arch(w + 0.6, h - eaves + 0.1), 0.2, C.slate, sx, y + eaves, sz, rot)
			}
			rafters(ctx, at, rot, y + eaves, arch(w, h - eaves - 0.2), d)
		} else {
			b.prism(w + 0.9, 3, d + 0.7, roof, x, y + eaves, z, rot)
			gables(ctx, at, rot, wall, y + eaves, [w + 0.9, 3, d + 0.7])
			rafters(ctx, at, rot, y + eaves, gable(w, 2.8), d)
		}
		// The doors, slid half open, and a post at each end of their rail
		const tall = form === 1 ? 5 : eaves - 0.5
		const out = form === 1 ? 0.3 : 0.04
		const [dx, dz] = at(0, side * (d / 2 + out))
		b.box(w * 0.72, tall, 0.08, C.window, dx, y + tall / 2, dz, rot)
		for (const k of [-1, 1]) {
			const [px, pz] = at(k * w * 0.27, side * (d / 2 + out + 0.08))
			b.box(w * 0.2, tall - 0.2, 0.1, C.timber, px, y + (tall - 0.2) / 2, pz, rot)
		}
		ctx.place('warehouse', x, z, w, d, rot, y, h)
	})
}

/** The brick hangar: piers along its sides, a lintel over the doors, a stair tower at each corner of the front. */
function brickHangar(ctx: BuildContext, x: number, z: number, rot: number, side: number) {
	const { w, d, h } = D.airfield.hangar
	const f = framed(ctx, x, z, rot, w, d)
	const top = h - 1
	f.box(w, top, d, C.brick, 0, 0, 0)
	flatRoof(ctx, f, C.brick, top)
	for (const s of [1, -1]) {
		for (let k = 0; k < 6; k++) {
			const lz = (k / 5 - 0.5) * (d - 1)
			f.box(0.3, top, 0.8, C.brickDark, s * (w / 2 + 0.1), 0, lz)
			if (k < 5) f.box(0.08, 1.4, 2.2, C.window, s * (w / 2 + 0.03), 3.8, lz + (d - 1) / 10)
		}
		f.box(3.2, h, 3.2, C.brick, s * (w / 2 - 1.5), 0, side * (d / 2 - 1.4))
		f.box(3.5, 0.25, 3.5, C.trim, s * (w / 2 - 1.5), h, side * (d / 2 - 1.4))
		for (const up of [2, 4.6]) f.box(0.8, 1.2, 0.1, C.window, s * (w / 2 - 1.5), up, side * (d / 2 + 0.24))
	}
	f.box(w - 6.4, 4.9, 0.1, C.window, 0, 0, side * (d / 2 + 0.05))
	for (const s of [1, -1]) f.box(4.4, 4.7, 0.14, C.slate, s * (w / 2 - 5.6), 0, side * (d / 2 + 0.12))
	f.box(w - 6.2, 0.4, 0.3, C.concrete, 0, 4.9, side * (d / 2 + 0.1))
	ctx.place('warehouse', x, z, w, d, rot, f.y, h)
}

/**
 * The control tower of the map's form: a plank shaft with a glazed cabin and a walkway round it, a platform on braced legs
 * under an awning, or a plastered staff house of two floors with the cabin on its roof.
 */
function controlTower(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b } = ctx
	const form = t.kit.controlTower
	ctx.structure(form === 2 ? 'brick' : 'wood', () => {
		const y = groundUnder(t, x, z, 6, 6, rot) - 0.3
		const f = framed(ctx, x, z, rot, 6, 6)
		if (form === 1) {
			for (const i of [-1, 1]) for (const j of [-1, 1]) f.box(0.35, 9.6, 0.35, C.timber, i * 2, 0, j * 2)
			for (const up of [2.4, 5]) {
				for (const k of [-1, 1]) {
					f.box(0.18, 0.24, 4, C.timber, k * 2, up, 0)
					f.box(4, 0.24, 0.18, C.timber, 0, up, k * 2)
				}
			}
			f.box(5.6, 0.25, 5.6, C.plank, 0, 6.8, 0)
			for (const k of [-1, 1]) {
				f.box(0.1, 1, 5.6, C.plank, k * 2.75, 7.05, 0)
				f.box(5.6, 1, 0.1, C.plank, 0, 7.05, k * 2.75)
			}
			f.box(5.4, 0.2, 5.4, roofColor(ctx, C.roofGrey), 0, 9.6, 0)
			f.box(0.9, 6.9, 0.14, C.plank, 0, 0, 2.3)
			f.box(1, 1.2, 1, C.slate, 0.8, 7.05, -0.6)
			ctx.place('tower', x, z, 4.4, 4.4, rot, y, 9.8)
			return
		}
		if (form === 2) {
			f.box(6.2, 0.5, 6.2, C.stone, 0, 0, 0)
			f.box(5.9, 6, 5.9, C.plaster, 0, 0, 0)
			f.box(6.2, 0.25, 6.2, C.trim, 0, 5.9, 0)
			for (const up of [1.3, 4]) {
				for (const k of [-1.6, 1.6]) {
					f.box(6, 1.3, 0.9, C.window, 0, up, k)
					f.box(0.9, 1.3, 6, C.window, k, up, 0)
				}
			}
			f.box(1.1, 2.2, 6.04, C.timber, 0, 0.2, 0)
			f.box(3.8, 2.2, 3.8, C.wall, 0, 6.1, 0)
			f.box(3.9, 1.1, 3.9, C.window, 0, 6.8, 0)
			f.box(4.5, 0.25, 4.5, roofColor(ctx, C.roofGrey), 0, 8.3, 0)
			b.box(0.12, 3, 0.12, steel, x, y + 10, z, rot)
			ctx.place('tower', x, z, 5.9, 5.9, rot, y, 6.1)
			ctx.place('tower', x, z, 3.8, 3.8, rot, y, 8.5)
			return
		}
		b.box(4.4, 6, 4.4, C.plank, x, y + 3, z, rot)
		b.box(6.4, 0.25, 6.4, C.timber, x, y + 6.1, z, rot)
		b.box(5, 2.3, 5, C.wall, x, y + 7.35, z, rot)
		b.box(5.1, 1.1, 5.1, C.window, x, y + 7.6, z, rot)
		b.box(5.8, 0.3, 5.8, roofColor(ctx, C.roofGrey), x, y + 8.65, z, rot)
		b.box(0.12, 3, 0.12, steel, x, y + 10.3, z, rot)
		ctx.place('tower', x, z, 5, 5, rot, y, 8.8)
	})
}

/** The fuel store: steel drums lying side by side on timber cradles. */
function fuelStore(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b } = ctx
	const n = D.airfield.fuel
	const at = boxFrame(x, z, rot)
	ctx.structure('wood', () => {
		for (let k = 0; k < n; k++) {
			const [px, pz] = at(0, (k - (n - 1) / 2) * 4)
			const y = t.height(px, pz) - 0.2
			const geo = new THREE.CylinderGeometry(1.45, 1.45, 6.2, 10).rotateZ(Math.PI / 2)
			b.shape(geo, drum, placeY(px, y + 1.95, pz, rot))
			for (const e of [-1, 1]) {
				const [cx, cz] = at(e * 2, (k - (n - 1) / 2) * 4)
				b.box(0.5, 0.7, 3, C.timber, cx, y + 0.35, cz, rot)
			}
			ctx.place('wall', px, pz, 6.2, 2.9, rot, y, 3.4)
		}
	})
}

/**
 * A single-engine aircraft on the apron, burnt out (one wing gone, black) or left whole: low cover, and something
 * a shell breaks.
 */
function aircraft(ctx: BuildContext, x: number, z: number, rot: number, wrecked: boolean) {
	const { t, b } = ctx
	const at = boxFrame(x, z, rot)
	const paint = wrecked ? burnt : aircraftPaint
	ctx.structure('wood', () => {
		const y = t.height(x, z)
		// The fuselage along local x, nose at +x; a burnt one lies on its belly
		const sit = wrecked ? 0.75 : 1.25
		b.box(8.6, 1.2, 1.1, paint, x, y + sit, z, rot)
		const [nx, nz] = at(4.6, 0)
		b.box(1.2, 1.3, 1.25, burnt, nx, y + sit, nz, rot)
		const [hx, hz] = at(1.4, 0)
		b.box(1.6, 0.5, 0.8, C.window, hx, y + sit + 0.8, hz, rot)
		const span = wrecked ? 5.2 : 10.4
		const [wx, wz] = at(1.5, wrecked ? 2.6 : 0)
		b.box(1.9, 0.18, span, paint, wx, y + sit - 0.35, wz, rot)
		const [tx, tz] = at(-3.9, 0)
		b.box(1.1, 0.14, 3.4, paint, tx, y + sit + 0.35, tz, rot)
		b.box(1.2, 1.3, 0.14, paint, tx, y + sit + 1.1, tz, rot)
		if (!wrecked) {
			for (const k of [-1, 1]) {
				const [lx, lz] = at(1.9, k * 1.6)
				b.box(0.16, 1, 0.16, steel, lx, y + 0.5, lz, rot)
			}
			const [px, pz] = at(5.3, 0)
			b.box(0.1, 2.5, 0.22, steel, px, y + sit, pz, rot)
		}
		ctx.place('wall', x, z, 8.6, 1.3, rot, y, sit + 0.7)
		ctx.place('wall', wx, wz, 1.9, span, rot, y, sit)
	})
}

// ---------------------------------------------------------------- quarry

/**
 * A quarry: on the bench round the pit a timber crusher with a chute down into it, a shed and a hut; cut blocks and
 * heaps of stone on the floor (round the water of a flooded one).
 */
export function quarry(ctx: BuildContext, s: Settlement) {
	const { t, b, rnd } = ctx
	const Q = D.quarry
	const bench = (s.r * (Q.rim + TERRAIN_GEN.settlementFlat)) / 2
	const on = (angle: number, dist: number): [number, number] => [
		s.x + Math.cos(angle) * dist,
		s.z + Math.sin(angle) * dist,
	]
	const [cx, cz] = on(s.rot, bench)
	if (free(ctx, cx, cz, 5, 5, -s.rot)) crusher(ctx, cx, cz, s.rot)
	const shedAt = s.rot + 2.1 + rnd() * 0.5
	const [sx, sz] = on(shedAt, bench + 1)
	if (free(ctx, sx, sz, 9.5, 15, -shedAt)) warehouse(ctx, sx, sz, -shedAt, 9.5, 15)
	const hutAt = s.rot - 1.9 - rnd() * 0.6
	const [hx, hz] = on(hutAt, bench + 1)
	if (free(ctx, hx, hz, ...LARGEST.house, -hutAt)) house(ctx, hx, hz, -hutAt, 'house')
	// Cut blocks: hull-high stone, on the floor of a dry pit and at the water's edge of a flooded one
	const wet = s.flooded === true
	const n = 4 + Math.floor(rnd() * 3)
	for (let k = 0; k < n; k++) {
		const angle = rnd() * Math.PI * 2
		const dist = s.r * (wet ? Q.rim + 0.02 + rnd() * 0.08 : Q.floor * (0.25 + rnd() * 0.7))
		const size: [number, number, number] = [2.4 + rnd() * 1.6, 1.5 + rnd() * 0.9, 1.9 + rnd() * 1.2]
		const turn = rnd() * Math.PI
		const [x, z] = on(angle, dist)
		if (!free(ctx, x, z, size[0], size[2], turn, 1.5)) continue
		ctx.structure('stone', () => {
			const y = groundUnder(t, x, z, size[0], size[2], turn) - 0.2
			b.box(size[0], size[1], size[2], C.stone, x, y + size[1] / 2, z, turn)
			ctx.place('wall', x, z, size[0], size[2], turn, y, size[1])
		})
	}
	// Heaps of broken stone on the pit's sides: a picture only
	for (let k = 0; k < 10; k++) {
		const [x, z] = on(rnd() * Math.PI * 2, s.r * (Q.floor + rnd() * (Q.rim - Q.floor)))
		b.rubble(x, t.height(x, z) - 0.2, z, 1.2 + rnd() * 1.4, rnd)
	}
}

/** A timber crusher on the pit's edge at `angle` round it: a boarded tower on legs and a chute down into the pit. */
function crusher(ctx: BuildContext, x: number, z: number, angle: number) {
	const { t, b } = ctx
	const rot = -angle
	ctx.structure('wood', () => {
		const y = groundUnder(t, x, z, 5, 5, rot) - 0.3
		for (const i of [-1, 1]) {
			for (const j of [-1, 1]) {
				const [px, pz] = boxFrame(x, z, rot)(i * 2, j * 2)
				b.box(0.35, 4, 0.35, C.timber, px, y + 2, pz, rot)
			}
		}
		b.box(5, 3.4, 5, C.plank, x, y + 5.6, z, rot)
		b.prism(5.6, 1.5, 5.4, roofColor(ctx, C.roofGrey), x, y + 7.3, z, rot)
		// The chute: from under the tower down toward the middle of the pit
		const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, rot, 0.32, 'YXZ'))
		m.setPosition(x - Math.cos(angle) * 6.5, y + 2.3, z - Math.sin(angle) * 6.5)
		b.shape(new THREE.BoxGeometry(10, 0.25, 1.5), C.timber, m)
		ctx.place('tower', x, z, 5, 5, rot, y, 8.6)
	})
}

// ---------------------------------------------------------------- fortified position

/**
 * A fortified position: between its pillboxes (the map's bunkers, laid with it) lengths of earth parapet with
 * sandbags, set back in a zigzag; log dugouts behind them and a tank revetment on each wing. Its belt of obstacles
 * is the props' (`fortBelts`).
 */
export function fort(ctx: BuildContext, s: Settlement) {
	const f = s.face
	if (!f) return
	const { rnd } = ctx
	const F = D.fort
	const boxes = fortPillboxes(s)
	for (let i = 0; i + 1 < boxes.length; i++) {
		const [a, c] = [boxes[i], boxes[i + 1]]
		const back = 6 + rnd() * 3
		const mid = { x: (a.x + c.x) / 2 - f.x * back, z: (a.z + c.z) / 2 - f.z * back }
		parapet(ctx, a, mid, F.trench)
		parapet(ctx, c, mid, F.trench)
	}
	const at = (ahead: number, off: number): [number, number] => [
		s.x + f.x * ahead + f.z * off,
		s.z + f.z * ahead - f.x * off,
	]
	const rot = Math.atan2(-f.z, f.x)
	for (let k = 0; k < F.dugouts; k++) {
		const [x, z] = at(-24 - rnd() * 6, (k - (F.dugouts - 1) / 2) * 30 + (rnd() - 0.5) * 8)
		if (free(ctx, x, z, 7.6, 6.1, rot, 3)) dugout(ctx, x, z, rot)
	}
	const face = Math.atan2(f.x, f.z)
	for (const wing of [-1, 1]) {
		const [x, z] = at(-4, wing * (F.arc * 1.5 + 6))
		if (revetmentFits(ctx, x, z)) revetment(ctx, x, z, face)
	}
}

/** A length of parapet toward `to`, `len` m long, starting clear of the pillbox at `from`: an earth bank with sandbags. */
function parapet(ctx: BuildContext, from: { x: number; z: number }, to: { x: number; z: number }, len: number) {
	const { t, b } = ctx
	const l = Math.hypot(to.x - from.x, to.z - from.z) || 1
	const ux = (to.x - from.x) / l
	const uz = (to.z - from.z) / l
	// Short of the middle, where the other pillbox's length ends
	const run = Math.min(len, l - 7.8)
	if (run < 4) return
	const x = from.x + ux * (6.5 + run / 2)
	const z = from.z + uz * (6.5 + run / 2)
	const rot = Math.atan2(-uz, ux)
	if (!free(ctx, x, z, run, 1.6, rot, 0.5)) return
	const y = groundUnder(t, x, z, run, 1.6, rot) - 0.25
	b.box(run, 1.3, 1.6, earth, x, y + 0.65, z, rot)
	b.box(run * 0.96, 0.28, 1.3, sandbag, x, y + 1.42, z, rot)
	ctx.place('wall', x, z, run, 1.6, rot, y, 1.55)
}

/** A log dugout under a roof of earth, its door at the back. */
function dugout(ctx: BuildContext, x: number, z: number, rot: number) {
	const { t, b } = ctx
	ctx.structure('wood', () => {
		const y = groundUnder(t, x, z, 7, 5.5, rot) - 0.5
		b.box(7, 2, 5.5, C.log, x, y + 1, z, rot)
		b.box(7.6, 0.55, 6.1, earth, x, y + 2.25, z, rot)
		const [dx, dz] = boxFrame(x, z, rot)(-3.53, 0)
		b.box(0.08, 1.6, 1.1, C.window, dx, y + 0.9, dz, rot)
		ctx.place('bunker', x, z, 7, 5.5, rot, y, 2.5)
	})
}
