import type * as THREE from 'three'
import type { HullLook } from '../../config'
import { C, deckRear, outlineEdgeAt, outlineTopAt, plateAt, roofRun, type HullDims, type TankBuilder } from './builder'
import type { TrackRun } from './wheels'

// Fittings of the small GAZ tanks (T-60, T-70): the driver's cab, the engine beside the turret and its exhaust.

/**
 * The deck of an engine beside the turret (`HullLook.sideEngine`, T-60, T-70): the engine hatch or an intake grille
 * along the turret on that side, the radiator behind it in a raised frame with its slats (laid along a deck that
 * slopes down to the tail), two round hatches across from it, a filler cap.
 */
export function sideEngineDeck(b: TankBuilder, base: THREE.Color, d: HullDims, w: number) {
	const s = d.shape
	const eng = s.hullLook.sideEngine
	if (!eng) return
	const side = eng.side
	const top = d.top
	const tRear = s.tZ - s.tL / 2
	const at = (z: number) => outlineTopAt(d.outline, z)
	const tilt = (z: number) => -Math.atan((at(z + 0.05) - at(z - 0.05)) / 0.1)
	// The engine lies along that side of the roof, beside the turret and on to the tail
	const rear = Math.min(...d.outline.map(([z]) => z))
	const frontEnd = s.tZ + s.tL * 0.6
	b.spot('deck', 'top', side * w * 0.3, (rear + frontEnd) / 2, w * 0.4, frontEnd - rear)
	if (eng.louvres) {
		// A long intake between the turret and the hull edge: a raised frame, the mesh and the slats across it
		const gw = w * 0.3
		const gx = side * (w / 2 - gw / 2 - 0.03)
		const gl = s.tL * 1.2
		b.box(gw, 0.06, gl, base, gx, top + 0.03, s.tZ, true)
		b.box(gw * 0.88, 0.02, gl * 0.94, C.grille, gx, top + 0.065, s.tZ)
		const n = Math.round(gl / 0.09)
		for (let i = 0; i < n; i++)
			b.box(gw * 0.9, 0.035, 0.045, base, gx, top + 0.075, s.tZ + ((i + 0.5) / n - 0.5) * gl, true)
	} else {
		// Engine hatch: a long plate between the turret and the hull edge, a stiffening rib down its middle
		const hx = side * (w / 2 - w * 0.13)
		b.box(w * 0.17, 0.035, s.tL * 0.95, base, hx, top + 0.017, s.tZ, true)
		b.box(0.03, 0.03, s.tL * 0.85, base, hx, top + 0.045, s.tZ, true)
	}
	// Radiator: from the tail of the deck (down its slope, if it slopes) toward the turret, half the deck wide
	const r0 = outlineEdgeAt(d.outline, d.y0 + d.sideH * 0.55, -1) + 0.1
	const r1 = Math.min(tRear - 0.15, r0 + s.hullL * 0.2)
	const rl = r1 - r0
	const rw = w * 0.48
	const rx = side * (w / 2 - rw / 2 - 0.03)
	const n = Math.max(3, Math.round(rl / 0.12))
	for (let i = 0; i < n; i++) {
		// In short lengths, each lying on the deck where it is
		const z = r0 + ((i + 0.5) / n) * rl
		const y = at(z)
		b.box(rw, 0.08, rl / n + 0.01, base, rx, y + 0.04, z, true, 0, tilt(z))
		b.box(rw * 0.9, 0.02, rl / n, C.grille, rx, y + 0.085, z, false, 0, tilt(z))
		b.box(rw * 0.9, 0.04, 0.03, base, rx, y + 0.09, z, true, 0, tilt(z))
	}
	// Round hatches over the transmission on the other side, a filler cap behind the turret
	const hz = (r0 + r1) / 2
	for (const k of [0.22, 0.62]) {
		b.cyl(0.12, 0.13, 0.04, 10, base, -side * w * k * 0.6, at(hz) + 0.02, hz, true, tilt(hz))
		b.box(0.1, 0.02, 0.03, C.steel, -side * w * k * 0.6, at(hz) + 0.05, hz, false, 0, tilt(hz))
	}
	b.cyl(0.06, 0.06, 0.05, 8, C.steel, -side * w * 0.25, top + 0.025, tRear - 0.12)
}

