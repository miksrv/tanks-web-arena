import * as THREE from 'three'
import type { OutlinePoint, ShapeDef, TurretLook } from '../../config'
import { C, hullDims, outlineEdgeAt, outlineTopAt, roofRun, scaleOutline, type TankBuilder } from './builder'
import { platedBody } from './platedTurret'
import { strut } from './truck'

/** Where the gun pivots, in the frame of the part that carries it. */
export interface GunMount {
	y: number
	z: number
}

const DEFAULT_OUTLINE: OutlinePoint[] = [
	[0, 0],
	[1, 0],
	[0.9, 1],
	[0.05, 1],
]
const DEFAULT_LOOK: TurretLook = { kind: 'welded', outline: DEFAULT_OUTLINE }

export const turretLook = (s: ShapeDef): TurretLook => s.turretLook ?? DEFAULT_LOOK

/**
 * BM-13 on the ZiS-6 (heights over the ground, z back from the nose, as in the drawing): the turntable on the
 * platform over the rear bogie, a girder down each side from the front cradle plates to the pivot near the tail, and
 * the pivot itself, low over the rear axle, the rails high above it.
 */
function katyushaMount(tb: TankBuilder, s: ShapeDef, base: THREE.Color): GunMount {
	const top = hullDims(s).top
	const deck = 1.0 - top
	// Along the lorry from its nose, whatever `tZ` (the middle of the launcher's hit box) is
	const hz = s.hullL / 2 - 5.07 - s.tZ
	const hy = 1.27 - top
	const fz = hz + 1.25
	tb.cyl(0.55, 0.55, 0.06, 12, C.steel, 0, deck + 0.03, s.hullL / 2 - 4.4 - s.tZ)
	tb.box(1.1, 0.1, 0.12, C.steel, 0, deck + 0.11, fz)
	for (const side of [1, -1]) {
		const x = side * 0.55
		tb.box(0.06, 0.12, fz - hz + 0.3, C.steel, x, deck + 0.12, (fz + hz) / 2)
		tb.cyl(0.24, 0.24, 0.05, 10, base, x, deck + 0.2, fz, true, 0, Math.PI / 2)
		tb.cyl(0.27, 0.27, 0.05, 10, base, x, hy, hz, true, 0, Math.PI / 2)
		strut(tb, 0.05, C.steel, x * 0.96, fz, deck + 0.38, hz + 0.1, hy + 0.05)
	}
	return { y: hy, z: hz }
}

/**
 * Rocket launcher: a pedestal the tubes pivot on, standing on the hull roof under it (lower than the top of a raised
 * cab ahead: Panzerwerfer 42), or the Katyusha's mount on its lorry.
 */
function launcherPedestal(tb: TankBuilder, s: ShapeDef, base: THREE.Color): GunMount {
	if (s.running.kind === 'truck') return katyushaMount(tb, s, base)
	const d = hullDims(s)
	const foot = outlineTopAt(d.outline, s.tZ) - d.top
	tb.box(s.tW * 0.5, 0.45, 0.6, C.steel, 0, foot + 0.225, 0)
	return { y: foot + 0.5, z: 0 }
}

/**
 * Roof fittings at height `roof`: the commander's cupola with its vision slits and lid, or a plain hatch (or the
 * T-34's twin hatches); periscopes and a ventilator toward the front edge `zFront` of a roof `rw` wide.
 */
