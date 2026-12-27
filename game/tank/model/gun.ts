import * as THREE from 'three'
import type { GunLook, ShapeDef, TankDef } from '../../config'
import { C, type TankBuilder } from './builder'
import { strut } from './truck'

const DEFAULT_GUN: GunLook = { mantlet: 'box', brake: 'none' }

/** An M-13 rocket on a rail, its nose at `nose`: the warhead's cone, the body, four fins at the tail. */
function rocket(gb: TankBuilder, x: number, y: number, nose: number, r: number, base: THREE.Color) {
	gb.cyl(r * 0.3, r, 0.2, 6, base, x, y, nose - 0.1, true, Math.PI / 2)
	gb.cyl(r, r, 1.0, 6, base, x, y, nose - 0.7, true, Math.PI / 2)
	gb.box(r * 3.2, 0.012, 0.22, C.steel, x, y, nose - 1.29)
	gb.box(0.012, r * 3.2, 0.22, C.steel, x, y, nose - 1.29)
}

/**
 * Katyusha: eight I-beam rails high over the pivot on a truss, reaching 0.82 m behind it and `gunLen` ahead (over the
 * cab when lowered); sixteen rockets at the rear end, one on and one under each rail. Returns the muzzle's height.
 */
function rails(gb: TankBuilder, def: TankDef, base: THREE.Color): number {
	const s = def.shape
	const n = 8
	const pitch = 0.296
	const y = 0.95
	const back = 0.82
	const len = s.gunLen + back
	const mid = (s.gunLen - back) / 2
	const r = s.gunR
	for (let i = 0; i < n; i++) {
		const x = (i - (n - 1) / 2) * pitch
		gb.box(0.025, 0.12, len, C.steel, x, y, mid)
		for (const k of [1, -1]) {
			gb.box(0.08, 0.02, len, C.steel, x, y + k * 0.07, mid)
			rocket(gb, x, y + k * (0.08 + r), -0.25, r, base)
		}
	}
	// Cross tubes under the rails (the rear one below the slung rockets), the truss down to the pivot and its axle
	const w = n * pitch
	const rear = -back + 0.07
	gb.cyl(0.035, 0.035, w, 6, C.steel, 0, y - 0.11, s.gunLen - 0.1, false, 0, Math.PI / 2)
	gb.cyl(0.035, 0.035, w, 6, C.steel, 0, y - 0.11, 1.07, false, 0, Math.PI / 2)
	gb.cyl(0.035, 0.035, w, 6, C.steel, 0, y - 0.3, rear, false, 0, Math.PI / 2)
	for (const side of [1, -1]) {
		strut(gb, 0.06, C.steel, side * 0.6, 0, 0, 1.07, y - 0.12)
		strut(gb, 0.06, C.steel, side * 0.6, 0, 0, rear, y - 0.3)
	}
	gb.cyl(0.06, 0.06, 1.3, 8, C.steel, 0, 0, 0, false, 0, Math.PI / 2)
	return y + 0.08 + r
}

/** Nebelwerfer 42: ten tubes in two rows of five round a central frame. */
function tubes(gb: TankBuilder, def: TankDef): number {
	const s = def.shape
	gb.box(s.tW * 0.8, 0.12, 0.5, C.steel, 0, -0.15, 0, true)
	// Pivoting about their middle, over the pedestal
	for (let row = 0; row < 2; row++) {
		for (let i = 0; i < 5; i++) {
			const x = (i - 2) * s.gunR * 2.3
			gb.cyl(s.gunR, s.gunR, s.gunLen, 8, C.steel, x, row * s.gunR * 2.3, 0, false, Math.PI / 2)
		}
	}
	return s.gunLen / 2
}

/**
 * Open gun shield with the breech behind it: from a quarter of the turret height below the trunnions up to half above,
 * but never over the casemate roof, where the hit box ends.
 */