/**
 * The driver's cab on the glacis (`HullLook.cab`, T-60): a low box out of the upper front plate with its sides leaning
 * in, the vision port in its front plate and the driver's hatch on top.
 */
export function driverCab(b: TankBuilder, base: THREE.Color, d: HullDims, cab: NonNullable<HullLook['cab']>) {
	const W = d.shape.hullW
	const [, roofF] = roofRun(d.outline)
	const { y0, top } = d
	const front = roofF + cab.len
	const lean = (top - y0) * 0.25
	const w = W * cab.w
	b.prism(
		[
			[roofF - 0.05, y0],
			[front, y0],
			[front - lean, top],
			[roofF - 0.05, top],
		],
		w,
		w * 0.82,
		base,
	)
	// Vision port: an armoured block with the slit, on the front plate
	const a = Math.atan2(lean, top - y0)
	const py = y0 + (top - y0) * 0.55
	const pz = front - lean * 0.55 + 0.03
	b.box(0.26, 0.13, 0.05, base, 0, py, pz, true, 0, -a)
	b.spot('visor', 'front', 0, py, 0.26, 0.13)
	b.box(0.18, 0.025, 0.02, C.window, 0, py + 0.01, pz + 0.03, false, 0, -a)
	// The driver's hatch on the cab roof, its hinge toward the turret
	const hl = Math.min(0.42, cab.len * 0.7)
	b.box(w * 0.55, 0.03, hl, base, 0, top + 0.015, front - lean - hl / 2 - 0.04, true)
	b.box(0.05, 0.03, 0.08, C.steel, 0, top + 0.035, front - lean - hl - 0.02)
}

/** The exhaust of an engine beside the turret: a muffler across the rear plate or along the fender of that side. */
export function sideEngineExhaust(b: TankBuilder, d: HullDims, rear: ReturnType<typeof plateAt>) {
	const eng = d.shape.hullLook.sideEngine
	if (!eng) return
	const W = d.shape.hullW
	if (eng.muffler === 'fender') {
		// A muffler lying along the fender at the tail of the engine side, its pipe turned out to the rear
		const mx = eng.side * (W / 2 - d.trackW / 2)
		const my = d.y0 + 0.14
		const mz = rear.z + 0.15
		b.cyl(0.09, 0.09, 0.42, 8, C.steel, mx, my, mz, false, Math.PI / 2)
		for (const dz of [-0.13, 0.13]) b.box(0.2, 0.05, 0.04, C.steel, mx, my - 0.07, mz + dz)
		b.cyl(0.03, 0.03, 0.25, 6, C.steel, mx + eng.side * 0.05, my + 0.02, mz - 0.32, false, Math.PI / 2)
	} else {
		// The exhaust from the radiator's edge down the rear plate into a muffler lying across the engine side
		const side = eng.side
		const mx = side * W * 0.3
		const my = d.y0 - 0.05
		const mz = rear.z - 0.16
		b.cyl(0.1, 0.1, W * 0.3, 8, C.steel, mx, my, mz, false, 0, Math.PI / 2)
		for (const end of [1, -1]) b.box(0.03, 0.22, 0.05, C.steel, mx + end * W * 0.11, my, mz + 0.04)
		const px = side * W * 0.1
		const py0 = my + 0.02
		const py1 = d.top + 0.06
		b.cyl(0.035, 0.035, py1 - py0, 6, C.steel, px, (py0 + py1) / 2, rear.z - 0.07)
		const run = deckRear(d.outline) + 0.08 - (rear.z - 0.1)
		b.cyl(0.035, 0.035, run, 6, C.steel, px, py1, rear.z - 0.1 + run / 2, false, Math.PI / 2)
	}
}

/**
 * Stowage bins with pressed X's hung on the left side of the superstructure over the fender (`HullLook.fenderBoxes`,
 * Luchs): standing on the fender at `fy` from beside the turret backward, out to its edge.
 */
