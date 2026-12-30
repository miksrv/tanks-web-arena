import * as THREE from 'three'
import { RAIL, STRUCTURES } from '../../config'
import type { Terrain } from '../terrain'
import type { Railway } from '../terrain/railway'
import { C, type BuildContext } from './builder'

const W = STRUCTURES.wagon
const KINDS = STRUCTURES.wagonKinds
const paints = STRUCTURES.wagonPaint.map((c) => new THREE.Color(c))
const tankPaints = STRUCTURES.tankPaint.map((c) => new THREE.Color(c))
const steel = new THREE.Color(STRUCTURES.steel)
const wheel = new THREE.Color(STRUCTURES.wheel)
const coal = new THREE.Color(STRUCTURES.coal)
/** Rail head over the profile's rail top (sleeper and rail). */
const RAIL_HEAD = 0.3

type Kind = keyof typeof KINDS

const nearBase = (t: Terrain, x: number, z: number) =>
	[...t.bases, ...t.neutrals].some((b) => Math.hypot(b.x - x, b.z - z) < STRUCTURES.wagonBaseClear)

/** Goods wagons in a row at a random stretch of the track, clear of the crossings, the bridges and each other. */
export function trains(ctx: BuildContext, rw: Railway, rot: number) {
	const { t, rnd } = ctx
	const [lo, hi] = RAIL.trains
	const n = lo + Math.floor(rnd() * (hi - lo + 1))
	const taken: [number, number][] = []
	const step = W.length + W.gap
	for (let k = 0; k < n; k++) {
		for (let tries = 0; tries < 30; tries++) {
			const count = RAIL.wagons[0] + Math.floor(rnd() * (RAIL.wagons[1] - RAIL.wagons[0] + 1))
			const len = count * step
			const s = rw.s0 + 60 + rnd() * (rw.s1 - rw.s0 - 120 - len)
			if (taken.some(([a, b]) => s < b + 30 && s + len > a - 30)) continue
			const clear = Array.from({ length: count + 1 }, (_, i) => s + i * step)
			if (clear.some((c) => rw.bridgeAt(c, 15))) continue
			// Off every crossing: no way runs nearer than `wagonRoadClear` to the train
			const reach = (c: { s: number; sin: number }) => STRUCTURES.wagonRoadClear / Math.max(c.sin, 0.3)
			if (rw.crossings.some((c) => c.s > s - reach(c) && c.s < s + len + reach(c))) continue
			if (clear.map((c) => rw.at(c)).some((p) => nearBase(t, p.x, p.z))) continue
			taken.push([s, s + len])
			// The kind and the load set the wagon's height, which is cover: rolled with the map, not with its looks
			for (let i = 0; i < count; i++) wagon(ctx, rw, s + i * step + W.length / 2, rot, wagonKind(rnd()), rnd())
			break
		}
	}
}

/** An open wagon's sides, a tank wagon's drum, m; a load under `COAL` of the roll is coal, heaped over the sides. */
const OPEN_H = 1.6
const TANK_R = 1.25
const COAL = 0.45

/** The top of a wagon of `kind` (an open one with `load`, 0…1) over the rail head: its collider ends there. */
function topOf(kind: Kind, load: number): number {
	const floor = W.wheels
	if (kind === 'open') return load < COAL ? floor + OPEN_H + 0.55 : floor + 1.4
	return kind === 'tank' ? floor + 2 * TANK_R + 0.8 : floor + W.height + 0.45
}

/** The kind of wagon a roll `r` (0…1) gives. */
export function wagonKind(r: number): Kind {
	let acc = 0
	for (const [k, p] of Object.entries(KINDS) as [Kind, number][]) if (r < (acc += p)) return k
	return 'box'
}

/** Parts of one wagon in its own frame: x along the track, y up from the rail top, z across. */
class Frame {
	private readonly m: THREE.Matrix4
	constructor(
		private readonly ctx: BuildContext,
		x: number,
		y: number,
		z: number,
		rot: number,
		pitch: number,
	) {
		this.m = new THREE.Matrix4()
			.makeTranslation(x, y, z)
			.multiply(new THREE.Matrix4().makeRotationY(rot))
			.multiply(new THREE.Matrix4().makeRotationZ(pitch))
	}
	/** `geo` (consumed) at (x, y, z) of the frame, turned by `turn`. */
	put(geo: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number, turn?: THREE.Euler) {
		const local = new THREE.Matrix4().makeTranslation(x, y, z)
		if (turn) local.multiply(new THREE.Matrix4().makeRotationFromEuler(turn))
		this.ctx.b.shape(geo, color, this.m.clone().multiply(local))
	}
	box(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number) {
		this.put(new THREE.BoxGeometry(w, h, d), color, x, y, z)
	}
	/** A disc or a drum whose axis runs across the track. */
	across(r: number, len: number, color: THREE.Color, x: number, y: number, z: number, seg = 10) {
		this.put(new THREE.CylinderGeometry(r, r, len, seg), color, x, y, z, new THREE.Euler(Math.PI / 2, 0, 0))
	}
	/** A drum whose axis runs along the track. */
	along(r: number, len: number, color: THREE.Color, x: number, y: number, z: number, seg = 12) {
		this.put(new THREE.CylinderGeometry(r, r, len, seg), color, x, y, z, new THREE.Euler(0, 0, Math.PI / 2))
	}
}

