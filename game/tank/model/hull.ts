import * as THREE from 'three'
import type { Nation } from '../../config'
import { C, deckRear, outlineEdgeAt, outlineTopAt, plateAt, roofRun, type HullDims, type TankBuilder } from './builder'
import { halfTrackHull } from './halfTrack'
import { strut, truckHull } from './truck'
import {
	driverCab,
	fenderBoxes,
	raisedFender,
	sideEngineDeck,
	sideEngineExhaust,
	spareWheels,
	tallSkirts,
	exhaustPipes,
	sideLinks,
	upperHull,
	cabVisors,
	fenderTarp,
} from './lightHull'
import type { TrackRun, WheelLayout } from './wheels'

/**
 * Engine deck between `z0` and `z1` of a roof `w` wide: air grilles with their slats and the engine hatch. `at` is the
 * deck height at z: flat, or sloping down to the tail; every part lies along it.
 */
function engineDeck(
	b: TankBuilder,
	nation: Nation,
	base: THREE.Color,
	at: (z: number) => number,
	w: number,
	z0: number,
	z1: number,
	roundHatches = false,
) {
	const len = z1 - z0
	const zc = (z0 + z1) / 2
	b.spot('deck', 'top', 0, zc, w, len)
	const box = (
		bw: number,
		bh: number,
		bd: number,
		color: THREE.Color,
		x: number,
		up: number,
		z: number,
		camo = false,
	) => b.box(bw, bh, bd, color, x, at(z) + up, z, camo, 0, -Math.atan((at(z + 0.05) - at(z - 0.05)) / 0.1))
	const slats = (x: number, z: number, gw: number, gl: number) => {
		box(gw, 0.025, gl, C.grille, x, 0.012, z)
		const n = Math.max(2, Math.round(gl / 0.15))
		for (let i = 0; i < n; i++) box(gw, 0.035, 0.035, base, x, 0.03, z + ((i + 0.5) / n - 0.5) * gl, true)
	}
	if (nation === 'germany') {
		// Intake and outlet grilles along both sides, the engine hatch between them
		const gl = Math.min(len * 0.42, 0.9)
		const rows = len > 1.5 ? [-0.25, 0.25] : [0]
		for (const side of [1, -1]) for (const r of rows) slats(side * w * 0.33, zc + r * len, w * 0.24, gl)
		box(w * 0.32, 0.045, Math.min(len * 0.82, 1.5), base, 0, 0.022, zc, true)
		for (const dz of [-0.2, 0.2]) box(0.08, 0.03, 0.05, C.steel, w * 0.17, 0.05, zc + dz * len)
	} else {
		// Louvres (or two round hatches) over the transmission at the rear, the engine hatch ahead, intakes down the sides
		if (roundHatches) {
			const r = Math.min(0.33, len * 0.17, w * 0.2)
			for (const side of [1, -1]) {
				const z = z0 + r + 0.05
				b.cyl(r, r, 0.05, 12, base, side * w * 0.24, at(z) + 0.025, z, true)
				box(0.14, 0.03, 0.04, C.steel, side * w * 0.24, 0.06, z)
			}
		} else slats(0, z0 + len * 0.2, w * 0.74, len * 0.32)
		box(w * 0.44, 0.06, len * 0.46, base, 0, 0.03, z0 + len * 0.68, true)
		box(0.2, 0.03, 0.04, C.steel, 0, 0.075, z0 + len * 0.55)
		for (const side of [1, -1]) box(w * 0.13, 0.03, len * 0.46, C.grille, side * w * 0.38, 0.015, z0 + len * 0.68)
	}
}

/** Crew hatches on the roof ahead of the turret, each with its periscope. */
function roofHatches(b: TankBuilder, base: THREE.Color, top: number, w: number, z0: number, z1: number) {
	const len = z1 - z0
	const hl = Math.min(0.5, len * 0.85)
	for (const side of [1, -1]) {
		const x = side * w * 0.27
		b.box(Math.min(0.55, w * 0.27), 0.035, hl, base, x, top + 0.017, z0 + hl / 2 + 0.03, true)
		if (len < 0.75) continue
		b.box(0.17, 0.08, 0.1, base, x, top + 0.04, z1 - 0.08, true)
		b.box(0.13, 0.04, 0.02, C.window, x, top + 0.05, z1 - 0.025)
	}
}