export function fenderBoxes(b: TankBuilder, base: THREE.Color, d: HullDims, n: number, fy: number) {
	const s = d.shape
	const W = s.hullW
	const inner = (W * (s.hullLook.baseW ?? 1)) / 2 + 0.01
	const bw = W / 2 + 0.03 - inner
	const bx = inner + bw / 2
	const len = 0.6
	const h = Math.min(0.36, d.top - fy - 0.04)
	const y = fy + 0.025 + h / 2
	const diag = Math.atan2(h - 0.08, len - 0.1)
	const dl = Math.hypot(h - 0.08, len - 0.1)
	for (let i = 0; i < n; i++) {
		const z = s.tZ + 0.3 - (i + 0.5) * (len + 0.03)
		b.box(bw, h, len, base, bx, y, z, true)
		for (const k of [1, -1]) b.box(0.03, 0.04, dl, base, bx + bw / 2 + 0.012, y, z, true, 0, k * diag)
	}
}

/** A plate `w` wide from (z0, y0) to (z1, y1), centred at x. */
function slab(b: TankBuilder, base: THREE.Color, x: number, w: number, z0: number, y0: number, z1: number, y1: number) {
	const len = Math.hypot(z1 - z0, y1 - y0)
	b.box(w, 0.04, len, base, x, (y0 + y1) / 2, (z0 + z1) / 2, true, 0, Math.atan2(-(y1 - y0), z1 - z0))
}

/**
 * A thin fender raised to `fy` over the track (`HullLook.raisedFenders`, Luchs), `fw` wide at fx: level from over the
 * sprocket back to the idler, sloping down to the track's top at the nose and well past the idler at the tail.
 */
export function raisedFender(b: TankBuilder, base: THREE.Color, t: TrackRun, fx: number, fw: number, fy: number) {
	const zf = t.front.z + 0.2
	const zr = t.rear.z
	b.box(fw, 0.04, zf - zr, base, fx, fy, (zf + zr) / 2, true)
	slab(b, base, fx, fw, zf, fy, t.front.z + t.front.r + 0.08, t.top + 0.03)
	slab(b, base, fx, fw, zr, fy, t.rear.z - t.rear.r - 0.35, t.top - 0.05)
}

/** Spare road wheels lying in stacks of two on the left fender at `fy`, x over the track (`HullLook.spareWheels`). */
export function spareWheels(b: TankBuilder, base: THREE.Color, d: HullDims, fy: number, x: number, zs: number[]) {
	const r = d.shape.running.wheelR
	for (const z of zs)
		for (let i = 0; i < 2; i++) {
			const y = fy + 0.08 + i * 0.13
			b.cyl(r, r, 0.11, 12, C.rubber, x, y, z)
			b.cyl(r * 0.7, r * 0.7, 0.12, 10, base, x, y, z, true)
		}
}

/**
 * Tall Schürzen (`HullLook.skirts: 'tall'`, Pz. IV H) on `side`: five plates from just over the road wheels up past the
 * hull roof, its top edge dropping a little toward the nose, the rear plate's foot rising toward the idler, the front
 * one's cut along the track's climb to the sprocket and its upper corner bevelled; hung on a rail carried by brackets
 * from the superstructure side.
 */
