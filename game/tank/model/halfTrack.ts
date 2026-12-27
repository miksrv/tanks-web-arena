import type * as THREE from 'three'
import { C, type HullDims, type TankBuilder } from './builder'
import type { WheelLayout } from './wheels'

// The M3 half-track under the T48 (`HullLook.bonnet`): a lorry's front ahead of an open armoured body.

/**
 * Mudguard over a front wheel: an arc of short plates round the tyre down to the running board at `board`, then the
 * board back along the cab to `back`; `w` wide (the T48's, and the ZiS-6's under the BM-13).
 */
export function mudguard(
	b: TankBuilder,
	base: THREE.Color,
	x: number,
	wheel: { z: number; y: number; r: number },
	board: number,
	back: number,
	w = 0.42,
) {
	const { z: wz, y: wy } = wheel
	const R = wheel.r + 0.12
	const n = 6
	const a0 = 0.35
	const a1 = Math.PI - Math.asin(Math.min(0.95, Math.max(0.2, (board - wy) / R)))
	const step = (a1 - a0) / n
	const len = 2 * R * Math.sin(step / 2) + 0.02
	for (let i = 0; i < n; i++) {
		const a = a0 + (i + 0.5) * step
		b.box(w, 0.035, len, base, x, wy + R * Math.sin(a), wz + R * Math.cos(a), true, 0, Math.PI / 2 - a)
	}
	// From the arc's rear foot back to the body
	const z0 = wz + R * Math.cos(a1)
	const y = wy + R * Math.sin(a1)
	b.box(w, 0.035, z0 - back, base, x, y, (z0 + back) / 2, true)
}

/**
 * The half-track's body and front: the closed lower part of the armoured body (the open upper part is the casemate),
 * the open cab with its windscreen armour, the bonnet narrowing to the radiator armour, mudguards, headlights,
 * jerrycans and the unditching roller, the chassis between the wheels.
 */
