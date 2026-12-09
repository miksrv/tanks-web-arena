import type * as THREE from 'three'
import { C, type HullDims, type TankBuilder } from './builder'
import { mudguard } from './halfTrack'
import type { WheelLayout } from './wheels'

// The ZiS-6 lorry under the BM-13, its proportions taken from the drawing: in metres back from the nose (`hullL / 2`)
// and up from the ground. The launcher's turntable, cradle and rails are the turret and the gun.

/** A square bar `w` thick from (z0, y0) to (z1, y1) in the plane at x. */
export function strut(
	b: TankBuilder,
	w: number,
	color: THREE.Color,
	x: number,
	z0: number,
	y0: number,
	z1: number,
	y1: number,
) {
	const len = Math.hypot(z1 - z0, y1 - y0)
	b.box(w, w, len, color, x, (y0 + y1) / 2, (z0 + z1) / 2, false, 0, Math.atan2(-(y1 - y0), z1 - z0))
}

/** The bonnet narrowing to the radiator, its louvres, the headlights on their stalks and the aprons to the mudguards. */
function bonnet(b: TankBuilder, base: THREE.Color, front: number, back: number, fw: { z: number }) {
	const bw = 0.66
	const lo = 0.76
	const hi = 1.43
	b.prism(
		[
			[back, lo],
			[front, lo],
			[front, hi - 0.03],
			[back, hi],
		],
		bw,
		bw * 0.92,
		base,
	)
	// Radiator shell and its grille
	b.box(0.66, 0.74, 0.08, base, 0, 1.06, front + 0.04, true)
	b.box(0.54, 0.6, 0.02, C.grille, 0, 1.05, front + 0.085)
	for (const side of [1, -1]) {
		// Louvres along the bonnet side
		for (let i = 0; i < 6; i++)
			b.box(
				0.012,
				0.3,
				0.03,
				C.grille,
				side * (bw / 2 - 0.004),
				1.06,
				front - 0.32 - i * 0.11,
				false,
				0,
				0.0,
				side * 0.04,
			)
		// Apron from the bonnet out to the mudguard, a headlight on its stalk above it
		b.box(0.28, 0.03, front - back + 0.05, base, side * 0.46, 0.8, (front + back) / 2, true)
		b.cyl(0.02, 0.02, 0.2, 5, C.steel, side * 0.455, 0.88, fw.z + 0.08)
		b.cyl(0.11, 0.09, 0.14, 8, base, side * 0.455, 1.07, fw.z + 0.08, true, Math.PI / 2)
		b.cyl(0.095, 0.095, 0.02, 8, C.white, side * 0.455, 1.07, fw.z + 0.155, false, Math.PI / 2)
	}
}

/**
 * The cab: scuttle tapering to the bonnet, an upright windscreen under a short peak, a roof with a rounded rear edge;
 * door and side window, windscreen and rear window in dark glass a hair off the panels.
 */
function cab(b: TankBuilder, base: THREE.Color, front: number, rear: number, scuttle: number) {
	const cw = 1.39
	const floor = 0.76
	const roof = 2.1
	b.prism(
		[
			[rear, floor],
			[front, floor],
			[front, roof - 0.08],
			[front - 0.06, roof],
			[rear + 0.1, roof],
			[rear, roof - 0.1],
		],
		cw,
		cw,
		base,
	)
	// Scuttle: from the cab's front down and forward to the bonnet, narrowing to it
	b.prism(
		[
			[front + 0.01, floor],
			[scuttle, floor],
			[scuttle, 1.45],
			[front + 0.01, 1.46],
		],
		cw - 0.02,
		cw - 0.02,
		base,
		0,
		undefined,
		true,
		{ z: front + 0.01, k: 0.5 },
	)
	b.box(cw + 0.06, 0.03, 0.12, base, 0, roof - 0.03, front + 0.04, true) // the peak
	b.box(cw - 0.2, 0.42, 0.02, C.window, 0, 1.72, front + 0.006)
	b.box(0.03, 0.42, 0.02, base, 0, 1.72, front + 0.012, true) // the windscreen's middle post
	b.box(0.7, 0.28, 0.02, C.window, 0, 1.75, rear - 0.006)
	const door0 = front - 0.03
	const door1 = front - 0.76
	for (const side of [1, -1]) {
		const x = side * (cw / 2 + 0.006)
		b.box(0.02, 0.42, 0.62, C.window, x, 1.7, (door0 + door1) / 2 + 0.02)
		// The door's rear edge and the handle
		b.box(0.02, 1.12, 0.025, C.grille, x, 1.39, door1)
		b.box(0.03, 0.025, 0.1, C.steel, side * (cw / 2 + 0.012), 1.33, door1 + 0.1)
	}
}