export function tallSkirts(b: TankBuilder, base: THREE.Color, d: HullDims, side: number) {
	const s = d.shape
	const L = s.hullL
	const W = s.hullW
	const lo = s.running.wheelR * 2 + 0.08
	const z0 = -L / 2 + L * 0.055
	const z1 = L / 2 - L * 0.017
	const top = (z: number) => d.top + 0.07 - ((z - z0) / (z1 - z0)) * 0.09
	const plates = 5
	const pl = (z1 - z0) / plates
	const x = side * (W / 2 + 0.15)
	for (let i = 0; i < plates; i++) {
		const za = z0 + i * pl + 0.015
		const zb = za + pl - 0.03
		const outline: [number, number][] =
			i === 0
				? [
						[za, lo + 0.21],
						[zb, lo],
						[zb, top(zb)],
						[za, top(za)],
					]
				: i === plates - 1
					? [
							[za, lo],
							[zb - 0.4, lo],
							[zb, lo + 0.45],
							[zb, top(zb) - 0.42],
							[zb - 0.36, top(zb - 0.36)],
							[za, top(za)],
						]
					: [
							[za, lo],
							[zb, lo],
							[zb, top(zb)],
							[za, top(za)],
						]
		b.prism(outline, 0.035, 0.035, base, x)
	}
	// The rail behind the plates' top edge and its brackets out from the superstructure side
	const rail = top((z0 + z1) / 2) - 0.08
	const inner = (W * (s.hullLook.roofW ?? 1)) / 2
	const out = W / 2 + 0.12
	// From the rear plate's end to short of the front plate's bevelled corner, so it stays behind the plates
	const r0 = z0 + 0.1
	const r1 = z1 - 0.4
	b.box(0.04, 0.05, r1 - r0, C.steel, side * out, rail, (r0 + r1) / 2)
	for (let i = 1; i < plates; i++)
		b.box(out - inner, 0.04, 0.05, C.steel, (side * (out + inner)) / 2, rail, z0 + i * pl)
}

/**
 * Spare track links on the left side plate (`HullLook.sideLinks`, Panther): two rows from its rear end forward over
 * `len` m, lying on the plate as it leans in.
 */
export function sideLinks(b: TankBuilder, d: HullDims, len: number) {
	const s = d.shape
	const W = s.hullW
	const inset = (W / 2) * (1 - (s.hullLook.roofW ?? 1))
	const lean = Math.atan2(inset, d.sideH)
	const xAt = (y: number) => W / 2 - ((y - d.y0) / d.sideH) * inset + 0.03
	const rear = -s.hullL / 2 + 0.25
	const n = Math.max(1, Math.round(len / 0.28))
	const pitch = len / n
	for (const y of [d.top - 0.12, d.top - 0.28])
		for (let i = 0; i < n; i++)
			b.box(0.05, 0.14, pitch - 0.04, C.track, xAt(y), y, rear + (i + 0.5) * pitch, false, 0, 0, lean)
	b.spot('links', 'side', rear + len / 2, d.top - 0.2, len, 0.3, 1)
}

/**
 * Two upright exhaust pipes on the rear plate (`HullLook.exhaustPipes`, Panther), a silencer at the foot of each,
 * standing off the plate and rising past the deck; or their tall armoured covers (Tiger).
 */
export function exhaustPipes(b: TankBuilder, base: THREE.Color, d: HullDims) {
	const W = d.shape.hullW
	const y0 = d.y0 + 0.05
	const y1 = d.top + 0.14
	const z = Math.min(plateAt(d.outline, y0, -1).z, plateAt(d.outline, d.top - 0.02, -1).z) - 0.14
	if (d.shape.hullLook.exhaustPipes === 'covered') {
		// Tiger: two tall armoured covers side by side, from low on the plate to over the deck, the pipes' mouths on top
		const c0 = d.y0 - 0.1
		const c1 = d.top + 0.2
		for (const x of [-0.28, 0.28]) {
			b.box(0.46, c1 - c0, 0.32, base, x, (c0 + c1) / 2, z - 0.04, true)
			b.cyl(0.08, 0.08, 0.08, 8, C.track, x, c1 + 0.03, z - 0.04)
		}
		return
	}
	for (const x of [-W * 0.12, W * 0.12]) {
		b.cyl(0.06, 0.06, y1 - y0, 8, C.steel, x, (y0 + y1) / 2, z)
		b.cyl(0.13, 0.13, 0.32, 10, C.steel, x, y0 + 0.2, z)
		b.box(0.06, 0.06, 0.14, C.steel, x, d.y0 + 0.5, z + 0.07)
	}
	b.box(W * 0.24 + 0.1, 0.07, 0.07, C.steel, 0, y0, z)
}