/** What the fitting builders of a tracked hull share. */
interface HullParts {
	b: TankBuilder
	d: HullDims
	base: THREE.Color
	nation: Nation
	/** Roof width, m. */
	roofW: number
	/** How far the side plates lean in, rad. */
	sideLean: number
	/** Half the hull width at height y. */
	halfAt: (y: number) => number
}

/**
 * Leaf springs at x over the road wheels on `side`: a pack of three leaves rising toward the rear just behind each
 * wheel's top, clamped to the hull at its middle, and the arm from its front end down to the wheel's hub.
 */
function leafSprings(b: TankBuilder, w: WheelLayout, side: number, x: number, wheelR: number) {
	for (const wh of w.wheels) {
		// Road wheels only: the list also holds the sprocket and the idler
		if (wh.side !== side || wh.r !== wheelR) continue
		const zc = wh.z - wh.r * 0.25
		const yc = wh.y + wh.r * 1.55
		const tilt = 0.2
		for (let i = 0; i < 3; i++) {
			const len = wh.r * (2.2 - i * 0.55)
			b.box(0.07, 0.025, len, C.steel, x, yc - i * 0.026, zc, false, 0, tilt)
		}
		b.box(0.08, 0.1, 0.12, C.steel, x - side * 0.05, yc - 0.03, zc)
		const fz = zc + wh.r * 1.1 * Math.cos(tilt)
		const fy = yc - wh.r * 1.1 * Math.sin(tilt)
		strut(b, 0.05, C.steel, x, fz, fy, wh.z, wh.y)
	}
}

/** Handrails along a fender's outer edge at `x`, from `z0` to `z1` (`HullLook.railings`), with a ladder at each end. */
function railings(b: TankBuilder, x: number, y: number, z0: number, z1: number, h: number) {
	const n = Math.max(2, Math.round((z1 - z0) / 1.1))
	for (let i = 0; i <= n; i++) b.box(0.05, h, 0.05, C.steel, x, y + h / 2, z0 + ((z1 - z0) * i) / n)
	for (const k of [1, 0.5]) b.box(0.04, 0.04, z1 - z0, C.steel, x, y + h * k, (z0 + z1) / 2)
	// Ladders down from the walkway at both ends
	for (const z of [z0 + 0.15, z1 - 0.15]) {
		for (const dz of [-0.17, 0.17]) b.box(0.04, y, 0.04, C.steel, x, y / 2, z + dz)
		for (let r = 0.3; r < y; r += 0.3) b.box(0.03, 0.03, 0.34, C.steel, x, r, z)
	}
}

