import * as THREE from 'three'
import { COMBAT, CREW, ZONES, type AmmoDef, type ArmorDef, type CrewRole } from '../config'
import { AXIS_Y } from '../core/math'
import type { OBB } from '../world/obb'
import type { Tank } from '../tank/tank'

export type Face = 'front' | 'side' | 'rear' | 'top'
export type Part = 'hull' | 'turret' | 'tracks'
/** A spot inside a part with its own armour: the lower front plate, the gun mantlet, the cupola, Schürzen. */
export type Zone = 'lower' | 'mantlet' | 'cupola' | 'screen' | null

export interface ShellSpec {
	pen: number
	dmg: number
	caliber: number
	ammo: AmmoDef
}

/** Where a segment first enters a tank's boxes. */
export interface BoxHit {
	/** Segment parameter 0..1. */
	t: number
	/** The world point. */
	x: number
	y: number
	z: number
	/** The same point with the hull's pitch and roll taken out: in the frame of the (level) boxes. */
	lx: number
	ly: number
	lz: number
	part: 'hull' | 'turret' | 'cupola'
	/** World normal of the struck face. */
	nx: number
	ny: number
	nz: number
	/** Its normal in the boxes' level frame (faces are told by it). */
	lnx: number
	lny: number
	lnz: number
}

export interface HitResult {
	t: number
	x: number
	y: number
	z: number
	part: Part
	face: Face
	zone: Zone
	nominal: number
	effective: number
	angle: number
	penetrated: boolean
	ricochet: boolean
	damage: number
	tracked: boolean
	fire: boolean
	gunHit: boolean
	/** The engine is damaged (slower) and the turret ring jammed (slow traverse). */
	engine: boolean
	ring: boolean
	/** Crew member wounded by this hit, and a second one (HE fragments may wound two). */
	crew: CrewRole | null
	crew2: CrewRole | null
	/** HE that did not go through still broke a track, wounded the crew or jammed the ring (`HE_FRAG`). */
	frag: boolean
	/** The ammunition rack: blown up (the tank is lost) or damaged (slower reload). */
	ammoRack: 'boom' | 'damaged' | null
}

const n = { x: 0, y: 0, z: 0 }

const fwdTmp = { x: 0, z: 0 }
/** The hull's heading as a reused vector. */
function hullForward(t: Tank) {
	fwdTmp.x = t.fx
	fwdTmp.z = t.fz
	return fwdTmp
}

const PARTS = ['hull', 'turret', 'cupola', 'bay'] as const
const BOX_OF = { hull: 'hullBox', turret: 'turretBox', cupola: 'cupolaBox', bay: 'bayBox' } as const

/** m between the samples of a shell's path through the air inside the hull box, and how far past the segment it is followed. */
const CLIP_STEP = 0.06
const CLIP_PAST = 4
/** Slope of the hull's top line (m per m, falling toward the nose) from which it is a front plate, not a deck… */
const FRONT_SLOPE = 0.12
/** …and rising toward the nose from which it is the rear plate, not a deck sloping down to the tail. */
const REAR_SLOPE = 0.6

/**
 * The hull box is as high as the hull roof from end to end, but the hull is not: a low nose, a glacis, a stepped front
 * deck leave air inside it. A shell entering the box at `t` over the hull's top line (`TankView.hullTopAt`) flies on
 * through that air: to the plate it then meets (its parameter returned, the plate's normal in `n`: a glacis or a
 * superstructure's front plate counts as the front, a deck as the roof), or out of the box (−1). Armour is given
 * against a vertical plate, so a sloped front plate keeps the box's level normal. The path is followed a little past
 * the segment's end: the next segment would start inside the box and miss it.
 */