function gunShield(gb: TankBuilder, s: TankDef['shape'], mw: number, base: THREE.Color, hood = 0) {
	const pivot = s.tH * (s.turretLook?.mountY ?? (s.turret ? 0.5 : 0.55))
	const lo = -s.tH * 0.255
	const hi = Math.min(s.tH * 0.495, s.tH - pivot)
	gb.box(mw, hi - lo, 0.05, base, 0, (hi + lo) / 2, 0.2, true)
	// The housing: a tall, narrow box over the recoil gear from the shield forward, from just over the deck nearly to
	// the roof, its lower front edge cut back
	if (hood > 0) {
		const top = hi * 0.85
		const bottom = 0.03 - pivot
		const w = Math.min(mw, s.gunR * 7)
		gb.prism(
			[
				[0.2, bottom],
				[0.2 + hood * 0.93, bottom],
				[0.2 + hood, top],
				[0.2, top],
			],
			w,
			w,
			base,
		)
	}
	// Breech and cradle, in proportion to the calibre
	const br = Math.min(0.35, s.gunR * 4.5)
	gb.box(br, br, 0.65, C.steel, 0, 0, -0.25)
}

/**
 * A shield with wings (T48): the front plate round the barrel and a wing from each of its edges back and out to the
 * full width, rising toward the rear; the breech behind.
 */
function wingedShield(
	gb: TankBuilder,
	s: TankDef['shape'],
	mw: number,
	wings: { len: number; h: number },
	base: THREE.Color,
) {
	const lo = -0.08
	const hi = wings.h * 0.5
	gb.box(mw, hi - lo, 0.04, base, 0, (hi + lo) / 2, 0.05, true)
	const dx = s.tW * 0.47 - mw / 2
	const len = Math.hypot(dx, wings.len)
	const h = (hi + wings.h) / 2 - lo
	for (const side of [1, -1])
		gb.box(
			0.04,
			h,
			len,
			base,
			side * (mw / 2 + dx / 2),
			lo + h / 2,
			0.05 - wings.len / 2,
			true,
			-side * Math.atan2(dx, wings.len),
		)
	const br = Math.min(0.35, s.gunR * 4.5)
	gb.box(br, br, 0.65, C.steel, 0, 0, -0.25)
}

/**
 * A round cast mantlet: a drum across the turret front and the collar round the barrel. With `mantletD`, the drum
 * spans the turret front from just over its foot and a long bell tapers from all of
 * it forward and up to the barrel (Panther D).
 */
function roundMantlet(
	gb: TankBuilder,
	look: GunLook,
	r: number,
	mw: number,
	mh: number,
	base: THREE.Color,
	s: ShapeDef,
) {
	if (!look.mantletD) {
		gb.cyl(mh / 2, mh / 2, mw, 8, base, 0, 0, 0, true, 0, Math.PI / 2)
		if (!look.sleeve) gb.cyl(r * 1.8, r * 2.3, 0.3, 8, base, 0, 0, mh / 2 + 0.05, true, Math.PI / 2)
		return
	}
	const pivot = s.tH * (s.turretLook?.mountY ?? 0.5)
	const drop = Math.max(0, pivot - 0.04 - mh / 2)
	const len = look.mantletD
	gb.cyl(mh / 2, mh / 2, mw, 10, base, 0, -drop, 0, true, 0, Math.PI / 2)
	const z0 = mh * 0.15
	gb.cyl(r * 1.9, mh * 0.46, len, 10, base, 0, -drop / 2, z0 + len / 2, true, Math.PI / 2 - Math.atan2(drop, len))
}

/** A box mantlet `mantletD` deep from just behind the trunnions, and the barrel's collar ahead of it without a sleeve. */
function boxMantlet(gb: TankBuilder, look: GunLook, r: number, mw: number, mh: number, base: THREE.Color) {
	const md = look.mantletD ?? 0.3
	gb.box(mw, mh, md, base, 0, 0, md / 2 - 0.05, true)
	if (!look.sleeve) gb.cyl(r * 1.9, r * 2.4, 0.22, 8, base, 0, 0, md + 0.06, true, Math.PI / 2)
}

