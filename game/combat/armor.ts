import * as THREE from 'three'
import { COMBAT, CREW, ZONES, type AmmoDef, type ArmorDef, type CrewRole, type ShapeDef } from '../config'
import { AXIS_Y, pickOne as pick } from '../core/math'
import type { OBB } from '../world/obb'
import type { Tank } from '../tank/tank'
import type { ArmorSpot, SpotZone } from '../tank/model/builder'
import { barrelHit, barrelStrike } from './barrel'
import { clipHull } from './hullClip'
import { roundAngle } from './roundTurret'

export type Face = 'front' | 'side' | 'rear' | 'top'
/** What a shell strikes: `gun` is the barrel itself, ahead of its mount. */
export type Part = 'hull' | 'turret' | 'tracks' | 'gun'
/**
 * A spot inside a part with its own armour: the lower front plate, the gun mantlet, the cupola, Schürzen, the turret
 * ring's band, and the details the model draws on the plates (`SpotZone`: the driver's hatch, the bow machine gun,
 * spare track links, the engine deck).
 */
export type Zone = 'lower' | 'mantlet' | 'cupola' | 'screen' | 'ring' | SpotZone | null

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
	part: 'hull' | 'turret' | 'cupola' | 'gun'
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
/** The hull's heading as a reused vector (overwritten by the next call). */
export function hullForward(t: Tank) {
	fwdTmp.x = t.fx
	fwdTmp.z = t.fz
	return fwdTmp
}