function clipHull(
	tank: Tank,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number,
	t: number,
	n: { x: number; y: number; z: number },
): number {
	const view = tank.view
	if (!view.silhouette.tops) return t
	const box = tank.hullBox
	const p = tank.pos
	const dx = bx - ax
	const dy = by - ay
	const dz = bz - az
	const len = Math.hypot(dx, dy, dz) || 1
	// Height of the path over the hull's top line at parameter s (negative: inside the hull), or NaN out of the box
	const over = (s: number) => {
		const x = ax + dx * s
		const z = az + dz * s
		const y = ay + dy * s
		if (y < box.y0 - 0.01 || !box.contains(x, z, 0.01)) return NaN
		return y - p.y - view.hullTopAt((x - p.x) * tank.fx + (z - p.z) * tank.fz)
	}
	if (!(over(t) > 0.01)) return t
	const step = CLIP_STEP / len
	let lo = t
	for (let s = t + step; s <= 1 + CLIP_PAST / len; s += step) {
		const o = over(s)
		if (Number.isNaN(o)) return -1
		if (o > 0) {
			lo = s
			continue
		}
		let hi = s
		for (let i = 0; i < 4; i++) {
			const m = (lo + hi) / 2
			if (over(m) > 0) lo = m
			else hi = m
		}
		// Which plate: by the slope of the top line there, unless the shell comes down on it from above
		const z = (ax + dx * hi - p.x) * tank.fx + (az + dz * hi - p.z) * tank.fz
		const slope = (view.hullTopAt(z + 0.08) - view.hullTopAt(z - 0.08)) / 0.16
		const dir = dy / len > -0.7 ? (slope < -FRONT_SLOPE ? 1 : slope > REAR_SLOPE ? -1 : 0) : 0
		n.x = dir * tank.fx
		n.y = dir ? 0 : 1
		n.z = dir * tank.fz
		return hi
	}
	return -1
}

const la = new THREE.Vector3()
const lb = new THREE.Vector3()
const ln = new THREE.Vector3()
const qYaw = new THREE.Quaternion()
const qLevel = new THREE.Quaternion()

/**
 * Segment vs the tank's hull, turret and cupola boxes: the earliest entry, or null. No armour rolls. The boxes turn
 * with the hull's heading only; the segment is turned by the inverse of its pitch and roll about the hull's pivot
 * instead, so the boxes follow the drawn hull on a slope.
 */
export function hitBoxes(
	tank: Tank,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number,
): BoxHit | null {
	const level = Math.abs(tank.pitch) < 1e-3 && Math.abs(tank.roll) < 1e-3
	if (level) {
		la.set(ax, ay, az)
		lb.set(bx, by, bz)
	} else {
		// World → the level frame: undo the hull's full turn, then turn back by its heading alone
		qYaw.setFromAxisAngle(AXIS_Y, tank.yaw)
		qLevel.copy(tank.view.group.quaternion).invert().premultiply(qYaw)
		const p = tank.pos
		la.set(ax, ay, az).sub(p).applyQuaternion(qLevel).add(p)
		lb.set(bx, by, bz).sub(p).applyQuaternion(qLevel).add(p)
	}
	const h = hitLevel(tank, la.x, la.y, la.z, lb.x, lb.y, lb.z)
	if (!h) return null
	// The parameter is the same on both segments (the turn is linear): the world point lies on the given one
	h.x = ax + (bx - ax) * h.t
	h.y = ay + (by - ay) * h.t
	h.z = az + (bz - az) * h.t
	if (!level) {
		ln.set(h.lnx, h.lny, h.lnz).applyQuaternion(qLevel.invert())
		h.nx = ln.x
		h.ny = ln.y
		h.nz = ln.z
	}
	return h
}

/** Segment (already in the level frame) vs the boxes. */
function hitLevel(tank: Tank, ax: number, ay: number, az: number, bx: number, by: number, bz: number): BoxHit | null {
	let best = -1
	let part: BoxHit['part'] = 'hull'
	let nx = 0
	let ny = 0
	let nz = 0
	for (const p of PARTS) {
		const box = tank[BOX_OF[p]]
		let t = box ? box.raySegment(ax, ay, az, bx, by, bz, n) : -1
		if (t >= 0 && p === 'hull') t = clipHull(tank, ax, ay, az, bx, by, bz, t, n)
		if (t < 0 || (best >= 0 && t >= best)) continue
		best = t
		// The bay behind a casemate is part of it
		part = p === 'bay' ? 'turret' : p
		;({ x: nx, y: ny, z: nz } = n)
	}
	if (best < 0) return null
	const x = ax + (bx - ax) * best
	const y = ay + (by - ay) * best
	const z = az + (bz - az) * best
	return { t: best, x, y, z, lx: x, ly: y, lz: z, part, nx, ny, nz, lnx: nx, lny: ny, lnz: nz }
}

/**
 * Which face of the hull (or turret) a box normal belongs to. A casemate's box turns with the hull, not with the
 * gun's traverse (see `placeBoxes`), so its faces are the hull's.
 */
function faceOf(tank: Tank, h: BoxHit): Face {
	if (h.lny > ZONES.topNormalY) return 'top'
	const hull = h.part === 'hull' || !tank.def.shape.turret
	const fwd = hull ? hullForward(tank) : tank.turretForward(fwdTmp)
	const d = h.lnx * fwd.x + h.lnz * fwd.z
	return d > ZONES.frontDot ? 'front' : d < -ZONES.frontDot ? 'rear' : 'side'
}