/**
 * The cast "Saukopf" cone tapering forward from the casemate to the barrel, `len` m long (0.5 by default), its base
 * carried on back into the casemate so no gap opens under the sloped front plate as the gun rises.
 */
function saukopf(gb: TankBuilder, r: number, len = 0.5, base: THREE.Color) {
	const rb = r * 3 + 0.12
	gb.cyl(r * 1.6, rb, len, 8, base, 0, 0, len / 2 - 0.05, true, Math.PI / 2)
	gb.cyl(rb, rb, 0.45, 8, base, 0, 0, -0.05 - 0.225, true, Math.PI / 2)
}

/** Recoil cylinders along the barrel (`GunLook.tubes`), each from the trunnions `len` m forward, with a cap at its front. */
function recoilTubes(gb: TankBuilder, look: GunLook, base: THREE.Color) {
	for (const t of look.tubes ?? []) {
		gb.cyl(t.r, t.r, t.len, 8, base, 0, t.y, t.len / 2, true, Math.PI / 2)
		gb.cyl(t.r * 1.25, t.r * 1.25, 0.05, 8, C.steel, 0, t.y, t.len - 0.025, false, Math.PI / 2)
	}
}

/**
 * Four light barrels on one cradle (Flakvierling): the cradle and the breeches behind the trunnions, a curved
 * magazine on each breech, the barrels with flash hiders `quad.dx` apart across and `quad.dy` up and down.
 */
function quadGuns(gb: TankBuilder, s: TankDef['shape'], quad: NonNullable<GunLook['quad']>, base: THREE.Color) {
	const r = s.gunR
	const end = s.gunLen
	if (quad.chests) {
		// The M45: the gunner's armoured shield between the pairs, a cradle arm out to each pair, the chests outboard
		gb.box(quad.dx * 0.62, 0.6, 0.03, base, 0, 0.05, 0.12, true)
		gb.box(quad.dx, 0.08, 0.14, C.steel, 0, -0.05, -0.15)
		for (const side of [1, -1]) gb.box(0.2, 0.42, 0.42, base, side * (quad.dx / 2 + 0.2), 0, -0.2, true)
	} else gb.box(quad.dx * 0.55, quad.dy * 1.4, 0.9, base, 0, 0, -0.45, true)
	for (const x of [-quad.dx / 2, quad.dx / 2])
		for (const y of [-quad.dy / 2, quad.dy / 2]) {
			gb.box(r * 3.4, r * 3.4, 0.75, C.steel, x, y, -0.35)
			gb.box(r * 1.4, r * 5.5, r * 4.5, C.steel, x - Math.sign(x) * r * 2.3, y, -0.25)
			gb.cyl(r, r * 1.1, end + 0.2, 6, C.steel, x, y, (end - 0.2) / 2, false, Math.PI / 2)
			gb.cyl(r * 1.6, r * 1.6, 0.16, 6, C.steel, x, y, end - 0.08, false, Math.PI / 2)
		}
}

