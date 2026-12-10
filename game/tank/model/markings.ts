import * as THREE from 'three'
import { BALKENKREUZ, RED_STAR, TANK_VIEW, type Nation } from '../../config'
import { AXIS_Y, AXIS_Z, UNIT_SCALE } from '../../core/math'
import { C, type HullDims, type TankBuilder } from './builder'
import { castProfile, turretLook } from './turret'

const STAR_EDGE = new THREE.Color(RED_STAR.edge)

function polygon(pts: [number, number][]): THREE.ShapeGeometry {
	return new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))))
}

export function star(r: number): THREE.ShapeGeometry {
	const pts: [number, number][] = []
	for (let i = 0; i < 10; i++) {
		const a = (i / 10) * Math.PI * 2 + Math.PI / 2
		const rr = i % 2 ? r * 0.42 : r
		pts.push([Math.cos(a) * rr, Math.sin(a) * rr])
	}
	return polygon(pts)
}

/** A plus-shaped cross with arms `a` long (from the centre) and `t` thick. */
export function cross(a: number, t: number): THREE.ShapeGeometry {
	return polygon([
		[t, t],
		[a, t],
		[a, -t],
		[t, -t],
		[t, -a],
		[-t, -a],
		[-t, -t],
		[-a, -t],
		[-a, t],
		[-t, t],
		[-t, a],
		[t, a],
	])
}

/**
 * The Balkenkreuz with arms `a` long (from the centre), in its three layers from the bottom: the black edge, the white
 * band, the black core (`BALKENKREUZ`), each to be laid a little above the one before.
 */
export function balkenkreuz(a: number): { geometry: THREE.ShapeGeometry; white: boolean }[] {
	const { edge, rim, core } = BALKENKREUZ
	return [
		{ geometry: cross(a, a * edge), white: false },
		{ geometry: cross(a, a * rim), white: true },
		{ geometry: cross(a, a * core), white: false },
	]
}

/**
 * Balkenkreuz (Germany) or red star outlined in yellow (USSR) on a side plate facing `side` (±1 along x) that leans in toward the roof
 * by `lean` radians, sized to the plate's height `h`.
 */
function mark(host: TankBuilder, nation: Nation, h: number, x: number, y: number, z: number, side: number, lean = 0) {
	const { share, min, max } = TANK_VIEW.marking
	const r = Math.min(max, Math.max(min, h * share))
	const q = new THREE.Quaternion().setFromAxisAngle(AXIS_Z, side * lean)
	q.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_Y, (side * Math.PI) / 2))
	const at = (out: number) =>
		new THREE.Matrix4().compose(
			new THREE.Vector3(x + side * out * Math.cos(lean), y + out * Math.sin(lean), z),
			q,
			UNIT_SCALE,
		)
	if (nation === 'germany')
		balkenkreuz(r).forEach((l, i) => host.part(l.geometry, l.white ? C.white : C.track, at(i * 0.003)))
	else {
		// The outline is a larger star under the red one: every edge of a star is as far from its centre
		host.part(star(r), STAR_EDGE, at(0))
		host.part(star(r * RED_STAR.core), C.red, at(0.003))
	}
}

/** Half-width and lean of a plate `w` wide at its foot narrowing to `w · roofW` over `h`, at mid-height. */
function sidePlate(w: number, roofW: number, h: number) {
	return { half: (w * (1 + roofW)) / 4 + 0.02, lean: Math.atan2((w / 2) * (1 - roofW), h) }
}

/**
 * Where a casemate's marking goes along it: on the straight full-height part of one narrowing in plan, behind the
 * cupola's sponson (SU-100).
 */
function casemateMarkZ(s: HullDims['shape']) {
	const look = turretLook(s)
	// From the rear of its full height (past a low open part behind, Marder III) to where it starts to narrow
	const tall = Math.min(...(look.outline ?? []).filter(([, y]) => y > 0.999).map(([z]) => z), 1)
	const from = tall > 0.25 && tall < (look.plan?.[0] ?? 0) ? tall : 0
	const z = look.plan ? s.tZ + s.tL * ((from + look.plan[0]) / 2 - 0.5) : s.tZ - s.tL * 0.1
	return look.sponson && look.cupola ? Math.min(z, s.tZ + look.cupola[1] * s.tL - 0.68) : z
}

/**
 * Where a hull side marking goes (z, centre height, plate height): on the superstructure over raised fenders, behind
 * the stowage bins and clear of the tail (Luchs); on the Schürzen plates when hung; otherwise down the middle of the side.
 */
function hullMark(d: HullDims, nation: Nation) {
	const s = d.shape
	const fy = s.hullLook.raisedFenders
	if (fy) {
		const bins = s.hullLook.fenderBoxes ?? 0
		return { z: s.tZ - 0.03 - bins * 0.63, y: (fy + d.top) / 2, h: d.top - fy }
	}
	if (s.hullLook.skirts === 'tall') {
		// On the middle Schürzen plate
		const lo = s.running.wheelR * 2 + 0.08
		return { z: -s.hullL * 0.03, y: (lo + d.top) / 2, h: d.top - lo }
	}
	if (s.hullLook.skirts) {
		// On the plain Schürzen plates, from about the road wheels' tops up to the middle of the hull side (as hull.ts)
		const lo = Math.max(s.trackH * 0.42, s.running.wheelR * 2 + 0.03)
		const hi = d.y0 + d.sideH * 0.5
		return { z: nation === 'germany' ? -s.hullL * 0.25 : -s.hullL * 0.02, y: (lo + hi) / 2, h: hi - lo }
	}
	// Ahead of spare links on the side (Panther)
	const links = s.hullLook.sideLinks
	const z = links ? -s.hullL / 2 + 0.25 + links + 0.7 : nation === 'germany' ? -s.hullL * 0.25 : -s.hullL * 0.02
	return { z, y: d.y0 + d.sideH * 0.5, h: d.sideH }
}

