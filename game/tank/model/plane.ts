import * as THREE from 'three'
import type { Nation, TankDef } from '../../config'
import { AXIS_X, AXIS_Y, UNIT_SCALE } from '../../core/math'
import { C, type TankBuilder, type Outline } from './builder'
import { balkenkreuz, star } from './markings'
import { RED_STAR } from '../../config'

const STAR_EDGE = new THREE.Color(RED_STAR.edge)

/**
 * The look of each aircraft, in its own frame: +z forward, +y up, +x to the left, the origin in the middle of its hit
 * box (half its length from the nose and the tail).
 */
interface PlaneLook {
	/** The fuselage's side outline (z, y), its width at the bottom and at the top, and where it is widest. */
	fuselage: Outline
	wBot: number
	wTop: number
	widest: number
	/** The canopy: from `z0` to `z1`, up to `top`, `w` wide. */
	canopy: { z0: number; z1: number; top: number; w: number }
	/** The wing: its root's height and middle along z, the root and tip chords, a gull's bend (`bend` m out, its fall). */
	wing: { y: number; z: number; root: number; tip: number; bend: number; inner: number; outer: number }
	/** Tailplane span, chord, height and middle; the fin's height, chord and middle. */
	tail: { span: number; chord: number; y: number; z: number }
	fin: { h: number; chord: number; z: number; y: number }
	/** The nose: the spinner's middle, the propeller's radius and blades. */
	nose: { z: number; y: number; r: number; blades: number }
	/** The radiator under the nose (Ju 87's chin), m long. */
	chin: number
	/** Fixed spatted gear under the wings (Ju 87): its legs `x` m out, the spats' bottom `y`. */
	gear: { x: number; y: number } | null
	/** The bomb: its radius, length and middle under the fuselage. */
	bomb: { r: number; len: number; y: number; z: number }
}

const LOOKS: Record<string, PlaneLook> = {
	il2: {
		fuselage: [
			[4.25, -0.3],
			[4.25, 0.42],
			[1.6, 0.78],
			[-2.0, 0.8],
			[-6.6, 0.55],
			[-5.95, 0.2],
			[-1.2, -0.45],
			[1.6, -0.6],
		],
		wBot: 1.15,
		wTop: 0.85,
		widest: 0.8,
		canopy: { z0: -1.5, z1: 0.75, top: 1.22, w: 0.72 },
		wing: { y: -0.35, z: -0.4, root: 2.6, tip: 1.3, bend: 1.6, inner: 0, outer: 0.08 },
		tail: { span: 4.4, chord: 1.15, y: 0.5, z: -5.95 },
		fin: { h: 1.35, chord: 1.15, z: -6.0, y: 0.6 },
		nose: { z: 4.4, y: 0.06, r: 1.75, blades: 3 },
		chin: 0,
		gear: null,
		bomb: { r: 0.2, len: 1.55, y: -0.85, z: -0.2 },
	},
	ju87: {
		fuselage: [
			[4.05, -0.25],
			[4.05, 0.45],
			[1.2, 0.72],
			[-2.6, 0.72],
			[-6.7, 0.6],
			[-6.2, 0.1],
			[-1.5, -0.5],
			[1.6, -0.55],
		],
		wBot: 1.05,
		wTop: 0.85,
		widest: 0.6,
		canopy: { z0: -2.5, z1: 0.9, top: 1.3, w: 0.75 },
		wing: { y: -0.4, z: -0.3, root: 2.5, tip: 1.4, bend: 2.0, inner: -0.24, outer: 0.13 },
		tail: { span: 5.0, chord: 1.2, y: 0.62, z: -6.0 },
		fin: { h: 1.45, chord: 1.3, z: -6.15, y: 0.65 },
		nose: { z: 4.25, y: 0.1, r: 1.7, blades: 3 },
		chin: 1.4,
		gear: { x: 2.0, y: -2.05 },
		bomb: { r: 0.26, len: 2.0, y: -1.0, z: 0.1 },
	},
}