function roofFittings(
	tb: TankBuilder,
	look: TurretLook,
	w: number,
	l: number,
	roof: number,
	z0: number,
	base: THREE.Color,
	rw: number,
	zFront: number,
) {
	if (look.twinHatches) {
		for (const x of [w * 0.2, -w * 0.2]) {
			tb.cyl(0.24, 0.26, 0.1, 10, base, x, roof + 0.05, z0 - l * 0.04, true)
			tb.box(0.16, 0.03, 0.04, C.steel, x, roof + 0.115, z0 - l * 0.04)
		}
	} else if (look.cupola) {
		const [cx, cz] = look.cupola
		const x = cx * w
		const z = z0 + cz * l
		tb.cyl(0.27, 0.31, 0.28, 8, base, x, roof + 0.12, z, true)
		tb.cyl(0.295, 0.305, 0.05, 8, C.window, x, roof + 0.17, z)
		tb.cyl(0.21, 0.23, 0.04, 8, base, x, roof + 0.28, z, true)
	}
	// A plain hatch: the only one, or the loader's beside a cupola
	if (!look.twinHatches && (!look.cupola || look.hatch)) {
		const [hx, hz] = look.hatch ?? [0.15, -0.15]
		const x = w * hx
		const z = z0 + l * hz
		const r = Math.min(0.25, rw * 0.33)
		tb.cyl(r, r, 0.07, 8, base, x, roof + 0.03, z, true)
		tb.box(0.16, 0.03, 0.04, C.steel, x, roof + 0.08, z)
		tb.box(0.22, 0.05, 0.06, C.steel, x, roof + 0.04, z - r)
	}
	// Periscopes either side near the front edge (not on a small roof), a ventilator between them, lifting eyes on
	// the roof edges.
	const pz = zFront - 0.28
	for (const side of [1, -1]) {
		const px = side * rw * 0.27
		if (rw > 0.85) {
			tb.box(0.16, 0.09, 0.12, base, px, roof + 0.045, pz, true)
			tb.box(0.12, 0.04, 0.02, C.window, px, roof + 0.06, pz + 0.065)
		}
		tb.box(0.05, 0.07, 0.14, C.steel, side * (rw / 2 - 0.1), roof + 0.03, z0 - l * 0.02)
	}
	// Ventilator domes in a row across the rear of the roof, or one between the periscopes
	const vents = look.vents ?? 0
	for (let i = 0; i < vents; i++) {
		const x = (i - (vents - 1) / 2) * 0.36
		tb.cyl(0.13, 0.17, 0.08, 8, base, x, roof + 0.04, z0 - l * 0.3, true)
	}
	if (!vents && rw > 1.2) tb.cyl(0.13, 0.16, 0.05, 8, base, 0, roof + 0.025, pz - 0.12, true)
}

/**
 * Radii (at the corners) of a round turret: `rMid` where the body ends and the `shoulder` band begins, `rTop` at the
 * roof. Only a sloped turret of 12 faces or more (cast) has a shoulder.
 */
export function castProfile(look: TurretLook, tw: number, th: number) {
	const roofW = look.roofW ?? 1
	const shoulder = (look.facets ?? 12) >= 12 && roofW < 1 ? th * 0.28 : 0
	const rTop = (tw / 2) * roofW
	const rMid = shoulder ? tw / 2 - ((tw / 2 - rTop) * (th - shoulder)) / th / 2 : rTop
	return { shoulder, rTop, rMid }
}

/**
 * The inside of an open round turret (Wirbelwind): its walls seen from within, a thin plate in from the outside, and
 * the floor; `r0` and `r1` the outer radii at the foot and the top, `stretch` the plan's length over its width.
 */
function openWalls(tb: TankBuilder, n: number, r0: number, r1: number, th: number, stretch: number, zc: number) {
	const at = new THREE.Matrix4().makeTranslation(0, th / 2, zc)
	const inner = new THREE.CylinderGeometry(r1 - 0.03, r0 - 0.03, th, n, 1, true)
	inner.rotateY(Math.PI / n)
	// Mirrored, so its faces look inward; their normals turned to match
	inner.scale(-1, 1, stretch)
	const nrm = inner.getAttribute('normal')
	for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i))
	tb.part(inner, C.interior, at, false)
	const floor = new THREE.CircleGeometry(r0 - 0.03, n)
	floor.rotateX(-Math.PI / 2)
	floor.rotateY(Math.PI / n)
	floor.scale(1, 1, stretch)
	tb.part(floor, C.interior, new THREE.Matrix4().makeTranslation(0, 0.12, zc), false)
}

/**
 * A cast or faceted round turret: a faceted cylinder stretched to the turret length (less the bustle), flat face
 * forward, open at the top over an open compartment; returns where its front and its roof's front edge are.
 */