/** The part of a side outline above (`keep` 1) or below (-1) the height y: the polygon clipped along it. */
function clipAt(o: [number, number][], y: number, keep: 1 | -1): [number, number][] {
	const out: [number, number][] = []
	const inside = (p: [number, number]) => keep * (p[1] - y) >= 0
	o.forEach((a, i) => {
		const b = o[(i + 1) % o.length]
		if (inside(a)) out.push(a)
		if (inside(a) !== inside(b)) out.push([a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y])
	})
	return out
}

/**
 * The upper hull from its side outline: its sides leaning in from `baseW` at the fender line to `roofW` at the roof,
 * narrowing in plan toward the nose (`HullLook.plan`), or six-sided seen from the front (`HullLook.waist`): two
 * prisms, below and above the waist. Returns how far the side plates lean and the half width at a height.
 */
export function upperHull(b: TankBuilder, d: HullDims, baseW: number, roofW: number, base: THREE.Color) {
	const s = d.shape
	const { y0, sideH, outline } = d
	const plan = s.hullLook.plan
	const taper = plan && { z: (plan[0] - 0.5) * s.hullL, k: plan[1] }
	const waist = s.hullLook.waist
	if (!waist) {
		b.prism(outline, baseW, roofW, base, 0, undefined, true, taper)
		return {
			sideLean: Math.atan2((baseW - roofW) / 2, sideH),
			halfAt: (y: number) => (baseW + ((roofW - baseW) * (y - y0)) / sideH) / 2,
		}
	}
	const wy = y0 + sideH * waist.y
	const ww = s.hullW * waist.w
	b.prism(clipAt(outline, wy, -1), baseW, ww, base, 0, undefined, true, taper)
	b.prism(clipAt(outline, wy, 1), ww, roofW, base, 0, undefined, true, taper)
	return {
		sideLean: Math.atan2((ww - roofW) / 2, y0 + sideH - wy),
		halfAt: (y: number) =>
			(y < wy
				? baseW + ((ww - baseW) * (y - y0)) / (wy - y0)
				: ww + ((roofW - ww) * (y - wy)) / (y0 + sideH - wy)) / 2,
	}
}

/**
 * Vision ports of a raised driver's cab (`HullLook.visors`, Panzerwerfer 42): two visors side by side in the plate that
 * rises to the front edge of the roof, and one in each side plate just under the roof behind it.
 */
export function cabVisors(b: TankBuilder, d: HullDims, halfAt: (y: number) => number, sideLean: number) {
	const o = d.outline
	const [, zf] = roofRun(o)
	const i = o.findIndex(([z, y]) => Math.abs(z - zf) < 1e-6 && y > d.top - 1e-6)
	// The plate's foot: the neighbouring corner further forward
	const [za, ya] = o[(i + 1) % o.length]
	const [zb, yb] = o[(i + o.length - 1) % o.length]
	const [zl, yl] = za > zb ? [za, ya] : [zb, yb]
	const zm = (zf + zl) / 2
	const ym = (d.top + yl) / 2
	const lean = Math.atan2(zl - zf, d.top - yl)
	const yv = d.top - 0.17
	for (const side of [-1, 1]) {
		b.box(0.42, 0.09, 0.04, C.track, side * halfAt(ym) * 0.42, ym + 0.02, zm + 0.02, false, 0, lean)
		b.box(0.04, 0.08, 0.36, C.track, side * (halfAt(yv) + 0.005), yv, zf - 0.32, false, 0, 0, side * sideLean)
	}
}

/** A rolled tarpaulin on the right fender toward the rear (`HullLook.tarp`, T-28), lashed down with two straps. */
export function fenderTarp(b: TankBuilder, d: HullDims) {
	const s = d.shape
	const x = -(s.hullW / 2 - d.trackW / 2)
	const r = Math.min(0.17, d.trackW * 0.42)
	const len = Math.min(1.8, s.hullL * 0.25)
	const z = -s.hullL / 2 + len / 2 + 0.35
	const y = d.y0 + 0.05 + r
	b.cyl(r, r, len, 8, C.canvas, x, y, z, false, Math.PI / 2)
	for (const dz of [-0.3, 0.3]) b.cyl(r + 0.012, r + 0.012, 0.05, 8, C.steel, x, y, z + dz * len, false, Math.PI / 2)
}