/** The parts of an aircraft's model: the airframe, the propeller (it spins), the bomb (gone once dropped). */
export interface PlaneParts {
	body: TankBuilder
	prop: TankBuilder
	bomb: TankBuilder
	/** The propeller's hub, where its mesh stands. */
	hub: THREE.Vector3
	/** Where the bomb's mesh stands. */
	bombAt: THREE.Vector3
	/** The guns' muzzles' middle (in the wings, near the roots), the point shots leave from. */
	muzzle: THREE.Vector3
}

/** A flat mark (a red star, a Balkenkreuz) of radius `r` laid with its face along `normal` at `at`. */
function mark(b: TankBuilder, nation: Nation, r: number, at: THREE.Vector3, q: THREE.Quaternion) {
	const place = (lift: number) => {
		const n = new THREE.Vector3(0, 0, 1).applyQuaternion(q).multiplyScalar(lift)
		return new THREE.Matrix4().compose(at.clone().add(n), q, UNIT_SCALE)
	}
	if (nation === 'germany')
		balkenkreuz(r).forEach((l, i) => b.part(l.geometry, l.white ? C.white : C.track, place(0.004 + i * 0.003)))
	else {
		b.part(star(r), STAR_EDGE, place(0.004))
		b.part(star(r * RED_STAR.core), C.red, place(0.007))
	}
}

/** One wing panel as a flat box from `x0` to `x1` out, its chord narrowing from `c0` to `c1`, tilted by its fall. */
function panel(b: TankBuilder, x0: number, x1: number, y0: number, fall: number, c0: number, c1: number, z: number) {
	for (const side of [1, -1]) {
		const len = Math.abs(x1 - x0) / Math.cos(fall)
		const geo = new THREE.BoxGeometry(len, 0.16, 1)
		// Narrow toward the tip: scale the chord along the panel
		const pos = geo.getAttribute('position')
		for (let i = 0; i < pos.count; i++) {
			const k = pos.getX(i) / len + 0.5
			pos.setZ(i, pos.getZ(i) * (c0 + (c1 - c0) * k))
			pos.setY(i, pos.getY(i) * (1 - 0.45 * k))
		}
		geo.computeVertexNormals()
		const mid = (x0 + x1) / 2
		const m = new THREE.Matrix4().compose(
			new THREE.Vector3(side * mid, y0 + Math.tan(fall) * (mid - x0), z),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side > 0 ? 0 : Math.PI, side * fall)),
			UNIT_SCALE,
		)
		b.part(geo, C.paint, m, true)
	}
}