function roundBody(tb: TankBuilder, s: ShapeDef, look: TurretLook, base: THREE.Color) {
	const { tW: tw, tL: tl, tH: th } = s
	const bustle = look.bustle ?? 0
	const n = look.facets ?? 12
	const bodyL = tl - bustle
	// A rounded cast turret (many faces, sloped sides) turns in more steeply toward the roof: a shoulder band
	// over the body instead of one straight cone, so it reads as cast steel rather than a can.
	const zc = bustle / 2
	const stretch = bodyL / tw / Math.cos(Math.PI / n)
	const { shoulder, rTop, rMid } = castProfile(look, tw, th)
	const band = (r0: number, r1: number, y0: number, y1: number) => {
		const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, n, 1, s.openTop)
		g.rotateY(Math.PI / n)
		g.scale(1, 1, stretch)
		tb.part(g, base, new THREE.Matrix4().makeTranslation(0, (y0 + y1) / 2, zc), true)
	}
	band(tw / 2, rMid, 0, th - shoulder)
	if (shoulder) band(rMid, rTop, th - shoulder, th)
	if (s.openTop) openWalls(tb, n, tw / 2, rTop, th, stretch, zc)
	if (look.pedestal) tb.cyl(tw * 0.22, tw * 0.3, look.pedestal, 10, C.steel, 0, -look.pedestal / 2, zc)
	if (bustle > 0) {
		tb.prism(
			[
				[-tl / 2, th * 0.3],
				[zc - bodyL * 0.2, th * 0.1],
				[zc - bodyL * 0.2, th * 0.92],
				[-tl / 2 + 0.05, th * 0.85],
			],
			tw * 0.62,
			tw * 0.56,
			base,
		)
	}
	return { front: zc + bodyL / 2 - 0.1, roofFront: zc + (bodyL / 2) * (look.roofW ?? 1) }
}

/** A big square door in the turret's rear plate with a ball-mounted machine gun beside it (KV-2), the plate at z. */
function rearDoor(tb: TankBuilder, tw: number, th: number, z: number, base: THREE.Color) {
	tb.box(tw * 0.48, th * 0.6, 0.06, base, 0, th * 0.58, z - 0.03, true)
	for (const y of [0.4, 0.76]) tb.box(0.1, 0.07, 0.1, C.steel, -tw * 0.25, th * y, z - 0.06)
	const mx = tw * 0.32
	tb.part(new THREE.SphereGeometry(0.11, 8, 6), base, new THREE.Matrix4().makeTranslation(mx, th * 0.72, z), true)
	tb.cyl(0.022, 0.022, 0.3, 5, C.steel, mx, th * 0.72, z - 0.2, false, Math.PI / 2)
}

/** A two-piece crew door in each sloped side plate, a little behind the middle, a vision flap in each half. */
function sideDoors(tb: TankBuilder, tw: number, th: number, roofW: number, base: THREE.Color) {
	const lean = Math.atan2((tw / 2) * (1 - roofW), th)
	const y = th * 0.45
	const x = (tw * (1 + (roofW - 1) * 0.45)) / 2 + 0.012
	for (const side of [1, -1])
		for (const k of [1, -1]) {
			const z = -0.2 + k * 0.15
			tb.box(0.025, th * 0.66, 0.28, base, side * x, y, z, true, 0, 0, side * lean)
			tb.box(0.02, 0.04, 0.14, C.window, side * (x + 0.012), y + th * 0.12, z, false, 0, 0, side * lean)
		}
}

/** The cast housing of the gun mount (`TurretLook.cheeks`): a half-round across the front plate (at z) round the trunnions. */
function mountCasting(b: TankBuilder, cheeks: number, tw: number, th: number, y: number, z: number, base: THREE.Color) {
	const r = Math.min(th * 0.42, 0.5)
	b.cyl(r, r, tw * cheeks, 10, base, 0, y, z - r * 0.3, true, 0, Math.PI / 2)
}