/**
 * A turret without a marking: one widest across the middle has no flat side for it (the T-34 "nut"), doors fill one
 * (Pz. III); Tigers carried their crosses on the hull, spare links or the tactical number on the turret.
 */
function unmarkedTurret(look: ReturnType<typeof turretLook>) {
	return !!look.plan?.[2] || !!look.sideDoors || !!look.sideTracks || !!look.smoke
}

/**
 * A tracked launcher's marking on its hull side: on the upper plate of a six-sided hull (`HullLook.waist`, Panzerwerfer
 * 42), leaning in above the waist; otherwise down the middle of the side.
 */
function launcherHullMark(body: TankBuilder, d: HullDims, nation: Nation, side: number) {
	const s = d.shape
	const W = s.hullW
	const roofW = s.hullLook.roofW ?? 1
	const waist = s.hullLook.waist
	if (!waist) {
		const p = sidePlate(W, roofW, d.sideH)
		mark(body, nation, d.sideH, side * p.half, d.y0 + d.sideH * 0.5, 0, side, p.lean)
		return
	}
	const wy = d.y0 + d.sideH * waist.y
	const up = d.top - wy
	const ww = W * waist.w
	const rw = W * roofW
	const y = wy + 0.24
	const half = (ww + ((rw - ww) * (y - wy)) / up) / 2 + 0.02
	mark(body, nation, 0.6, side * half, y + 0.06, -s.hullL / 2 + 1.0, side, Math.atan2((ww - rw) / 2, up))
}

/**
 * A casemate's marking on its whole side plate, down to the fender line on one reaching there (ISU-152); over Schürzen
 * only the part above them shows, and the cross on it is drawn big (StuG III).
 */
function casemateMark(body: TankBuilder, d: HullDims, nation: Nation, side: number) {
	const s = d.shape
	const look = turretLook(s)
	const foot = look.toFenders ? d.y0 : d.top
	const skirtTop = s.hullLook.skirts === true ? d.y0 + d.sideH * 0.5 : 0
	const lo = Math.max(foot, skirtTop)
	const h = d.top + s.tH - lo
	const p = sidePlate(s.tW, look.roofW ?? 1, d.top + s.tH - foot)
	const size = skirtTop > foot ? h * 1.45 : h
	mark(body, nation, size, side * p.half, lo + h * 0.5, casemateMarkZ(s), side, p.lean)
}

/** The marking on the hull side, or on the Schürzen hung over it. */
function hullSideMark(body: TankBuilder, d: HullDims, nation: Nation, side: number) {
	const s = d.shape
	const W = s.hullW
	const bw = W * (s.hullLook.baseW ?? 1)
	const p = s.hullLook.skirts
		? { half: W / 2 + (s.hullLook.skirts === 'tall' ? 0.175 : 0.13), lean: 0 }
		: sidePlate(bw, (W * (s.hullLook.roofW ?? 1)) / bw, d.sideH)
	const m = hullMark(d, nation)
	mark(body, nation, m.h, side * p.half, m.y, m.z, side, p.lean)
}

/**
 * National markings on both sides: on the turret or casemate side, and on the hull side for German vehicles (and for
 * Soviet ones whose turret has no flat side, like the hexagonal T-34 turret). Launchers carry them on the body.
 */
export function addMarkings(body: TankBuilder, turret: TankBuilder, d: HullDims, nation: Nation) {
	const s = d.shape
	for (const side of [1, -1]) {
		if (s.launcher) {
			// On the lower half of the ZiS-6's cab door
			if (s.running.kind === 'truck') mark(body, nation, 0.55, side * 0.705, 1.13, s.hullL / 2 - 2.07, side)
			else launcherHullMark(body, d, nation, side)
			continue
		}
		const look = turretLook(s)
		const roofW = look.roofW ?? 1
		let turretMarked = true
		if (!s.turret) {
			casemateMark(body, d, nation, side)
		} else if (look.skirts) {
			mark(turret, nation, s.tH, side * (s.tW / 2 + 0.23), s.tH * 0.45, -0.1, side)
		} else if (look.plan && look.plan[1] > 0.99) {
			// On the straight part of the side ahead of where a rounded rear closes in (KV-1)
			const p = sidePlate(s.tW, roofW, s.tH)
			mark(turret, nation, s.tH, side * p.half, s.tH * 0.5, ((look.plan[0] + 1) / 2 - 0.5) * s.tL, side, p.lean)
		} else if (unmarkedTurret(look)) {
			turretMarked = false
		} else if (look.kind === 'welded') {
			const p = sidePlate(s.tW, roofW, s.tH)
			mark(turret, nation, s.tH, side * p.half, s.tH * 0.5, 0, side, p.lean)
		} else if ((look.facets ?? 12) % 4 === 0) {
			// On the side face of the body, below a cast turret's shoulder
			const n = look.facets ?? 12
			const { shoulder, rMid } = castProfile(look, s.tW, s.tH)
			const h = s.tH - shoulder
			const p = sidePlate(s.tW * Math.cos(Math.PI / n), (rMid * 2) / s.tW, h)
			mark(turret, nation, h, side * p.half, h * 0.5, (look.bustle ?? 0) / 2, side, p.lean)
		} else turretMarked = false
		// None on the hull side where a casemate's plates cover it down to the fenders (Nashorn); Schürzen still carry one
		const covered = !s.turret && look.toFenders && !s.hullLook.skirts
		if ((nation === 'germany' && !covered) || !turretMarked) hullSideMark(body, d, nation, side)
	}
}