/** Fenders with mud flaps at both ends, Schürzen in separate plates, return rollers, a tool box. */
function fenders({ b, d, base }: HullParts, w: WheelLayout, t: TrackRun) {
	const { hullL: L, hullW: W, trackH: TH, hullLook: look } = d.shape
	const { y0, sideH, trackW } = d
	const z0 = t.rear.z - t.rear.r
	const z1 = t.front.z + t.front.r
	const flap = 0.3
	// Out from under a narrow upper hull (KV) or over the track
	const fw = Math.max(trackW, (W * (1 - (look.baseW ?? 1))) / 2 + 0.05) + 0.1
	for (const side of [1, -1]) {
		const x = side * (W / 2 - trackW / 2)
		const fx = side * (W / 2 + 0.08 - fw / 2)
		const fy = look.raisedFenders ?? t.top + 0.03
		if (look.raisedFenders) raisedFender(b, base, t, fx, fw, fy)
		else {
			b.box(fw, 0.05, z1 - z0 + 0.1, base, fx, fy, (z0 + z1) / 2, true)
			for (const end of [1, -1]) {
				const z = (end > 0 ? z1 : z0) + end * (0.05 + (flap / 2) * Math.cos(0.7))
				b.box(fw, 0.04, flap, base, fx, fy - (flap / 2) * Math.sin(0.7), z, true, 0, end * 0.7)
			}
		}
		if (look.fenderBoxes && side > 0) fenderBoxes(b, base, d, look.fenderBoxes, fy)
		if (look.railings) railings(b, side * (W / 2 + 0.03), fy, z0, z1, look.railings.h)
		if (look.spareWheels && side > 0) spareWheels(b, base, d, fy, x, look.spareWheels)
		if (look.skirts === 'tall') tallSkirts(b, base, d, side)
		else if (look.skirts) {
			// Thin plates hung from a rail: over the upper track run (`'low'`: under it), down to about the road wheels' tops
			const sy0 = Math.max(TH * 0.42, d.shape.running.wheelR * 2 + 0.03)
			const sy1 = look.skirts === 'low' ? TH * 0.75 : y0 + sideH * 0.5
			const plates = 5
			const pl = (L * 0.84) / plates
			for (let i = 0; i < plates; i++) {
				const z = -L * 0.03 + (i - (plates - 1) / 2) * pl
				b.box(0.04, sy1 - sy0, pl - 0.035, base, side * (W / 2 + 0.1), (sy0 + sy1) / 2, z, true)
			}
			b.box(0.05, 0.05, L * 0.84, base, side * (W / 2 + 0.06), sy1 - 0.06, -L * 0.03, true) // hanger rail
		}
		// Bogies of a paired layout: a low spring housing over each pair, set in behind the wheels toward the hull in the
		// hull colour, and the arms down to both wheel hubs
		const wr = d.shape.running.wheelR
		const pair = (d.shape.running.pairGap ?? 2.1) * wr
		for (const z of w.bogies) {
			const hy = wr * 1.2
			const hh = Math.min(wr * 1.3, Math.max(0.12, t.top - 0.14 - hy))
			b.box(0.16, hh, wr * 1.6, base, x - side * trackW * 0.25, hy + hh / 2, z, true)
			b.box(0.12, 0.08, pair, C.steel, x - side * trackW * 0.1, wr, z)
		}
		if (d.shape.running.leafSprings) leafSprings(b, w, side, x - side * trackW * 0.2, d.shape.running.wheelR)
		// Return rollers: a rubber rim and a painted disc with a hub on the outer face
		for (const r of w.rollers) {
			const rx = x + side * (trackW / 2 - 0.08)
			b.cyl(r.r, r.r, 0.12, 10, C.rubber, rx, r.y, r.z, false, 0, Math.PI / 2)
			b.cyl(r.r * 0.72, r.r * 0.72, 0.02, 10, base, rx + side * 0.06, r.y, r.z, true, 0, Math.PI / 2)
			b.cyl(r.r * 0.25, r.r * 0.25, 0.04, 6, C.steel, rx + side * 0.07, r.y, r.z, false, 0, Math.PI / 2)
		}
	}
	if (d.shape.running.kind === 'halftrack') {
		const fw = w.wheels[0]
		for (const side of [1, -1]) {
			const x = side * Math.abs(fw.x)
			b.box(0.42, 0.05, fw.r * 2.6, base, x, fw.r * 2.05, fw.z, true)
			b.box(0.42, 0.05, 0.5, base, x, fw.r * 1.75, fw.z + fw.r * 1.45, true, 0, 0.6)
		}
	}
	if (!look.skirts && !look.fenderBoxes) b.box(0.3, 0.2, 1.0, base, W / 2 - trackW / 2, t.top + 0.13, -L * 0.18, true)
}

/** Rear plate: a muffler drum across it (German) or two pipes either side of the transmission hatch (Soviet). */
function rearPlate({ b, d, base, nation }: HullParts) {
	const W = d.shape.hullW
	const y = d.y0 + d.sideH * 0.45
	const rear = plateAt(d.outline, y, -1)
	if (d.shape.hullLook.exhaustPipes) exhaustPipes(b, base, d)
	else if (nation === 'germany') {
		b.cyl(0.15, 0.15, W * 0.36, 8, C.steel, 0, y, rear.z - 0.2, false, 0, Math.PI / 2)
		for (const x of [-W * 0.13, W * 0.13]) b.box(0.06, 0.08, 0.12, C.steel, x, y, rear.z - 0.05)
	}
	if (nation === 'germany') return
	if (d.shape.hullLook.sideEngine) {
		sideEngineExhaust(b, d, rear)
		return
	}
	// A low rear plate under a deck sloping down to the tail (Sherman): the pipes and the hatch go down to its middle
	// and the hatch stays within it
	const plateTop = rearPlateTop(d)
	const yc = Math.min(y, (d.y0 + plateTop) / 2)
	const at = plateAt(d.outline, yc, -1)
	for (const x of [-W * 0.22, W * 0.22]) b.cyl(0.09, 0.09, 0.3, 6, C.steel, x, yc, at.z - 0.1, false, Math.PI / 2)
	if (d.sideH <= 0.5) return
	const r = Math.min(0.27, (plateTop - d.y0) * 0.42)
	b.cyl(r, r, 0.05, 10, base, 0, yc + at.ny * 0.02, at.z + at.nz * 0.02, true, at.lean - Math.PI / 2)
}