/** Rear mudguards: a flat plate over each twin pair with aprons sloping down at both ends. */
function rearMudguards(b: TankBuilder, base: THREE.Color, x: number, z0: number, z1: number) {
	const y = 1.0
	for (const side of [1, -1]) {
		const sx = side * x
		b.box(0.52, 0.035, z0 - z1, base, sx, y, (z0 + z1) / 2, true)
		b.box(0.52, 0.035, 0.26, base, sx, y - 0.08, z0 + 0.1, true, 0, 0.66)
		b.box(0.52, 0.035, 0.26, base, sx, y - 0.08, z1 - 0.1, true, 0, -0.66)
	}
}

/**
 * The ZiS-6 lorry: frame, bonnet, cab and mudguards, the running boards, the stowage box and the spare wheel behind the
 * cab, the launcher's platform over the rear bogie and the two jacks at the tail.
 */
export function truckHull(b: TankBuilder, d: HullDims, base: THREE.Color, w: WheelLayout) {
	const s = d.shape
	const n = s.hullL / 2
	const fw = w.wheels[0]
	if (!fw) return
	const radiator = n - 0.35
	const bonnetBack = n - 1.45
	const cabFront = n - 1.67
	const cabRear = n - 2.75
	const tail = n - 5.4
	// Frame: two rails nose to tail, the front axle, the engine and gearbox under the bonnet and the cab
	for (const side of [1, -1]) b.box(0.1, 0.2, n - 0.1 - tail, C.steel, side * 0.42, 0.62, (n - 0.1 + tail) / 2)
	b.box(Math.abs(fw.x) * 2 - 0.3, 0.1, 0.12, C.steel, 0, fw.y, fw.z)
	b.box(0.58, 0.32, radiator - cabRear - 0.6, C.steel, 0, 0.6, (radiator + cabRear + 0.6) / 2)
	b.box(0.2, 0.08, 0.12, C.steel, 0, 0.66, n - 0.12) // the starting-handle bracket in front
	for (const side of [1, -1]) b.box(0.06, 0.18, 0.2, C.steel, side * 0.42, 0.58, n - 0.05)

	bonnet(b, base, radiator, bonnetBack, fw)
	cab(b, base, cabFront, cabRear, bonnetBack + 0.02)

	// Front mudguards round the wheels, running on as the running boards (their valance below) to behind the cab
	const board = 0.73
	const boardEnd = cabRear - 0.62
	for (const side of [1, -1]) {
		mudguard(b, base, side * 0.8, fw, board, boardEnd, 0.3)
		b.box(
			0.02,
			0.26,
			cabFront + 0.3 - boardEnd,
			base,
			side * 0.945,
			board - 0.15,
			(cabFront + 0.3 + boardEnd) / 2,
			true,
		)
	}

	// Behind the cab: the stowage box (its pressed X on the outer face) on the left, the spare wheel on the right
	const bz = cabRear - 0.2
	b.box(0.34, 0.6, 0.35, base, 0.53, 1.17, bz, true)
	b.box(0.1, 0.12, 0.3, C.steel, 0.47, 0.81, bz)
	const diag = Math.atan2(0.5, 0.27)
	for (const k of [1, -1]) b.box(0.012, 0.03, 0.56, base, 0.705, 1.17, bz, true, 0, k * diag)
	b.cyl(0.42, 0.42, 0.24, 10, C.rubber, -0.52, 1.15, cabRear - 0.43, false, 0, Math.PI / 2)
	b.cyl(0.25, 0.25, 0.26, 8, base, -0.52, 1.15, cabRear - 0.43, true, 0, Math.PI / 2)

	// The launcher's platform on its subframe over the rear bogie, the mudguards either side, the jacks at the tail
	const p0 = cabRear - 0.87
	b.box(1.16, 0.12, p0 - tail, C.steel, 0, 0.94, (p0 + tail) / 2)
	for (const side of [1, -1]) b.box(0.12, 0.16, p0 - tail, C.steel, side * 0.42, 0.8, (p0 + tail) / 2)
	const rear = w.wheels.filter((wh) => wh.side === 1).slice(1)
	const reach = (rear[0]?.r ?? 0.45) + 0.08
	const rz0 = Math.max(...rear.map((wh) => wh.z)) + reach
	const rz1 = Math.min(...rear.map((wh) => wh.z)) - reach
	rearMudguards(b, base, 0.85, rz0, rz1)
	for (const side of [1, -1]) {
		const x = side * 0.5
		b.box(0.1, 0.12, 0.24, C.steel, x, 0.82, tail - 0.08)
		b.cyl(0.045, 0.045, 0.66, 6, C.steel, x, 0.55, tail - 0.18)
		b.box(0.2, 0.03, 0.2, C.steel, x, 0.21, tail - 0.18)
	}
}