/** Nominal plate thickness of a face. The roof is shared by hull and turret. */
export function plateArmor(a: ArmorDef, part: 'hull' | 'turret', face: Face): number {
	if (face === 'top') return a.top
	if (part === 'turret') return face === 'front' ? a.tFront : face === 'rear' ? a.tRear : a.tSide
	return face === 'front' ? a.front : face === 'rear' ? a.rear : a.side
}

/** A point in a box's frame: across (+ = the vehicle's left), along (+ = forward) and up from the box bottom. */
function localPoint(box: OBB, x: number, y: number, z: number) {
	const dx = x - box.x
	const dz = z - box.z
	return { across: dx * box.cos - dz * box.sin, along: dx * box.sin + dz * box.cos, up: y - box.y0 }
}

/** Chance that a penetration of the turret front damages the gun, where the zone hit changes it. */
const GUN_CHANCE: Record<string, number> = { mantlet: COMBAT.mantletGunChance, cupola: 0 }

/** The plate a box hit lands on: part, face, the zone inside it and its nominal thickness; the modules behind it. */
export interface Plate {
	part: Part
	face: Face
	zone: Zone
	nominal: number
	/** Over the engine compartment (fire and engine damage). */
	engine: boolean
	/** Low on a rotating turret (the ring). */
	ring: boolean
}

export function plateAt(tank: Tank, h: BoxHit): Plate {
	const a = tank.def.armor
	const face = faceOf(tank, h)
	if (h.part === 'cupola') {
		const nominal = face === 'top' ? a.top : a.tSide * ZONES.cupola
		return { part: 'turret', face, zone: 'cupola', nominal, engine: false, ring: false }
	}
	return h.part === 'turret' ? turretPlate(tank, h, face) : hullPlate(tank, h, face)
}

/** A vehicle with Schürzen on its hull or turret: HE and its fragments do less to it. */
export const skirted = (t: Tank) => !!t.def.shape.hullLook.skirts || !!t.def.shape.turretLook?.skirts

/** × the chance to break a track: Schürzen over the upper run keep shells and fragments off much of it. */
export const trackGuard = (t: Tank) => (t.def.shape.hullLook.skirts ? ZONES.screenTrack : 1)

/** Turret (or casemate): the mantlet in the middle of the front, Schürzen around it, the ring low down. */
function turretPlate(tank: Tank, h: BoxHit, face: Face): Plate {
	const a = tank.def.armor
	const s = tank.def.shape
	const p = localPoint(tank.turretBox, h.lx, h.ly, h.lz)
	const look = s.gunLook
	const mountY = s.tH * (s.turretLook?.mountY ?? (s.turret ? 0.5 : 0.55)) // as the model mounts the gun
	// A casemate's gun may stand off the centre line (`TurretLook.x`: ISU-152, StuG III); a turret's box moves with it
	const gunX = s.turret ? 0 : (s.turretLook?.x ?? 0)
	const mantlet =
		face === 'front' &&
		!!look &&
		look.mantlet !== 'none' &&
		Math.abs(p.across - gunX) < (s.tW * (look.mantletW ?? ZONES.mantletW)) / 2 &&
		Math.abs(p.up - mountY) < s.tH * ZONES.mantletBand
	const screen = !!s.turretLook?.skirts && (face === 'side' || face === 'rear')
	const zone: Zone = mantlet ? 'mantlet' : screen ? 'screen' : null
	const nominal = plateArmor(a, 'turret', face) * (mantlet ? ZONES.mantlet : 1)
	const ring = s.turret && face !== 'top' && p.up < s.tH * COMBAT.ringShare
	return { part: 'turret', face, zone, nominal, engine: false, ring }
}

/** Hull: the lower front plate, the running gear low on the sides, Schürzen, the engine at the back. */
function hullPlate(tank: Tank, h: BoxHit, face: Face): Plate {
	const a = tank.def.armor
	const s = tank.def.shape
	const p = localPoint(tank.hullBox, h.lx, h.ly, h.lz)
	const top = tank.hullBox.y1 - tank.hullBox.y0
	const lower = face === 'front' && p.up < top * ZONES.lowerShare
	// Running gear: low side hits
	const tracks = face === 'side' && p.up < s.trackH + ZONES.trackMargin
	const screen = !!s.hullLook.skirts && face === 'side'
	const zone: Zone = lower ? 'lower' : screen ? 'screen' : null
	const nominal = lower ? (a.lowerFront ?? a.front * ZONES.lowerFront) : plateArmor(a, 'hull', face)
	// `along` is from the box's middle, which may lie off the hull's origin
	const sil = tank.view.silhouette
	const along = p.along + (sil.z0 + sil.z1) / 2
	const engine = face === 'rear' || (face === 'side' && along < s.hullL * (COMBAT.engineShare - 0.5))
	return { part: tracks ? 'tracks' : 'hull', face, zone, nominal, engine, ring: false }
}