/** Height where the rear plate ends: where the outline's rear edge turns away from the plate's lean at its foot. */
function rearPlateTop(d: HullDims): number {
	const lean0 = plateAt(d.outline, d.y0 + 0.05, -1).lean
	for (let y = d.y0 + 0.05; y < d.top; y += 0.02) {
		if (Math.abs(plateAt(d.outline, y + 0.02, -1).lean - lean0) > 0.15) return y
	}
	return d.top
}

/** A ball-mounted machine gun at x in the front plate. */
function bowMachineGun(b: TankBuilder, base: THREE.Color, front: ReturnType<typeof plateAt>, y: number, x: number) {
	const mz = front.z + front.nz * 0.02
	const my = y + front.ny * 0.02
	b.part(new THREE.SphereGeometry(0.14, 8, 6), base, new THREE.Matrix4().makeTranslation(x, my, mz), true)
	b.cyl(0.022, 0.022, 0.42, 5, C.steel, x, my, mz + 0.26, false, Math.PI / 2)
}

/**
 * Front plate: the driver's visor (a hatch in a sloped Soviet glacis) on the left, the bow machine gun on the right,
 * headlights and spare track links lower down.
 */
function frontPlate({ b, d, base, nation, halfAt }: HullParts) {
	const { y0, sideH, outline } = d
	const look = d.shape.hullLook
	const W = d.shape.hullW
	const y = y0 + sideH * (look.spareTracks ? 0.8 : 0.7)
	const front = plateAt(outline, y, 1)
	if (look.cab) driverCab(b, base, d, look.cab)
	else if (Math.abs(front.lean) < 1.35) {
		const hw = halfAt(y)
		const on = (bw: number, bh: number, bt: number, color: THREE.Color, x: number, painted: boolean, out = 0) => {
			const k = out + bt / 2
			b.box(bw, bh, bt, color, x, y + front.ny * k, front.z + front.nz * k, painted, 0, front.lean)
		}
		// The driver's hatch or visor (in the middle when the machine gun is on the left, as on the KV), unless the
		// crew's hatches are in the roof
		const kv = look.bowMg === 'left' || look.visorMiddle
		const flip = look.driverRight ? -1 : 1
		const vx = kv ? 0 : flip * hw * 0.45
		// How tall a part lying along the plate stands (the armour's spots are told by height)
		const rise = Math.cos(front.lean)
		if (look.roofHatches) {
			// nothing but the machine gun
		} else if (nation === 'ussr' && front.lean < -0.45 && !kv) {
			const w = Math.min(0.62, hw * 0.6)
			on(w, 0.5, 0.05, base, hw * 0.4, true)
			on(0.3, 0.05, 0.05, C.steel, hw * 0.4, false, 0.03)
			b.spot('visor', 'front', hw * 0.4, y, w, 0.5 * rise)
		} else {
			const w = Math.min(0.44, hw * 0.5)
			on(w, 0.17, 0.07, base, vx, true)
			on(Math.min(0.3, hw * 0.36), 0.035, 0.02, C.window, vx, false, 0.06)
			b.spot('visor', 'front', vx, y, w, 0.17 * rise)
		}
		if (look.bowMg) {
			const mx = (look.bowMg === 'left' ? 1 : -flip) * hw * 0.48
			bowMachineGun(b, base, front, y, mx)
			b.spot('mg', 'front', mx, y, 0.28, 0.28)
		}
	}
	const hlY = y0 + sideH * 0.35
	const hlZ = outlineEdgeAt(outline, hlY, 1) + 0.04
	for (const x of nation === 'germany' ? [W * 0.32, -W * 0.32] : [W * 0.32]) {
		b.cyl(0.11, 0.11, 0.12, 8, C.white, x, hlY, hlZ, false, Math.PI / 2)
		b.cyl(0.13, 0.13, 0.1, 8, base, x, hlY, hlZ - 0.03, true, Math.PI / 2)
	}
	if (look.spareTracks) {
		const ly = y0 + sideH * 0.3
		const z = outlineEdgeAt(outline, ly, 1)
		const h = Math.min(0.5, sideH * 0.55)
		for (let i = 0; i < 4; i++) b.box(0.32, h, 0.08, C.track, (i - 1.5) * 0.36, ly, z + 0.03, false, 0, 0.25)
		b.spot('links', 'front', 0, ly, 1.4, h * Math.cos(0.25))
	}
}