/**
 * One wagon centred at `s`: its running gear and frame, then the body of its kind; a solid collider. `across`: m to
 * the right of the line (a station's siding).
 */
export function wagon(ctx: BuildContext, rw: Railway, s: number, rot: number, kind: Kind, load: number, across = 0) {
	const { look } = ctx
	const L = W.length
	const on = rw.at(s)
	const p = { x: on.x - rw.dz * across, z: on.z + rw.dx * across }
	const y0 = rw.railTop(s)
	ctx.place('wagon', p.x, p.z, L, W.width, rot, y0 + 0.2, topOf(kind, load) + RAIL_HEAD - 0.2)
	// Rolled even when nothing is drawn: what is built after the train must come out the same on the ranked server
	const paint = look()
	const open = kind === 'box' && look() < 0.25 // a door left open a little
	// Nothing is drawn (the ranked server): the collider is all there is to a wagon
	if (!ctx.b.visual) return
	const pitch = Math.atan2(rw.railTop(s + L / 2) - rw.railTop(s - L / 2), L)
	const f = new Frame(ctx, p.x, y0 + RAIL_HEAD, p.z, rot, pitch)
	const floor = W.wheels
	runningGear(f, floor)
	if (kind === 'box') boxcar(f, floor, paints[Math.floor(paint * paints.length)], open)
	else if (kind === 'open') openWagon(f, floor, paints[Math.floor(paint * paints.length)], load)
	else tankWagon(f, floor, tankPaints[Math.floor(paint * tankPaints.length)])
}

/** Two bogies of two axles each (wheels, side frames with springs), the underframe, buffers and couplers. */
function runningGear(f: Frame, floor: number) {
	const L = W.length
	const half = STRUCTURES.gauge / 2
	const r = W.wheelR
	for (const bx of [-W.bogie, W.bogie]) {
		for (const ax of [-W.axle / 2, W.axle / 2]) {
			f.across(0.07, STRUCTURES.gauge + 0.3, steel, bx + ax, r, 0, 6)
			for (const side of [-1, 1]) f.across(r, 0.12, wheel, bx + ax, r, side * (half - 0.04))
		}
		for (const side of [-1, 1]) {
			const z = side * (half + 0.14)
			f.box(W.axle + 1, 0.26, 0.1, steel, bx, r + 0.05, z) // side frame
			f.box(0.5, 0.3, 0.14, wheel, bx, r + 0.12, z + side * 0.03) // its spring pack
			for (const ax of [-W.axle / 2, W.axle / 2]) f.box(0.3, 0.3, 0.16, steel, bx + ax, r, z) // axle boxes
		}
		f.box(0.35, 0.22, STRUCTURES.gauge + 0.4, steel, bx, r + 0.3, 0) // bolster
	}
	// Underframe: sole bars along the sides, cross members, the brake cylinder
	for (const side of [-1, 1]) f.box(L, 0.34, 0.12, steel, 0, floor - 0.2, side * (W.width / 2 - 0.12))
	f.box(L - 0.3, 0.12, W.width - 0.4, steel, 0, floor - 0.08, 0)
	f.along(0.18, 0.8, wheel, 0.8, floor - 0.45, 0.3, 8)
	for (const end of [-1, 1]) {
		const x = end * (L / 2)
		f.box(0.2, 0.4, W.width - 0.1, steel, x, floor - 0.15, 0) // end beam
		for (const side of [-1, 1]) {
			f.along(0.08, 0.45, steel, x + end * 0.25, floor - 0.2, side * 0.85, 6)
			f.along(0.2, 0.06, steel, x + end * 0.48, floor - 0.2, side * 0.85, 10)
		}
		f.box(0.36, 0.12, 0.14, steel, x + end * 0.25, floor - 0.25, 0) // coupler
	}
}