/**
 * Angle rules: a ricochet beyond the shell's limit unless it overmatches (calibre ≥ 3 × plate); otherwise the angle
 * is normalised toward the plate normal and the effective thickness grows as 1 / cos.
 */
function slopeArmor(nominal: number, angle: number, shell: ShellSpec) {
	const am = shell.ammo
	const overmatch = shell.caliber >= nominal * COMBAT.overmatch
	if (!am.he && angle > am.ricochet && !overmatch) return { ricochet: true, effective: nominal, angle }
	const norm = overmatch ? am.normalization * COMBAT.overmatchNormalization : am.normalization
	const a = Math.max(0, angle - norm)
	return { ricochet: false, effective: nominal / Math.max(COMBAT.minSlopeCos, Math.cos(a)), angle: a }
}

/** Armour a shell along (dx, dy, dz) meets at a box hit, without dice: a Schürzen plate adds to it against AP. */
export function armorAt(tank: Tank, h: BoxHit, dx: number, dy: number, dz: number, shell: ShellSpec) {
	const plate = plateAt(tank, h)
	const len = Math.hypot(dx, dy, dz) || 1
	const cosA = Math.min(1, Math.abs((dx * h.nx + dy * h.ny + dz * h.nz) / len))
	const slope = slopeArmor(plate.nominal, Math.acos(cosA), shell)
	const screened = plate.zone === 'screen' && !slope.ricochet
	const effective = slope.effective + (screened && !shell.ammo.he ? ZONES.screen : 0)
	// HE bursts on the screen and never goes through
	const blocked = screened && shell.ammo.he
	return { ...plate, ...slope, effective, blocked }
}

const roll = (k: number) => 1 + (Math.random() * 2 - 1) * k
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]

/** Who sits behind the struck plate: the turret crew, the driver up front, driver and loader along the sides. */
function crewBehind(part: Part, face: Face, zone: Zone): readonly CrewRole[] {
	if (zone === 'cupola') return ['commander']
	if (part === 'turret') return ['commander', 'gunner', 'loader']
	if (part === 'tracks' || face === 'rear') return []
	if (face === 'front') return ['driver']
	if (face === 'top') return ['commander', 'gunner', 'loader', 'driver']
	return ['driver', 'loader']
}

/** Chance a penetration wounds a man behind the plate: most behind the cupola, less behind a screen. */
function woundChance(zone: Zone) {
	return zone === 'cupola' ? ZONES.cupolaWound : CREW.hitChance * (zone === 'screen' ? ZONES.screenGuard : 1)
}

/** The rack sits low along the hull sides and in the turret bustle. */
function rackRoll(part: Part, face: Face, zone: Zone): HitResult['ammoRack'] {
	const turret = part === 'turret' && zone !== 'cupola' && (face === 'side' || face === 'rear')
	const exposed = (part === 'hull' && face === 'side') || turret
	if (!exposed) return null
	// Behind Schürzen the shell has lost some of its punch and the splinters are fewer
	const r = Math.random() / (zone === 'screen' ? ZONES.screenGuard : 1)
	return r < COMBAT.ammoRackChance ? 'boom' : r < COMBAT.ammoRackChance + COMBAT.rackDamageChance ? 'damaged' : null
}