/** Rotating turret: welded from plates or a cast / faceted round one; cupola, stowage bin, Schürzen. */
function turret(tb: TankBuilder, s: ShapeDef, base: THREE.Color): GunMount {
	const { tW: tw, tL: tl, tH: th } = s
	const look = turretLook(s)
	const roofW = look.roofW ?? 1
	const mountY = th * (look.mountY ?? 0.5)
	let front: number
	let roofFront: number
	if (look.kind === 'round') ({ front, roofFront } = roundBody(tb, s, look, base))
	else if (look.kind === 'plated') ({ front, roofFront } = platedBody(tb, s, look, base))
	else {
		const o = scaleOutline(look.outline ?? DEFAULT_OUTLINE, tl, th)
		// A turret narrowing in plan toward its front plate (T-70) closes in ahead of `plan[0]`
		const taper = look.plan && { z: (look.plan[0] - 0.5) * tl, k: look.plan[1], kRear: look.plan[2] }
		tb.prism(o, tw, tw * roofW, base, 0, undefined, true, taper)
		if (look.rearDoor) rearDoor(tb, tw, th, outlineEdgeAt(o, th * 0.6, -1), base)
		front = outlineEdgeAt(o, mountY, 1)
		roofFront = roofRun(o)[1]
		// Vision slits in the side plates: on their straight part, or on the front faces of a turret widest across
		// the middle, turned as they are
		const lean = Math.atan2((tw / 2) * (1 - roofW), th)
		const y = th * 0.7
		const x = (tw * (1 + (roofW - 1) * 0.7)) / 2 + 0.006
		let sz = Math.min(tl * 0.2, (taper?.z ?? tl) - 0.15)
		let k = 1
		let yaw = 0
		if (taper?.kRear) {
			const zf = outlineEdgeAt(o, y, 1)
			sz = taper.z + (zf - taper.z) * 0.4
			k = 1 + (taper.k - 1) * 0.4
			yaw = Math.atan2(x * (1 - taper.k), zf - taper.z)
		}
		for (const side of [1, -1])
			tb.box(0.02, 0.05, 0.24, C.window, side * x * k, y, sz, false, -side * yaw, 0, side * lean)
		if (look.cheeks) mountCasting(tb, look.cheeks, tw, th, mountY, front, base)
	}
	if (!s.openTop) roofFittings(tb, look, tw, tl, th, 0, base, tw * roofW, roofFront)
	if (look.sideDoors) sideDoors(tb, tw, th, roofW, base)
	if (look.stowage) stowageBin(tb, look, tw, tl, th, base)
	if (look.smoke) smokeDischargers(tb, look, tw, tl, th)
	if (look.skirts) turretSkirts(tb, look, tw, tl, th, base)
	if (look.sideTracks) {
		for (const side of [1, -1]) {
			// Spare links hung on the turret sides: a few links one above the other in each bunch
			for (const z of [0.15, -0.45])
				for (let i = 0; i < 3; i++)
					tb.box(0.06, 0.1, 0.55, C.track, side * (tw / 2 + 0.03), th * 0.42 + i * 0.12, z)
		}
		tb.spot('links', 'side', -0.15, th * 0.42 + 0.12, 1.15, 0.34)
	}
	return { y: mountY, z: front - 0.05 }
}

/**
 * Stowage bin on the turret rear: a short box half the turret high, or (a number: its length) a long bin as wide as
 * the rear allows and three quarters of the turret high, its lid flush with the roof (Pz. IV, Tiger); behind a
 * round turret, curved round its rear.
 */
function stowageBin(tb: TankBuilder, look: TurretLook, tw: number, tl: number, th: number, base: THREE.Color) {
	if (typeof look.stowage !== 'number') {
		tb.box(tw * 0.72, th * 0.5, 0.45, base, 0, th * 0.5, -tl / 2 - 0.18, true)
		tb.box(tw * 0.75, 0.03, 0.48, base, 0, th * 0.75 + 0.015, -tl / 2 - 0.18, true)
		return
	}
	const sl = look.stowage
	const w = Math.min(tw * 0.76, 1.4)
	const h = th * 0.75
	const back = -tl / 2 + 0.045
	if (look.kind === 'round') {
		// Curved round the turret's rear in plan, reaching in under it so no gap shows at its ends
		tb.part(
			curvedBin(w, back + 0.3, back - sl, h),
			base,
			new THREE.Matrix4().makeTranslation(0, th - 0.01 - h, 0),
			true,
		)
		tb.part(
			curvedBin(w + 0.03, back + 0.3, back - sl - 0.015, 0.03),
			base,
			new THREE.Matrix4().makeTranslation(0, th - 0.025, 0),
			true,
		)
		return
	}
	const z = back - sl / 2
	tb.box(w, h, sl, base, 0, th - 0.01 - h / 2, z, true)
	tb.box(w + 0.03, 0.03, sl + 0.03, base, 0, th - 0.01, z, true)
}