/** Side plates: a tow cable on the left, a shovel and a crowbar on the right, fuel drums at the rear. */
function sidePlates({ b, d, base, roofW, sideLean, halfAt }: HullParts) {
	const { y0, sideH, outline } = d
	const { hullL: L, hullW: W, hullLook: look } = d.shape
	if (look.visors) cabVisors(b, d, halfAt, sideLean)
	if (sideH > 0.4) {
		// High on the side; just over the waist of a six-sided hull, behind its raised cab (Panzerwerfer 42)
		const y = look.waist ? y0 + sideH * look.waist.y + 0.14 : y0 + sideH * 0.84
		const len = Math.min(L * 0.3, 1.9)
		// Behind the nose, or behind where a hull bevelled in plan starts to close in (Ferdinand)
		const planZ = look.plan ? (look.plan[0] - 0.5) * L - 0.1 : look.waist ? roofRun(outline)[0] - 0.1 : Infinity
		const zc = Math.min(outlineEdgeAt(outline, y, 1) - 0.2, planZ) - len / 2
		const x = halfAt(y) + 0.025
		const dx = Math.sin(sideLean) * 0.1
		const dy = Math.cos(sideLean) * 0.1
		b.box(0.035, 0.035, len, C.steel, x, y, zc, false, 0, 0, sideLean)
		for (const end of [1, -1]) b.box(0.035, 0.11, 0.16, C.steel, x, y, zc + (end * len) / 2, false, 0, 0, sideLean)
		b.box(0.03, 0.03, len * 0.75, C.wood, -x, y, zc, false, 0, 0, -sideLean)
		b.box(0.03, 0.17, 0.24, C.steel, -x, y, zc + len * 0.45, false, 0, 0, -sideLean)
		b.box(0.025, 0.025, len, C.steel, -x - dx, y - dy, zc, false, 0, 0, -sideLean)
	}
	// Cylindrical fuel tanks lying along the sloped side plates at the rear, strapped down; on the fenders beside a
	// narrow upper hull (IS-2)
	const onFenders = (look.baseW ?? 1) < 1
	const y = onFenders ? y0 + 0.24 : y0 + sideH * 0.45
	const x = onFenders ? W / 2 - d.trackW / 2 : (W + (roofW - W) * 0.45) / 2 + 0.12
	// On the fenders, from just behind the turret or the casemate backward
	const z0 = onFenders ? d.shape.tZ - d.shape.tL / 2 - 0.5 : -L * 0.38
	const dz = onFenders ? -0.95 : 0.95
	for (let i = 0; i < (look.drums ?? 0); i++) {
		const z = z0 + i * dz
		for (const side of [1, -1]) {
			b.cyl(0.19, 0.19, 0.8, 8, base, side * x, y, z, true, Math.PI / 2)
			for (const dz of [-0.25, 0.25]) b.box(0.04, 0.4, 0.05, C.steel, side * (x + 0.01), y, z + dz)
		}
	}
}