/** Segment vs the tank's boxes. Returns the earliest hit and resolves armour (with dice rolls). */
export function testShell(
	tank: Tank,
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number,
	shell: ShellSpec,
): HitResult | null {
	const h = hitBoxes(tank, ax, ay, az, bx, by, bz)
	if (!h) return null
	const plate = armorAt(tank, h, bx - ax, by - ay, bz - az, shell)
	const { part, face, zone, nominal, ricochet, effective, angle, blocked } = plate
	const pen = shell.pen * roll(COMBAT.penRng)
	const penetrated = !ricochet && !blocked && pen >= effective
	let damage = 0
	if (penetrated) damage = shell.dmg * roll(COMBAT.dmgRng)
	else if (shell.ammo.he && !ricochet) {
		const raw = shell.dmg * COMBAT.heNonPenFactor * roll(COMBAT.dmgRng) - effective * COMBAT.heArmorFactor
		damage = Math.max(0, raw) * (blocked ? ZONES.screenHe : 1)
	}
	let tracked = false
	if (part === 'tracks') {
		damage *= COMBAT.trackAbsorb
		tracked = Math.random() < COMBAT.trackHitChance * trackGuard(tank)
	}
	const engineHit = penetrated && plate.engine
	const fire = engineHit && Math.random() < COMBAT.engineFireChance
	const engine = engineHit && !fire && Math.random() < COMBAT.engineHitChance
	const ring = penetrated && plate.ring && Math.random() < COMBAT.ringChance
	// The mantlet is the gun's own shield; the cupola sits above it and has nothing to do with it
	const gunChance = GUN_CHANCE[String(zone)] ?? COMBAT.gunDamageChance
	const gunHit = penetrated && part === 'turret' && face === 'front' && Math.random() < gunChance
	const seats = penetrated ? crewBehind(part, face, zone) : []
	const crew = seats.length && Math.random() < woundChance(zone) ? pick(seats) : null
	const ammoRack = penetrated ? rackRoll(part, face, zone) : null
	return {
		t: h.t,
		x: h.x,
		y: h.y,
		z: h.z,
		part,
		face: part === 'tracks' ? 'side' : face,
		zone,
		nominal,
		effective,
		angle,
		penetrated,
		ricochet,
		damage,
		tracked,
		fire,
		gunHit,
		engine,
		ring,
		crew,
		crew2: null,
		frag: false,
		ammoRack,
	}
}

/** Armour `me`'s shell would meet at tank `t`, from the facing (hull and turret plates averaged). */
export function estimateArmor(me: Tank, t: Tank): number {
	const dx = me.pos.x - t.pos.x
	const dz = me.pos.z - t.pos.z
	const l = Math.hypot(dx, dz) || 1
	const c = (dx * t.fx + dz * t.fz) / l
	const a = t.def.armor
	const nominal = c > 0.5 ? (a.front + a.tFront) / 2 : c < -0.5 ? (a.rear + a.tRear) / 2 : (a.side + a.tSide) / 2
	const cosA = c > 0.5 || c < -0.5 ? Math.abs(c) : Math.sqrt(Math.max(0, 1 - c * c))
	return nominal / Math.max(0.35, cosA)
}

/** Reticle colour class for `me` aiming at `t`: green / orange / red by the chance to penetrate. */
export function reticleClass(me: Tank, t: Tank): 'green' | 'orange' | 'red' {
	const eff = estimateArmor(me, t)
	const p = me.ammoDef.he ? (me.shellPen >= eff ? 1 : 0.5) : penChance(me.shellPen, eff)
	return p > 0.7 ? 'green' : p > 0.3 ? 'orange' : 'red'
}

interface Point {
	x: number
	y: number
	z: number
}

/**
 * The plate under the reticle: a shell from `from` (the muzzle) toward `at` (where the reticle sits on `t`),
 * with `me`'s current shell. Null when that line misses `t` (then the facing estimate stands in).
 */
export function aimedArmor(me: Tank, t: Tank, from: Point, at: Point) {
	const dx = at.x - from.x
	const dy = at.y - from.y
	const dz = at.z - from.z
	const k = 1 + COMBAT.aimPast / (Math.hypot(dx, dy, dz) || 1)
	const h = hitBoxes(t, from.x, from.y, from.z, from.x + dx * k, from.y + dy * k, from.z + dz * k)
	if (!h) return null
	const shell = { pen: me.shellPen, dmg: me.shellDmg, caliber: me.def.gun.caliber, ammo: me.ammoDef }
	return armorAt(t, h, dx, dy, dz, shell)
}

/** Reticle colour class from the plate under the reticle (see `aimedArmor`). */
export function plateClass(me: Tank, plate: NonNullable<ReturnType<typeof aimedArmor>>): 'green' | 'orange' | 'red' {
	if (plate.ricochet || plate.blocked) return me.ammoDef.he && !plate.ricochet ? 'orange' : 'red'
	const p = me.ammoDef.he ? (me.shellPen >= plate.effective ? 1 : 0.5) : penChance(me.shellPen, plate.effective)
	return p > 0.7 ? 'green' : p > 0.3 ? 'orange' : 'red'
}

/** Rough chance (0..1) that a shell with `pen` beats `effective` armour, for the reticle colour. */
export function penChance(pen: number, effective: number): number {
	const lo = pen * (1 - COMBAT.penRng)
	const hi = pen * (1 + COMBAT.penRng)
	if (effective <= lo) return 1
	if (effective >= hi) return 0
	return (hi - effective) / (hi - lo)
}