const PARTS = ['hull', 'turret', 'cupola', 'bay'] as const
const BOX_OF = { hull: 'hullBox', turret: 'turretBox', cupola: 'cupolaBox', bay: 'bayBox' } as const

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
	// The barrel stands out of the boxes: a shell that meets it first goes no further
	const tb = barrelHit(tank, ax, ay, az, bx, by, bz)
	if (tb >= 0 && (best < 0 || tb < best)) {
		best = tb
		part = 'gun'
		nx = ny = nz = 0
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
function plateArmor(a: ArmorDef, part: 'hull' | 'turret', face: Face): number {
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
interface Plate {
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
	// The barrel has no plate: the turret front stands in for what HE bursting on it meets
	if (h.part === 'gun')
		return { part: 'gun', face: 'front', zone: null, nominal: a.tFront, engine: false, ring: false }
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

/**
 * The detail drawn at a point of a face (`ArmorSpot`: `a` and `b` as its face reads them; `across` tells the side
 * plate), or null.
 */
function spotAt(spots: readonly ArmorSpot[], face: Face, a: number, b: number, across: number): SpotZone | null {
	for (const s of spots) {
		if (s.face !== face || a < s.a0 || a > s.a1 || b < s.b0 || b > s.b1) continue
		if (s.side && s.side * across < 0) continue
		return s.zone
	}
	return null
}

/** A point of the turret's (casemate's) front plate, `across` and `up` in its box, is on the gun mantlet. */
function onMantlet(s: ShapeDef, across: number, up: number): boolean {
	const look = s.gunLook
	if (!look || look.mantlet === 'none') return false
	const mountY = s.tH * (s.turretLook?.mountY ?? (s.turret ? 0.5 : 0.55)) // as the model mounts the gun
	// A casemate's gun may stand off the centre line (`TurretLook.x`: ISU-152, StuG III); a turret's box moves with it
	const gunX = s.turret ? 0 : (s.turretLook?.x ?? 0)
	const half = (s.tW * (look.mantletW ?? ZONES.mantletW)) / 2
	return Math.abs(across - gunX) < half && Math.abs(up - mountY) < s.tH * ZONES.mantletBand
}

/** Turret (or casemate): the mantlet in the middle of the front, Schürzen around it, the ring low down. */
function turretPlate(tank: Tank, h: BoxHit, face: Face): Plate {
	const a = tank.def.armor
	const s = tank.def.shape
	const p = localPoint(tank.turretBox, h.lx, h.ly, h.lz)
	const mantlet = face === 'front' && onMantlet(s, p.across, p.up)
	const screen = !!s.turretLook?.skirts && (face === 'side' || face === 'rear')
	const ring = s.turret && face !== 'top' && p.up < s.tH * COMBAT.ringShare
	// The ring itself: the narrow band at the turret's foot, where the plate is thinner and the ring right behind it
	const band = ring && p.up < Math.max(ZONES.ringBandMin, s.tH * ZONES.ringBand)
	// Spare links hung on a rotating turret's sides (a casemate's details are the hull's)
	const spot = s.turret && face === 'side' ? spotAt(tank.view.spots.turret, face, p.along, p.up, p.across) : null
	const zone: Zone = mantlet ? 'mantlet' : screen ? 'screen' : band ? 'ring' : spot
	const k = zone === 'mantlet' ? ZONES.mantlet : zone === 'ring' ? ZONES.ring : 1
	const nominal = plateArmor(a, 'turret', face) * k + (zone === 'links' ? ZONES.links : 0)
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
	// `along` is from the box's middle, which may lie off the hull's origin
	const sil = tank.view.silhouette
	const along = p.along + (sil.z0 + sil.z1) / 2
	// What the model drew there: across and up on the front and rear, along and up on a side, across and along on the roof
	const sa = face === 'side' ? along : p.across
	const sb = face === 'top' ? along : p.up
	const spot = tracks ? null : spotAt(tank.view.spots.hull, face, sa, sb, p.across)
	const links = spot === 'links'
	// Links hang over whatever plate is there; a hatch or a machine gun is told only on the upper plate
	const zone: Zone = links ? 'links' : lower ? 'lower' : (spot ?? (screen ? 'screen' : null))
	const plate = lower ? (a.lowerFront ?? a.front * ZONES.lowerFront) : plateArmor(a, 'hull', face)
	const k = zone === 'visor' ? ZONES.visor : zone === 'mg' ? ZONES.mg : 1
	const nominal = plate * k + (links ? ZONES.links : 0)
	// The engine: behind the rear plate and the rear of the sides, and under its deck from above
	const engine =
		face === 'rear' || (face === 'side' && along < s.hullL * (COMBAT.engineShare - 0.5)) || zone === 'deck'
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
function armorAt(tank: Tank, h: BoxHit, dx: number, dy: number, dz: number, shell: ShellSpec) {
	const plate = plateAt(tank, h)
	if (plate.part === 'gun') return { ...plate, ricochet: false, effective: plate.nominal, angle: 0, blocked: false }
	const len = Math.hypot(dx, dy, dz) || 1
	const cosA = Math.min(1, Math.abs((dx * h.nx + dy * h.ny + dz * h.nz) / len))
	let angle = Math.acos(cosA)
	const round = h.part === 'turret' && plate.face !== 'top' && tank.def.shape.turret
	if (round && tank.def.shape.turretLook?.kind === 'round') angle = roundAngle(tank.turretBox, h, dx, dz, len, angle)
	const slope = slopeArmor(plate.nominal, angle, shell)
	const screened = plate.zone === 'screen' && !slope.ricochet
	const effective = slope.effective + (screened && !shell.ammo.he ? ZONES.screen : 0)
	// HE bursts on the screen and never goes through
	const blocked = screened && shell.ammo.he
	return { ...plate, ...slope, effective, blocked }
}

const roll = (k: number) => 1 + (Math.random() * 2 - 1) * k

/** Who sits behind the struck plate: the turret crew, the driver up front, driver and loader along the sides. */
function crewBehind(part: Part, face: Face, zone: Zone): readonly CrewRole[] {
	if (zone === 'cupola') return ['commander']
	if (zone === 'visor') return ['driver']
	if (part === 'turret') return ['commander', 'gunner', 'loader']
	if (part === 'tracks' || face === 'rear' || zone === 'deck') return []
	if (face === 'front') return ['driver']
	if (face === 'top') return ['commander', 'gunner', 'loader', 'driver']
	return ['driver', 'loader']
}

/** Chance a penetration wounds a man behind the plate: most behind the cupola or the driver's hatch, less behind a screen. */
function woundChance(zone: Zone) {
	if (zone === 'cupola') return ZONES.cupolaWound
	if (zone === 'visor') return ZONES.visorWound
	return CREW.hitChance * (zone === 'screen' ? ZONES.screenGuard : 1)
}

/** A shell through the ring's own band jams it far more often than one through the turret's foot above it, and does more. */
const ringJam = (zone: Zone) => (zone === 'ring' ? ZONES.ringJam : COMBAT.ringChance)
const ringDamage = (zone: Zone) => (zone === 'ring' ? ZONES.ringDamage : 1)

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
	if (plate.part === 'gun') return barrelStrike(tank, h, plate.nominal, shell, roll(COMBAT.dmgRng))
	const { part, face, zone, nominal, ricochet, effective, angle, blocked } = plate
	const pen = shell.pen * roll(COMBAT.penRng)
	const penetrated = !ricochet && !blocked && pen >= effective
	let damage = 0
	if (penetrated) damage = shell.dmg * roll(COMBAT.dmgRng) * ringDamage(zone)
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
	const ring = penetrated && plate.ring && Math.random() < ringJam(zone)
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
	return nominal / Math.max(COMBAT.guessSlopeCos, cosA)
}

type ReticleClass = 'green' | 'orange' | 'red'

/** The reticle's colour for `me`'s shell against `effective` armour: by the chance to penetrate (HE: half, short of it). */
function penClass(me: Tank, effective: number): ReticleClass {
	const p = me.ammoDef.he ? (me.shellPen >= effective ? 1 : 0.5) : penChance(me.shellPen, effective)
	return p > 0.7 ? 'green' : p > 0.3 ? 'orange' : 'red'
}

/** Reticle colour class for `me` aiming at `t`, from its facing. */
export function reticleClass(me: Tank, t: Tank): ReticleClass {
	return penClass(me, estimateArmor(me, t))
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
export function plateClass(me: Tank, plate: NonNullable<ReturnType<typeof aimedArmor>>): ReticleClass {
	// The barrel: the shell stops there, the gun may be damaged
	if (plate.part === 'gun') return 'orange'
	if (plate.ricochet || plate.blocked) return me.ammoDef.he && !plate.ricochet ? 'orange' : 'red'
	return penClass(me, plate.effective)
}

/** Rough chance (0..1) that a shell with `pen` beats `effective` armour, for the reticle colour. */
export function penChance(pen: number, effective: number): number {
	const lo = pen * (1 - COMBAT.penRng)
	const hi = pen * (1 + COMBAT.penRng)
	if (effective <= lo) return 1
	if (effective >= hi) return 0
	return (hi - effective) / (hi - lo)
}