/** Roof: the engine deck behind the turret or casemate (ahead of a rear casemate), crew hatches, the antenna. */
function roof({ b, d, base, nation, roofW }: HullParts) {
	const s = d.shape
	const [roofR, roofF] = roofRun(d.outline)
	const deckR = deckRear(d.outline)
	const at = (z: number) => outlineTopAt(d.outline, z)
	const rearEnd = Math.min(roofF - 0.1, s.tZ - s.tL / 2 - 0.12)
	let frontStart = Math.max(roofR + 0.1, s.tZ + s.tL / 2 + 0.12)
	const frontEnd = roofF - 0.08
	if (s.hullLook.tarp) fenderTarp(b, d)
	const deck = s.hullLook.engineDeck
	if (deck) engineDeck(b, nation, base, at, roofW, (deck[0] - 0.5) * s.hullL, (deck[1] - 0.5) * s.hullL)
	else if (s.hullLook.sideEngine) sideEngineDeck(b, base, d, roofW)
	else if (rearEnd - deckR > 0.8) engineDeck(b, nation, base, at, roofW, deckR + 0.1, rearEnd, s.hullLook.rearHatches)
	else if (frontEnd - frontStart > 2.2) {
		engineDeck(b, nation, base, at, roofW, frontStart, frontEnd - 0.8)
		frontStart = frontEnd - 0.7
	}
	// Hatches beside the turret's front, where its round body leaves room
	if (s.hullLook.roofHatches) frontStart = Math.min(frontStart, frontEnd - 0.6)
	if (frontEnd - frontStart > 0.45) roofHatches(b, base, d.top, roofW, frontStart, frontEnd)
	// The antenna on the right, or across from an engine there
	const az = Math.max(-s.hullL * 0.32, deckR + 0.15)
	const ax = s.hullLook.sideEngine?.side === -1 ? roofW * 0.44 : -roofW * 0.4
	b.cyl(0.015, 0.015, 2.2, 3, C.steel, ax, at(az) + 1.1, az)
	b.cyl(0.04, 0.05, 0.12, 5, C.steel, ax, at(az) + 0.06, az)
}

/**
 * Upper hull from its side outline (sloped side plates narrow it toward the roof), the lower hull and nose plate
 * between the tracks, then the fittings. The track bands are a mesh of their own (`tracks.ts`).
 */
function trackedHull(b: TankBuilder, d: HullDims, base: THREE.Color, w: WheelLayout, nation: Nation) {
	const s = d.shape
	const W = s.hullW
	const { y0, trackW, outline } = d
	const roofW = W * (s.hullLook.roofW ?? 1)
	const baseW = W * (s.hullLook.baseW ?? 1)
	const t = w.track
	if (!t) return
	const section = upperHull(b, d, baseW, roofW, base)

	// Lower hull: the nose plate runs from the upper hull's nose down to the belly.
	const belly = s.hullLook.clearance ?? s.trackH * 0.36
	const tail = s.hullLook.lowerTail
	const noseZ = outlineEdgeAt(outline, y0 + 0.01, 1)
	const tailZ = outlineEdgeAt(outline, y0 + 0.01, -1)
	const glacis = s.hullLook.glacis
	const tipZ = noseZ + (glacis?.run ?? 0)
	const tipY = y0 + 0.02 - (glacis?.drop ?? 0)
	b.prism(
		[
			[tailZ + (tail?.run ?? 0.25), belly],
			[tipZ - (s.hullLook.lowerNose ?? 0.35), belly],
			[tipZ, tipY],
			...(glacis ? [[noseZ, y0 + 0.02] as [number, number]] : []),
			[tailZ, y0 + 0.02],
			...(tail?.knee ? [[tailZ - tail.knee[0], tail.knee[1]] as [number, number]] : []),
		],
		W - 2 * trackW + 0.02,
		W - 2 * trackW + 0.02,
		base,
	)
	// Towing eyes on the nose and the tail.
	for (const x of [-W * 0.3, W * 0.3]) {
		b.box(0.2, 0.16, 0.25, C.steel, x, tipY - 0.07, tipZ + 0.02)
		b.box(0.16, 0.14, 0.2, C.steel, x, y0 - 0.08, tailZ - 0.02)
	}

	const parts: HullParts = {
		b,
		d,
		base,
		nation,
		roofW,
		...section,
	}
	fenders(parts, w, t)
	rearPlate(parts)
	if (d.shape.hullLook.sideLinks) sideLinks(b, d, d.shape.hullLook.sideLinks)
	frontPlate(parts)
	sidePlates(parts)
	roof(parts)
}

export function buildHull(b: TankBuilder, d: HullDims, base: THREE.Color, w: WheelLayout, nation: Nation) {
	if (d.shape.running.kind === 'truck') truckHull(b, d, base, w)
	else if (d.shape.hullLook.bonnet) halfTrackHull(b, d, base, w)
	else trackedHull(b, d, base, w, nation)
}