export function halfTrackHull(b: TankBuilder, d: HullDims, base: THREE.Color, w: WheelLayout) {
	const s = d.shape
	const bonnet = s.hullLook.bonnet
	const fw = w.wheels[0]
	if (!bonnet || !fw) return
	const W = s.hullW
	const L = s.hullL
	const top = d.top
	// An open body round a turret (M17): the hull's top is its walls' edge, the floor lower; otherwise the body's
	// upper part is the casemate on the hull
	const open = s.turret ? s.hullLook.openBody : undefined
	const roof = open ? top + 0.05 : top + s.tH
	const floor = open ? top - open.depth : top
	// Just over the track's top run: the band runs under the body without cutting into it
	const bot = d.y0 + 0.01
	const bodyRear = open ? open.z0 : s.tZ - s.tL / 2
	const cabRear = open ? open.z1 : s.tZ + s.tL / 2
	const bodyMid = (bodyRear + cabRear) / 2
	const nose = L / 2 - 0.2
	const cabFront = nose - bonnet.len
	// Body: the lower part, closed; the cab, open, its windscreen armour leaning back to the body's height, its rear
	// wall just behind the casemate's front plate and its sides a hair inside the body's (two faces in one plane flicker)
	const cabBack = cabRear - 0.03
	const ws = roof - 0.35
	const lean = Math.atan2(0.17, roof - ws)
	b.prism(
		[
			[bodyRear, bot],
			[cabRear, bot],
			[cabRear, floor],
			[bodyRear, floor],
		],
		W,
		W,
		base,
	)
	if (open) {
		const walls: [number, number][] = [
			[bodyRear, floor],
			[cabRear, floor],
			[cabRear, top],
			[bodyRear, top],
		]
		b.prism(walls, W, W, base, 0, C.interior, true)
	}
	b.prism(
		[
			[cabBack, bot],
			[cabFront, bot],
			[cabFront, ws],
			[cabFront - 0.17, roof],
			[cabBack, roof],
		],
		W - 0.01,
		W - 0.01,
		base,
		0,
		C.interior,
	)
	b.box(W - 0.06, 0.04, cabFront - cabRear - 0.02, C.interior, 0, top - 0.3, (cabFront + cabRear) / 2)
	b.box(W - 0.02, 0.02, cabRear - bodyRear - 0.02, C.interior, 0, floor + 0.01, bodyMid)
	// The windscreen's two vision flaps
	const fz = cabFront - 0.085 + Math.cos(lean) * 0.025
	const fy = (ws + roof) / 2 + Math.sin(lean) * 0.025
	for (const side of [1, -1]) {
		b.box(W * 0.24, 0.16, 0.03, base, side * W * 0.26, fy, fz, true, 0, -lean)
		b.box(W * 0.16, 0.025, 0.02, C.window, side * W * 0.26, fy + 0.02, fz + 0.02, false, 0, -lean)
	}

	// Bonnet: higher at the cab (its back end tucked into the cab's front plate), narrowing to the armoured radiator
	// louvres, the headlights either side
	const bonnetBack = cabFront - 0.05
	const bw = W * bonnet.w
	const bTop = ws - 0.05
	const bBot = fw.y + fw.r * 0.75
	const nTop = bTop - 0.17
	const k = 0.62
	b.prism(
		[
			[bonnetBack, bBot],
			[nose, bBot],
			[nose, nTop],
			[bonnetBack, bTop],
		],
		bw,
		bw,
		base,
		0,
		undefined,
		true,
		{ z: bonnetBack, k },
	)
	const gw = bw * k * 0.92
	const gh = nTop - bBot - 0.08
	b.box(gw, gh, 0.03, C.grille, 0, bBot + 0.04 + gh / 2, nose + 0.01)
	for (let i = 0; i < 4; i++)
		b.box(gw, 0.05, 0.05, base, 0, bBot + 0.08 + ((i + 0.5) / 4) * (gh - 0.08), nose + 0.03, true)
	for (const side of [1, -1]) {
		const hx = side * (bw * k * 0.5 + 0.16)
		b.cyl(0.09, 0.09, 0.1, 8, C.white, hx, nTop - 0.08, nose - 0.02, false, Math.PI / 2)
		b.cyl(0.11, 0.11, 0.14, 8, base, hx, nTop - 0.08, nose - 0.08, true, Math.PI / 2)
	}

	// Mudguards over the front wheels, a jerrycan in its holder on each behind the wheel
	const board = bot - 0.05
	for (const side of [1, -1]) {
		const x = side * Math.abs(fw.x)
		mudguard(b, base, x, fw, board, cabRear)
		b.box(0.17, 0.47, 0.34, base, side * (Math.abs(fw.x) - 0.06), board + 0.255, cabFront + 0.22, true)
	}

	// Nose: the bumper and the unditching roller ahead of it on two arms
	const ry = fw.y + 0.25
	b.box(W * 0.85, 0.12, 0.12, base, 0, ry - 0.04, nose + 0.06, true)
	for (const side of [1, -1]) b.box(0.08, 0.08, 0.42, C.steel, side * W * 0.2, ry, nose + 0.3)
	b.cyl(0.17, 0.17, W * 0.42, 10, C.steel, 0, ry, nose + 0.46, false, 0, Math.PI / 2)

	// Chassis: frame rails along the vehicle, the front axle, the engine and gearbox under the bonnet and the cab, the
	// belly between the tracks
	const ew = Math.min(bw * k, 1.0) - 0.04
	const e0 = fw.y * 0.8
	const eFront = nose - 0.25
	b.box(ew, bot - e0, eFront - cabRear, base, 0, (bot + e0) / 2, (eFront + cabRear) / 2, true)
	for (const side of [1, -1])
		b.box(0.1, 0.18, nose - bodyRear, C.steel, side * 0.42, fw.y + 0.1, (nose + bodyRear) / 2)
	b.box(Math.abs(fw.x) * 2 - 0.3, 0.1, 0.12, C.steel, 0, fw.y, fw.z)
	b.box(W - 2 * d.trackW - 0.04, bot - fw.y * 0.9, cabRear - bodyRear, base, 0, (bot + fw.y * 0.9) / 2, bodyMid, true)

	// Rear plate: two stowage boxes and a jerrycan, standing a little off it (the open body shows the plate's inner face)
	const by = open ? floor + (top - floor) * 0.3 : top + (roof - top) * 0.3
	for (const side of [1, -1]) b.box(W * 0.19, 0.5, 0.15, base, side * W * 0.31, by, bodyRear - 0.09, true)
	b.box(W * 0.15, 0.47, 0.16, base, 0, by - 0.02, bodyRear - 0.095, true)
}