/**
 * A bin `w` wide and `h` high from y 0, curved in plan: straight across at `front`, its rear an arc out to `rear` in
 * the middle and coming in by a fifth of its depth at the ends.
 */
function curvedBin(w: number, front: number, rear: number, h: number): THREE.BufferGeometry {
	const depth = front - rear
	const end = 0.8
	const d = (depth * 0.2) / (1 - Math.cos(end))
	const zc = rear + d
	const shape = new THREE.Shape()
	shape.moveTo(-w / 2, -front)
	const n = 8
	for (let i = 0; i <= n; i++) {
		const a = -end + (2 * end * i) / n
		// Shape y is -z: the extrusion is turned to stand up below
		shape.lineTo(((w / 2) * Math.sin(a)) / Math.sin(end), -(zc - d * Math.cos(a)))
	}
	shape.lineTo(w / 2, -front)
	const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
	g.rotateX(-Math.PI / 2)
	return g
}

/**
 * Smoke dischargers (`TurretLook.smoke`, Tiger): three tubes on a bracket out from each front corner of the turret,
 * pointing up, forward and out.
 */
function smokeDischargers(tb: TankBuilder, look: TurretLook, tw: number, tl: number, th: number) {
	const z = tl * 0.28
	// The turret's half-width there: a round one closes in toward its face
	const half = look.kind === 'round' ? (tw / 2) * Math.sqrt(Math.max(0, 1 - (z / (tl / 2)) ** 2)) : tw / 2
	const y = th * 0.72
	for (const side of [1, -1]) {
		const x = side * (half + 0.12)
		tb.box(0.2, 0.05, 0.3, C.steel, side * (half + 0.05), y - 0.08, z)
		for (const dz of [-0.11, 0, 0.11])
			tb.cyl(0.045, 0.045, 0.22, 6, C.steel, x, y, z + dz, false, 0.8, -side * 0.45)
	}
}

/**
 * Schürzen round a turret (Pz. IV H): side plates well off the turret from its nose to behind the stowage bin, bevelled
 * in toward the front corners, a rear plate across, hung on brackets from the roof edge; from low on the turret to a
 * hair over its roof.
 */
function turretSkirts(tb: TankBuilder, look: TurretLook, tw: number, tl: number, th: number, base: THREE.Color) {
	const sl = typeof look.stowage === 'number' ? look.stowage : look.stowage ? 0.45 : 0
	const x = tw / 2 + 0.33
	const front = tl / 2 - 0.3
	const rear = -tl / 2 - sl - 0.2
	const h = th * 0.9
	const y = th * 0.6
	for (const side of [1, -1]) {
		tb.box(0.035, h, front - rear, base, side * x, y, (front + rear) / 2, true)
		// The bevelled front piece in toward the turret's front corner
		const dx = 0.26
		const dz = 0.32
		tb.box(
			0.035,
			h,
			Math.hypot(dx, dz),
			base,
			side * (x - dx / 2),
			y,
			front + dz / 2,
			true,
			-side * Math.atan2(dx, dz),
		)
		const inner = (tw / 2) * (1 - (1 - (look.roofW ?? 1)) * 0.85)
		for (const z of [front - 0.2, (front + rear) / 2, rear + 0.2])
			tb.box(x - inner, 0.04, 0.05, C.steel, (side * (x + inner)) / 2, th * 0.85, z)
	}
	tb.box(x * 2 + 0.035, h, 0.035, base, 0, y, rear, true)
}

/**
 * A low open bay behind a casemate (`TurretLook.rearBay`, Marder III): side plates leaning in as the casemate's do and
 * closing in toward the rear corners, the rear plate leaning back; no roof or floor, and open in front: one compartment
 * with the casemate, whose own rear plates are left out.
 */
function rearBay(b: TankBuilder, s: ShapeDef, bay: { len: number; h: number }, top: number, base: THREE.Color) {
	const front = s.tZ - s.tL / 2 - 0.01
	const rear = front - bay.len
	const roofW = turretLook(s).roofW ?? 1
	const wTop = s.tW * (1 - ((1 - roofW) * bay.h) / s.tH)
	const o: [number, number][] = [
		[rear + 0.08, top],
		[front, top],
		[front, top + bay.h],
		[rear, top + bay.h],
	]
	b.prism(o, s.tW, wTop, base, 0, C.interior, true, { z: front - bay.len * 0.45, k: 1, kRear: 0.7 }, front - 0.005)
}