/** A covered goods wagon: planked sides with ribs, sliding doors on their rails, vents, a low gable roof. */
function boxcar(f: Frame, floor: number, paint: THREE.Color, open: boolean) {
	const { length: L, width: Wd, height: H } = W
	const dark = paint.clone().multiplyScalar(0.72)
	const y = floor + H / 2
	f.box(L, H, Wd, paint, 0, y, 0)
	const door = open ? 1 : 0
	for (const side of [-1, 1]) {
		const z = side * (Wd / 2 + 0.03)
		for (let x = -L / 2 + 0.05; x <= L / 2; x += 1.5) f.box(0.1, H - 0.05, 0.06, dark, x, y, z) // ribs
		f.box(L, 0.1, 0.07, dark, 0, floor + H - 0.05, z) // the top rail of the frame
		f.box(2.4, H - 0.45, 0.08, dark, door * side * 0.7, y - 0.15, side * (Wd / 2 + 0.08)) // door
		f.box(5.2, 0.07, 0.07, steel, 0, floor + H - 0.25, side * (Wd / 2 + 0.12)) // its rail
		for (const end of [-1, 1])
			f.box(0.6, 0.32, 0.05, C.window, end * (L / 2 - 1.4), floor + H - 0.55, z + side * 0.02) // vents
	}
	for (const end of [-1, 1]) f.box(0.06, H - 0.1, Wd - 0.6, dark, end * (L / 2 + 0.03), y, 0)
	// A ladder up one end
	for (let k = 0; k < 6; k++) f.box(0.05, 0.05, 0.5, steel, L / 2 + 0.12, floor + 0.4 + k * 0.45, Wd / 2 - 0.45)
	const roof = new THREE.Shape()
	roof.moveTo(-Wd / 2 - 0.18, 0)
	roof.lineTo(Wd / 2 + 0.18, 0)
	roof.lineTo(0, 0.42)
	roof.closePath()
	const geo = new THREE.ExtrudeGeometry(roof, { depth: L + 0.3, bevelEnabled: false })
	geo.translate(0, 0, -(L + 0.3) / 2)
	f.put(geo, C.roofGrey, 0, floor + H, 0, new THREE.Euler(0, Math.PI / 2, 0))
}

/** An open wagon: low planked sides with stakes, loaded with coal, logs or crates (by `load`, 0…1). */
function openWagon(f: Frame, floor: number, paint: THREE.Color, load: number) {
	const { length: L, width: Wd } = W
	const h = OPEN_H
	const dark = paint.clone().multiplyScalar(0.72)
	f.box(L, 0.12, Wd, dark, 0, floor + 0.06, 0)
	for (const side of [-1, 1]) {
		f.box(L, h, 0.1, paint, 0, floor + h / 2, side * (Wd / 2 - 0.05))
		for (let x = -L / 2 + 0.6; x < L / 2; x += 2)
			f.box(0.14, h + 0.1, 0.14, steel, x, floor + h / 2, side * (Wd / 2 + 0.03))
	}
	for (const end of [-1, 1]) f.box(0.1, h, Wd, paint, end * (L / 2 - 0.05), floor + h / 2, 0)
	if (load < COAL) {
		// Coal heaped over the sides
		const heap = new THREE.Shape()
		heap.moveTo(-Wd / 2 + 0.15, 0)
		heap.lineTo(Wd / 2 - 0.15, 0)
		heap.lineTo(0.3, 0.7)
		heap.lineTo(-0.3, 0.7)
		heap.closePath()
		const geo = new THREE.ExtrudeGeometry(heap, { depth: L - 0.6, bevelEnabled: false })
		geo.translate(0, 0, -(L - 0.6) / 2)
		f.put(geo, coal, 0, floor + h - 0.15, 0, new THREE.Euler(0, Math.PI / 2, 0))
		return
	}
	if (load < 0.75) {
		// Logs in a stack
		for (let row = 0; row < 3; row++)
			for (let k = 0; k < 6 - row; k++)
				f.along(0.24, L - 0.8, C.log, 0, floor + 0.35 + row * 0.42, (k - (5 - row) / 2) * 0.46, 7)
		return
	}
	// Crates
	for (let k = 0; k < 4; k++) f.box(2.2, 1.3, Wd - 0.5, C.plank, -L / 2 + 1.7 + k * 2.9, floor + 0.75, 0)
}

/** A tank wagon: a drum on cradles with domed ends, a dome and a walkway round it. */
function tankWagon(f: Frame, floor: number, paint: THREE.Color) {
	const { length: L, width: Wd } = W
	const R = TANK_R
	const len = L - 1.4
	const y = floor + R + 0.2
	f.box(L, 0.2, Wd - 0.2, steel, 0, floor + 0.1, 0) // the platform
	f.along(R, len, paint, 0, y, 0, 14)
	for (const end of [-1, 1]) {
		const cap = new THREE.SphereGeometry(R, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
		cap.scale(1, 0.35, 1)
		f.put(cap, paint, end * (len / 2), y, 0, new THREE.Euler(0, 0, -end * (Math.PI / 2)))
		f.box(0.5, 0.3, Wd - 0.4, steel, end * (len / 2 - 0.8), floor + 0.35, 0) // cradle
	}
	for (const x of [-len / 4, len / 4]) f.along(R + 0.04, 0.14, steel, x, y, 0, 14) // bands
	f.put(new THREE.CylinderGeometry(0.45, 0.5, 0.55, 10), paint, 0, y + R + 0.2, 0) // dome
	f.box(0.9, 0.06, 0.9, steel, 0, y + R + 0.5, 0)
	for (const side of [-1, 1]) {
		f.box(L - 0.4, 0.06, 0.4, C.plank, 0, floor + 0.3, side * (Wd / 2 - 0.15)) // walkway
		f.box(L - 0.6, 0.04, 0.04, steel, 0, floor + 1.25, side * (Wd / 2 - 0.05)) // its handrail
	}
}