/** Mantlet, recoil sleeve, tapered barrel and muzzle brake as the vehicle's gun look describes them. */
function cannon(gb: TankBuilder, def: TankDef, base: THREE.Color) {
	const s = def.shape
	const look = s.gunLook ?? DEFAULT_GUN
	if (look.quad) {
		quadGuns(gb, s, look.quad, base)
		return
	}
	const r = s.gunR
	const mw = s.tW * (look.mantletW ?? 0.4)
	const mh = look.mantletH ?? Math.min(s.tH * 0.62, r * 5 + 0.3)
	// Coaxial machine gun beside the gun of a turret, the breech inside an open fighting compartment
	if (s.turret && (look.mantlet === 'box' || look.mantlet === 'round')) {
		gb.cyl(0.022, 0.022, 0.5, 5, C.steel, -Math.min(mw * 0.36, r * 4 + 0.2), mh * 0.1, 0.3, false, Math.PI / 2)
	}
	if (s.openTop && look.mantlet !== 'shield') gb.box(r * 4.5, r * 4.5, 0.8, C.steel, 0, 0, -0.45)
	switch (look.mantlet) {
		case 'box':
			boxMantlet(gb, look, r, mw, mh, base)
			break
		case 'round':
			roundMantlet(gb, look, r, mw, mh, base, s)
			break
		case 'ball':
			gb.part(
				new THREE.SphereGeometry(look.ballR ?? r * 3 + 0.18, 8, 6),
				base,
				new THREE.Matrix4().makeTranslation(0, 0, 0.05),
				true,
			)
			break
		case 'saukopf':
			saukopf(gb, r, look.mantletD, base)
			break
		case 'shield':
			if (look.wings) wingedShield(gb, s, mw, look.wings, base)
			else gunShield(gb, s, mw, base, look.hood)
			break
		case 'none':
			break
	}
	if (look.sleeve) gb.cyl(r * 1.9, r * 2, look.sleeve, 8, base, 0, 0, 0.25 + look.sleeve / 2, true, Math.PI / 2)
	recoilTubes(gb, look, base)
	const end = s.gunLen
	if (look.bore) {
		// A wide open tube: straight walls, a thick ring at the muzzle and the dark bore inside it
		gb.cyl(r, r, end, 12, base, 0, 0, end / 2, true, Math.PI / 2)
		gb.cyl(r * 1.15, r * 1.15, 0.22, 12, base, 0, 0, end - 0.11, true, Math.PI / 2)
		gb.cyl(r * 0.76, r * 0.76, 0.04, 12, C.rubber, 0, 0, end + 0.005, false, Math.PI / 2)
	} else {
		// A thicker reinforce over the chamber end, the chase tapering to the muzzle, and the dark bore
		const step = end * 0.36
		gb.cyl(r * 1.24, r * 1.42, step, 8, base, 0, 0, step / 2, true, Math.PI / 2)
		gb.cyl(r, r * 1.14, end - step, 8, base, 0, 0, (end + step) / 2, true, Math.PI / 2)
		gb.cyl(r * 0.62, r * 0.62, 0.03, 8, C.grille, 0, 0, end + 0.002, false, Math.PI / 2)
	}
	switch (look.brake) {
		case 'single':
			gb.cyl(r * 1.7, r * 1.7, 0.3, 8, base, 0, 0, end - 0.15, true, Math.PI / 2)
			break
		case 'double':
			gb.cyl(r * 1.9, r * 1.9, 0.13, 8, base, 0, 0, end - 0.065, true, Math.PI / 2)
			gb.cyl(r * 1.9, r * 1.9, 0.13, 8, base, 0, 0, end - 0.32, true, Math.PI / 2)
			gb.cyl(r * 1.3, r * 1.3, 0.14, 8, C.grille, 0, 0, end - 0.19, false, Math.PI / 2)
			break
		case 'multi':
			gb.box(r * 3.4, r * 3, 0.65, base, 0, 0, end - 0.335, true)
			for (let i = 0; i < 3; i++) gb.box(r * 3.5, r * 1.1, 0.08, C.grille, 0, 0, end - 0.14 - i * 0.19)
			break
		case 'none':
			break
	}
}

/** The gun or the rocket launcher (in the gun frame); returns the muzzle point in that frame. */
export function buildGun(gb: TankBuilder, def: TankDef, base: THREE.Color): THREE.Vector3 {
	const s = def.shape
	let y = 0
	let z = s.gunLen + 0.2
	if (s.launcher === 'rails') y = rails(gb, def, base)
	else if (s.launcher === 'tubes') z = tubes(gb, def)
	else cannon(gb, def, base)
	return new THREE.Vector3(0, y, z)
}