/**
 * Casemate on the hull roof (`top`): the superstructure plates, closed or an open fighting compartment, built into the
 * hull since it does not turn. Returns the gun pivot in hull coordinates.
 */
export function buildCasemate(b: TankBuilder, s: ShapeDef, top: number, base: THREE.Color): GunMount {
	const { tW: tw, tL: tl, tH: th } = s
	const look = turretLook(s)
	const scaled = scaleOutline(look.outline ?? DEFAULT_OUTLINE, tl, th, s.tZ, top)
	// Down to the fender line: the foot of the outline lowered there
	const foot = look.toFenders ? hullDims(s).y0 + 0.02 : top
	const o = scaled.map(([z, y]): [number, number] => [z, y < top + 1e-6 ? foot : y])
	const taper = look.plan && { z: s.tZ + (look.plan[0] - 0.5) * tl, k: look.plan[1] }
	// An open casemate running back into a bay has no rear plates: everything behind the middle of the roof's run
	const openBehind = s.openTop && look.rearBay ? (roofRun(o)[0] + roofRun(o)[1]) / 2 : undefined
	b.prism(o, tw, tw * (look.roofW ?? 1), base, 0, s.openTop ? C.interior : undefined, true, taper, openBehind)
	if (!s.openTop) roofFittings(b, look, tw, tl, top + th, s.tZ, base, tw * (look.roofW ?? 1), roofRun(o)[1])
	if (look.rearBay) rearBay(b, s, look.rearBay, top, base)
	const y = top + th * (look.mountY ?? 0.55)
	const z = outlineEdgeAt(o, y, 1) - (s.openTop ? 0.25 : 0.05)
	if (look.housing) gunHousing(b, look.housing, s, top, { y, z }, base)
	if (look.cheeks) mountCasting(b, look.cheeks, tw, th, y, outlineEdgeAt(o, y, 1), base)
	if (look.mountPlate) {
		// Laid on the front plate as it leans at the trunnions
		const lean = Math.atan2(outlineEdgeAt(o, y - 0.05, 1) - outlineEdgeAt(o, y + 0.05, 1), 0.1)
		const fz = outlineEdgeAt(o, y, 1)
		const { w, h } = look.mountPlate
		b.box(tw * w, h, 0.07, base, 0, y + Math.sin(lean) * 0.035, fz + Math.cos(lean) * 0.035, true, 0, -lean)
	}
	if (look.sponson && look.cupola) {
		// A cone hanging from the roof edge under the cupola, half out of the side plate
		const hc = th * 0.95
		b.cyl(0.36, 0.05, hc, 10, base, look.cupola[0] * tw, top + th - hc / 2, s.tZ + look.cupola[1] * tl, true)
	}
	return { y, z }
}

/**
 * The fixed housing over the gun (`TurretLook.housing`): from the hull roof to the casemate roof, flat on top back
 * inside the casemate and rounded down to its face, which stands `len` forward of the trunnions.
 */
function gunHousing(
	b: TankBuilder,
	h: NonNullable<TurretLook['housing']>,
	s: ShapeDef,
	top: number,
	mount: GunMount,
	base: THREE.Color,
) {
	const roof = top + s.tH
	const back = mount.z - 0.4
	const zc = mount.z + h.len * 0.3
	const rz = h.len * 0.7
	const yc = mount.y - 0.1
	const ry = roof - yc
	// A squared-off quarter round from the face up to the roof
	const arc: [number, number][] = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
		const a = (t * Math.PI) / 2
		return [zc + rz * Math.cos(a) ** 0.6, yc + ry * Math.sin(a) ** 0.6]
	})
	const w = s.tW * h.w
	b.prism([[back, top], [zc + rz * 0.95, top], ...arc, [back, roof]], w, w * 0.9, base)
}

/** The turret or launcher pedestal (in the turret frame); returns where the gun is mounted. */
export function buildTurret(tb: TankBuilder, s: ShapeDef, base: THREE.Color): GunMount {
	return s.launcher ? launcherPedestal(tb, s, base) : turret(tb, s, base)
}