/** The aircraft's model (`TankView` puts the parts together). */
export function buildPlane(def: TankDef, nation: Nation, paint: () => TankBuilder): PlaneParts {
	const L = LOOKS[def.id] ?? LOOKS.il2
	const span = def.air?.span ?? 14
	const body = paint()
	const p = C.paint
	body.prism(L.fuselage, L.wBot, L.wTop, p, 0, undefined, true, { z: L.widest, k: 0.82, kRear: 0.2 })
	// Canopy: the glass, its frame over the top
	const c = L.canopy
	const top = Math.max(...L.fuselage.map(([, y]) => y))
	body.box(c.w, c.top - top + 0.05, c.z1 - c.z0, C.window, 0, (c.top + top) / 2 - 0.02, (c.z0 + c.z1) / 2)
	for (let z = c.z0 + 0.4; z < c.z1; z += 0.55) body.box(c.w + 0.02, 0.05, 0.05, p, 0, c.top + 0.01, z, true)
	body.box(0.06, 0.05, c.z1 - c.z0, p, 0, c.top + 0.01, (c.z0 + c.z1) / 2, true)
	// The engine's cowling, rounder at the nose; the spinner
	const n = L.nose
	body.cyl(0.5, 0.58, 0.9, 12, p, 0, n.y, n.z - 0.55, true, Math.PI / 2)
	body.cyl(0.06, 0.3, 0.45, 10, C.steel, 0, n.y, n.z + 0.1, false, Math.PI / 2)
	if (L.chin) body.box(0.62, 0.42, L.chin, p, 0, -0.42, n.z - 0.95 - L.chin / 2 + 0.6, true)
	// Exhaust stubs along the cowling's sides
	for (const side of [1, -1]) body.box(0.08, 0.1, 0.7, C.steel, side * 0.5, 0.2, n.z - 1.0)
	// The wings: the inner panels (a gull's fall down to the bend), the outer ones up to the tips
	const w = L.wing
	const tipChord = w.tip
	const bendChord = w.root + (tipChord - w.root) * (w.bend / (span / 2))
	panel(body, 0, w.bend, w.y, w.inner, w.root, bendChord, w.z)
	const bendY = w.y + Math.tan(w.inner) * w.bend
	panel(body, w.bend, span / 2, bendY, w.outer, bendChord, tipChord, w.z - 0.1)
	// The tailplane and the fin with its rudder
	const t = L.tail
	panel(body, 0, t.span / 2, t.y, 0.03, t.chord, t.chord * 0.6, t.z)
	const f = L.fin
	body.prism(
		[
			[f.z + f.chord / 2, f.y],
			[f.z - f.chord / 2 + 0.25, f.y + f.h],
			[f.z - f.chord / 2 - 0.1, f.y + f.h * 0.9],
			[f.z - f.chord / 2 - 0.15, f.y],
		],
		0.12,
		0.06,
		p,
		0,
		undefined,
		true,
	)
	// The gear: a Ju 87's fixed legs in their spats; an Il-2's wheels folded back into fairings under the wings
	if (L.gear) {
		const g = L.gear
		for (const side of [1, -1]) {
			const legTop = bendY
			body.box(0.16, legTop - g.y - 0.5, 0.35, p, side * g.x, (legTop + g.y + 0.5) / 2, w.z + 0.35, true)
			body.box(0.36, 0.75, 1.05, p, side * g.x, g.y + 0.38, w.z + 0.3, true)
		}
	} else for (const side of [1, -1]) body.box(0.42, 0.36, 1.7, p, side * 1.85, w.y - 0.2, w.z + 0.35, true)
	// Marks: on the fuselage's sides and on the wings, top and bottom
	const outerMid = (w.bend + span / 2) / 2 + 0.6
	const fy = bendY + Math.tan(w.outer) * (outerMid - w.bend)
	const up = new THREE.Quaternion().setFromAxisAngle(AXIS_X, -Math.PI / 2)
	const down = new THREE.Quaternion().setFromAxisAngle(AXIS_X, Math.PI / 2)
	for (const side of [1, -1]) {
		const sideQ = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, (side * Math.PI) / 2)
		mark(body, nation, 0.42, new THREE.Vector3(side * 0.47, 0.3, -3.5), sideQ)
		mark(body, nation, 0.55, new THREE.Vector3(side * outerMid, fy + 0.09, w.z - 0.1), up)
		mark(body, nation, 0.55, new THREE.Vector3(side * outerMid, fy - 0.09, w.z - 0.1), down)
	}
	// The propeller: a hub and its blades in the plane of the disc, spun about z by the view
	const prop = paint()
	for (let i = 0; i < n.blades; i++) {
		const a = (i / n.blades) * Math.PI * 2
		const m = new THREE.Matrix4().compose(
			new THREE.Vector3(Math.sin(a) * n.r * 0.5, Math.cos(a) * n.r * 0.5, 0),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, -a)),
			UNIT_SCALE,
		)
		prop.part(new THREE.BoxGeometry(0.2, n.r * 0.95, 0.05), C.track, m)
	}
	// The bomb: a body, a nose cone and its fins
	const bm = L.bomb
	const bomb = paint()
	bomb.cyl(bm.r, bm.r, bm.len * 0.62, 10, C.steel, 0, 0, 0.05, false, Math.PI / 2)
	bomb.cyl(0.03, bm.r, bm.len * 0.2, 10, C.steel, 0, 0, bm.len * 0.36 + 0.05, false, Math.PI / 2)
	bomb.cyl(bm.r, 0.06, bm.len * 0.25, 10, C.steel, 0, 0, -bm.len * 0.42, false, Math.PI / 2)
	for (const r of [0, Math.PI / 2]) bomb.box(bm.r * 3.2, 0.03, 0.4, C.steel, 0, 0, -bm.len * 0.5, false, 0, 0, r)
	return {
		body,
		prop,
		bomb,
		hub: new THREE.Vector3(0, n.y, n.z + 0.2),
		bombAt: new THREE.Vector3(0, bm.y, bm.z),
		muzzle: new THREE.Vector3(0, w.y + 0.1, w.z + w.root / 2 + 0.3),
	}
}
