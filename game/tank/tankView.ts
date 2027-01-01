import * as THREE from 'three'
import {
	GRAVITY,
	PAINTS,
	SIEGE,
	TANK_LOOK,
	TANK_PAINT,
	TANK_VIEW,
	type Nation,
	type PaintId,
	type PaintSeason,
	type TankDef,
	ZONES,
} from '../config'
import { battlePaint } from './paint'
import { AXIS_X, AXIS_Y } from '../core/math'
import { C, TankBuilder, hullDims, outlineTopAt, weatherPainter, type ArmorSpot } from './model/builder'
import { buildGun } from './model/gun'
import { buildHull } from './model/hull'
import { addMarkings } from './model/markings'
import { contactShade, shadeRecesses, sootMuzzle } from './model/shading'
import { paintTexture, scrollTracks, surfaceTexture, tankSurface, trackTexture } from './model/textures'
import { buildTracks } from './model/tracks'
import { buildCasemate, buildTurret, turretLook } from './model/turret'
import { hullSilhouette, silhouetteTop, type HullSilhouette } from './model/silhouette'
import { buildMgTurret, railAntenna } from './model/subTurrets'
// [air] import { buildPlane } from './model/plane'
import { wheelGeometry, wheelLayout, type Wheel } from './model/wheels'

const { wreckColor, blownUp, blownOut, recoilPerMm, recoilLimits, recoilTime, mgArc: MG_ARC } = TANK_VIEW
const ONE = new THREE.Vector3(1, 1, 1)

/** Road wheel geometry by disc colour: one per nation and season, shared by every tank and never disposed. */
const wheels = new Map<string, THREE.BufferGeometry>()
function sharedWheel(color: THREE.ColorRepresentation): THREE.BufferGeometry {
	const key = new THREE.Color(color).getHexString()
	let g = wheels.get(key)
	if (!g) wheels.set(key, (g = wheelGeometry(new THREE.Color(color))))
	return g
}

/**
 * Procedural WW2 tank: hull from a side profile, turret or casemate, gun, running gear, nation paint and markings.
 * Scene graph: group (hull, casemate) → turret (yaws; on a casemate only the gun's pivot) → gun (pitches).
 * One material per tank (hit flash, wreck paint) over the shared paint texture of its nation and the season, and
 * one for its tracks, whose link texture runs with each track.
 */
export class TankView {
	readonly group = new THREE.Group()
	readonly turret = new THREE.Group()
	readonly gun = new THREE.Group()
	/** Muzzle point in the gun frame. */
	readonly muzzleLocal: THREE.Vector3
	readonly hullTop: number
	readonly turretY: number
	/** The hull's hit box along the hull and its top line (`hullSilhouette`). */
	readonly silhouette: HullSilhouette
	/**
	 * The details the armour knows (`ArmorSpot`), as the model drew them: on the hull, in its frame (the origin on
	 * the ground under its centre), and on a rotating turret, in the turret's (its ring).
	 */
	readonly spots: { hull: readonly ArmorSpot[]; turret: readonly ArmorSpot[] }
	/**
	 * The barrel as shells meet it (`barrelHit` in `combat/barrel.ts`), null when it is not struck apart from its mount
	 * (a short one, a rocket launcher): the turret's pivot in the hull's frame (`px`, `py`, `pz`), the trunnions in the
	 * turret's (`gy` up, `gz` forward), the bore `y` over them, struck `from` … `to` m along it within `r` m.
	 */
	readonly barrelLine: {
		px: number
		py: number
		pz: number
		gy: number
		gz: number
		y: number
		from: number
		to: number
		r: number
	} | null
	/** m from the vehicle's middle to past the muzzle: how near a shell's path must come to be tried on the barrel. */
	readonly barrelReach: number
	/** The soft shade on the ground under the hull; none where nothing is drawn. */
	contact: THREE.Mesh | null = null
	private readonly material: THREE.MeshStandardMaterial
	/**
	 * The same paint for the road wheels: an InstancedMesh needs its own shader program, and sharing one material
	 * with plain meshes makes three.js look the program up again on every draw.
	 */
	private readonly wheelMaterial: THREE.MeshStandardMaterial
	private trackMaterial: THREE.MeshStandardMaterial | null = null
	/** Distance run by the left (x) and the right (y) track, in tiles of the link texture. */
	private readonly trackScroll = { value: new THREE.Vector2() }
	private trackTiles = 0
	// [no-air] begin
	private readonly wheels: THREE.InstancedMesh
	private readonly wheelList: Wheel[]
	// [no-air] end
	// [air] private wheels: THREE.InstancedMesh
	// [air] private wheelList: Wheel[]
	private readonly owned: THREE.BufferGeometry[] = []
	private readonly tmpM = new THREE.Matrix4()
	private readonly tmpQ = new THREE.Quaternion()
	private readonly tmpV = new THREE.Vector3()
	private readonly tmpS = new THREE.Vector3()
	private readonly flipQ = new THREE.Quaternion().setFromAxisAngle(AXIS_Y, Math.PI)
	/** The hull on the ground, without the rocking of its springs: what the gun is laid and fired from. */
	private readonly hullMatrix = new THREE.Matrix4()
	private readonly gunMatrix = new THREE.Matrix4()
	/** Metres run by the left and the right track. */
	private readonly travelled = [0, 0]
	private flashTimer = 0
	/** The gun's own mesh: it slides along the barrel on recoil, the pivot (and the muzzle point) stay put. */
	private readonly barrel: THREE.Mesh
	// [no-air] begin
	private readonly recoilLength: number
	// [no-air] end
	// [air] private recoilLength: number
	/** 1 right after a shot, running down to 0 as the barrel returns. */
	private recoilLeft = 0
	private spun = false
	/** Where the turret sits on the hull. */
	private readonly turretHome = new THREE.Vector3()
	/** The hull's own mesh (a siege mortar lets it down onto the ground). */
	private readonly hullMesh: THREE.Mesh
	/** Machine-gun turrets on the hull (T-28), each with the side it stands on (+1 left). */
	private readonly mgTurrets: { group: THREE.Group; side: number }[] = []
	/** A turret in the air after the ammunition went up (velocity and spin in the hull frame). */
	private flight: { v: THREE.Vector3; w: THREE.Vector3 } | null = null
	/** s since its ammunition began to burn out through the hatch (`TANK_VIEW.torch`); Infinity: it does not. */
	torch = Infinity
	// [air] /** An aircraft's propeller (it spins with the engine) and its bomb (gone while it is not aboard). */
	// [air] private prop: THREE.Mesh | null = null
	// [air] private bombMesh: THREE.Mesh | null = null

	constructor(
		readonly def: TankDef,
		nation: Nation,
		seed: number,
		season: PaintSeason = 'summer',
		/** The paint job (`PAINTS`); by default the one its nation goes into a battle in on a map of that season. */
		readonly paint: PaintId = battlePaint(def, season),
	) {
		const s = def.shape
		const base = C.paint
		const dims = hullDims(s)
		const layout = wheelLayout(dims)
		this.hullTop = dims.top
		this.turretY = dims.top
		this.silhouette = hullSilhouette(dims, layout.track)
		const relief = surfaceTexture()
		this.material = new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: TANK_LOOK.roughness,
			metalness: 0.15,
			map: paintTexture(paint, season === 'winter'),
			bumpMap: relief,
			bumpScale: TANK_PAINT.bumpScale,
			roughnessMap: relief,
		})
		tankSurface(this.material, TANK_LOOK.bake)
		this.wheelMaterial = this.material.clone()
		tankSurface(this.wheelMaterial, false)
		// [air] this.wheelList = []
		// [air] this.wheels = new THREE.InstancedMesh(sharedWheel(PAINTS[paint].base), this.wheelMaterial, 0)
		// [air] this.recoilLength = 0
		// [air]
		// [air] if (def.air) {
		// [air] 	// An aircraft: its airframe, a propeller and a bomb; the guns' frame stands at their muzzles, along the nose
		// [air] 	const parts = buildPlane(def, nation, () => new TankBuilder(weatherPainter(season, seed)))
		// [air] 	this.hullTop = 0.9
		// [air] 	this.turretY = 0
		// [air] 	this.silhouette = { z0: -s.hullL / 2, z1: s.hullL / 2, tops: null }
		// [air] 	this.spots = { hull: [], turret: [] }
		// [air] 	this.barrelLine = null
		// [air] 	this.barrelReach = 0
		// [air] 	this.muzzleLocal = new THREE.Vector3()
		// [air] 	this.turret.position.copy(parts.muzzle)
		// [air] 	this.hullMesh = this.mesh(parts.body, true)
		// [air] 	this.barrel = new THREE.Mesh()
		// [air] 	this.gun.add(this.barrel)
		// [air] 	this.turret.add(this.gun)
		// [air] 	this.prop = this.mesh(parts.prop)
		// [air] 	this.prop.position.copy(parts.hub)
		// [air] 	this.bombMesh = this.mesh(parts.bomb)
		// [air] 	this.bombMesh.position.copy(parts.bombAt)
		// [air] 	this.group.add(this.hullMesh, this.turret, this.prop, this.bombMesh)
		// [air] 	return
		// [air] }
		// [air]
		const body = new TankBuilder(weatherPainter(season, seed))
		const turret = new TankBuilder(weatherPainter(season, seed + 3, dims.top))
		const gun = new TankBuilder(weatherPainter(season, seed + 5, dims.top + s.tH / 2))
		buildHull(body, dims, base, layout, nation)
		this.muzzleLocal = buildGun(gun, def, base)
		addMarkings(body, turret, dims, nation)
		let turretMesh: THREE.Mesh | null = null

		// A turret carries the gun round; a casemate is part of the hull and only the gun traverses, about its mount.
		if (s.turret || s.launcher) {
			const mount = buildTurret(turret, s, base)
			this.turret.position.set(s.turret ? (turretLook(s).x ?? 0) : 0, dims.top, s.tZ)
			this.gun.position.set(0, mount.y, mount.z)
			if (turretLook(s).railAntenna) railAntenna(turret, s)
			turretMesh = this.mesh(turret)
			this.turret.add(turretMesh)
		} else {
			const mount = buildCasemate(body, s, dims.top, base)
			// The gun mount may stand off the centre line (ISU-152: to the right)
			this.turret.position.set(turretLook(s).x ?? 0, dims.top, mount.z)
			this.gun.position.set(0, mount.y - dims.top, 0)
		}
		this.turretHome.copy(this.turret.position)
		this.spots = { hull: body.spots, turret: turret.spots }
		const m = this.muzzleLocal
		const struck = !s.launcher && m.z - ZONES.barrelFrom >= ZONES.barrelMin
		this.barrelLine = struck
			? {
					px: this.turret.position.x,
					py: this.turret.position.y,
					pz: this.turret.position.z,
					gy: this.gun.position.y,
					gz: this.gun.position.z,
					y: m.y,
					from: ZONES.barrelFrom,
					to: m.z,
					// A little over the drawn radius: a shell is not a point
					r: s.gunR + ZONES.barrelPad,
				}
			: null
		const line = this.barrelLine
		this.barrelReach = line ? Math.hypot(line.px, line.pz) + line.gz + line.to + ZONES.barrelSlack : 0
		this.turret.add(this.gun)
		this.barrel = this.mesh(gun)
		this.gun.add(this.barrel)
		this.recoilLength = THREE.MathUtils.clamp(def.gun.caliber * recoilPerMm, ...recoilLimits)
		const hull = this.mesh(body, true)
		this.hullMesh = hull
		this.group.add(hull, this.turret)
		this.buildMgTurrets(dims, base, season, seed)
		if (TANK_LOOK.bake) {
			this.shade(hull.geometry, turretMesh?.geometry ?? null, this.barrel.geometry)
			this.contact = contactShade(s.hullW, s.hullL)
			this.group.add(this.contact)
		}

		if (layout.track) this.group.add(this.buildTracks(layout.track, s.hullW / 2 - dims.trackW / 2, dims.trackW))
		this.wheelList = layout.wheels
		const wheel = sharedWheel(PAINTS[paint].base)
		// No shadow of their own: they sit inside the hull's and the tracks' shadow
		// [air] this.wheels.dispose()
		this.wheels = new THREE.InstancedMesh(wheel, this.wheelMaterial, this.wheelList.length)
		this.group.add(this.wheels)
		this.spin(0)
	}

	/**
	 * The shade the parts cast into each other's recesses, as they stand with the turret ahead, and the soot of the
	 * muzzle.
	 */
	private shade(hull: THREE.BufferGeometry, turret: THREE.BufferGeometry | null, gun: THREE.BufferGeometry) {
		const id = this.def.id
		const t = this.turret.position
		const g = this.gun.position
		const back = (v: THREE.Vector3) => v.clone().negate()
		shadeRecesses(`${id}:hull`, hull, 0, turret ? [{ geo: turret, offset: t }] : [])
		if (turret) {
			shadeRecesses(`${id}:turret`, turret, t.y, [
				{ geo: hull, offset: back(t) },
				{ geo: gun, offset: g },
			])
		}
		shadeRecesses(`${id}:gun`, gun, t.y + g.y, [
			turret ? { geo: turret, offset: back(g) } : { geo: hull, offset: back(t).sub(g) },
		])
		if (!this.def.shape.launcher) sootMuzzle(gun, this.muzzleLocal.z)
	}

	/** The machine-gun turrets of `HullLook.mgTurrets`, each in its own frame on the deck so that it can turn. */
	private buildMgTurrets(dims: ReturnType<typeof hullDims>, base: THREE.Color, season: PaintSeason, seed: number) {
		const mg = dims.shape.hullLook.mgTurrets
		if (!mg) return
		const y = outlineTopAt(dims.outline, mg.z)
		for (const side of [1, -1]) {
			const tb = new TankBuilder(weatherPainter(season, seed + 7 + side, y))
			buildMgTurret(tb, mg.r, mg.h, base)
			const group = new THREE.Group()
			group.position.set(side * mg.x, y, mg.z)
			group.add(this.mesh(tb))
			this.group.add(group)
			this.mgTurrets.push({ group, side })
		}
	}

	/** Both track bands: one mesh whose link texture is shifted per side as the tracks run. */
	private buildTracks(run: NonNullable<ReturnType<typeof wheelLayout>['track']>, x: number, w: number): THREE.Mesh {
		const { geometry, tilesPerMetre } = buildTracks(run, x, w)
		this.trackTiles = tilesPerMetre
		const links = trackTexture()
		const material = new THREE.MeshStandardMaterial({
			map: links,
			bumpMap: links,
			bumpScale: 2,
			roughness: 0.85,
			metalness: 0.15,
		})
		material.onBeforeCompile = (shader) => scrollTracks(shader, this.trackScroll)
		this.trackMaterial = material
		this.owned.push(geometry)
		const mesh = new THREE.Mesh(geometry, material)
		mesh.castShadow = true
		mesh.receiveShadow = true
		return mesh
	}

	private mesh(b: TankBuilder, receiveShadow = false): THREE.Mesh {
		const m = new THREE.Mesh(b.build(), this.material)
		m.castShadow = true
		m.receiveShadow = receiveShadow
		this.owned.push(m.geometry)
		return m
	}

	/**
	 * Advance the left and the right track by so many metres (one number: both alike): the road wheels turn and the
	 * links run. A standing tank costs nothing: the buffers are rewritten only when the tracks move.
	 */
	spin(left: number, right = left) {
		if (left === 0 && right === 0 && this.spun) return
		this.spun = true
		const run = this.travelled
		run[0] += left
		run[1] += right
		this.trackScroll.value.set((run[0] * this.trackTiles) % 1, (run[1] * this.trackTiles) % 1)
		this.wheelList.forEach((w, i) => {
			this.tmpQ.setFromAxisAngle(AXIS_X, run[w.side > 0 ? 0 : 1] / w.r)
			if (w.side < 0) this.tmpQ.premultiply(this.flipQ)
			this.tmpM.compose(this.tmpV.set(w.x, w.y, w.z), this.tmpQ, this.tmpS.set(w.w, w.r, w.r))
			this.wheels.setMatrixAt(i, this.tmpM)
		})
		this.wheels.instanceMatrix.needsUpdate = true
	}

	/**
	 * The model's parts for its plan (the vehicle panel's diagram): geometry in the part's own frame and where that
	 * frame stands on the hull, the turret's and the gun's at their mount with the turret ahead.
	 */
	planParts() {
		const mesh = (o: THREE.Object3D) => o.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh)
		return {
			hull: this.hullMesh.geometry,
			/** The machine-gun turrets on the hull. */
			mounts: this.mgTurrets.map((m) => ({ geometry: mesh(m.group)?.geometry, at: m.group.position })),
			/** None on a casemate: it is part of the hull. */
			turret: mesh(this.turret)?.geometry,
			gun: this.barrel.geometry,
			/** The turret's (a casemate: the gun's) axis on the hull, and the gun's pivot in the turret's frame. */
			pivot: this.turretHome,
			gunAt: this.gun.position,
			wheels: this.wheelList as readonly Wheel[],
		}
	}

	/** How high the hull stands over its own ground at z m along it from the origin: the roof, or less over a low nose. */
	hullTopAt(z: number): number {
		return silhouetteTop(this.silhouette, this.hullTop, z)
	}

	setTurret(yaw: number, pitch: number) {
		this.turret.rotation.y = yaw
		this.gun.rotation.x = -pitch
		// The machine-gun turrets follow it round as far as the hull lets each turn: out to its own side and a little
		// across the nose
		const a = Math.atan2(Math.sin(yaw), Math.cos(yaw))
		for (const m of this.mgTurrets) {
			const [lo, hi] = m.side > 0 ? [-MG_ARC.across, MG_ARC.out] : [-MG_ARC.out, MG_ARC.across]
			m.group.rotation.y = THREE.MathUtils.clamp(a, lo, hi)
		}
	}

	/**
	 * Put the model in the world: the hull's pose on the ground (pitch nose up, roll left side up) plus the rocking
	 * of its springs. The rocking is drawn but never aimed with: `muzzle` and `breech` read the pose on the ground.
	 */
	place(pos: THREE.Vector3, pitch: number, yaw: number, roll: number, rockPitch = 0, rockRoll = 0) {
		const g = this.group
		g.position.copy(pos)
		g.rotation.set(-pitch, yaw, roll, 'YXZ')
		this.hullMatrix.compose(pos, this.tmpQ.setFromEuler(g.rotation), ONE)
		if (rockPitch !== 0 || rockRoll !== 0) g.rotation.set(-pitch - rockPitch, yaw, roll + rockRoll, 'YXZ')
	}

	/** The gun's frame in the world as the turret and the gun stand right now, on the unrocked hull. */
	private aimMatrix(): THREE.Matrix4 {
		this.turret.updateMatrix()
		this.gun.updateMatrix()
		return this.gunMatrix.multiplyMatrices(this.hullMatrix, this.turret.matrix).multiply(this.gun.matrix)
	}

	/** The gun's pivot in the world (the breech end of the barrel). */
	breech(out: THREE.Vector3) {
		return out.setFromMatrixPosition(this.aimMatrix())
	}

	/** World muzzle position and forward direction. */
	muzzle(out: THREE.Vector3, dir?: THREE.Vector3) {
		const m = this.aimMatrix()
		out.copy(this.muzzleLocal).applyMatrix4(m)
		if (dir) dir.set(0, 0, 1).transformDirection(m)
		return out
	}

	hitFlash() {
		this.flashTimer = TANK_VIEW.hitFlash
		for (const m of [this.material, this.wheelMaterial]) {
			m.emissive.set('#ff9955')
			m.emissiveIntensity = 0.6
		}
	}

	/** A siege mortar let down onto the ground, 0 … 1: the hull and the mortar on it sink between the tracks. */
	setUp(k: number) {
		const y = -SIEGE.drop * k
		this.hullMesh.position.y = y
		this.turret.position.y = this.turretHome.y + y
	}

	/** A shot: the barrel jumps back and runs out again (looks only: the muzzle point does not move). */
	recoil() {
		this.recoilLeft = 1
	}

	// [air] /** An aircraft: the propeller turns by `turn` rad; the bomb is shown while it is aboard. */
	// [air] airframe(turn: number, bomb: boolean) {
	// [air] 	if (this.prop) this.prop.rotation.z += turn
	// [air] 	if (this.bombMesh) this.bombMesh.visible = bomb
	// [air] }
	// [air]
	update(dt: number) {
		if (this.flight) this.fly(dt)
		if (this.torch < Infinity) this.torch += dt
		if (this.recoilLeft > 0) {
			this.recoilLeft = Math.max(0, this.recoilLeft - dt / recoilTime)
			this.barrel.position.z = -this.recoilLength * this.recoilLeft * this.recoilLeft
		}
		if (this.flashTimer <= 0) return
		this.flashTimer -= dt
		if (this.flashTimer <= 0) this.material.emissiveIntensity = this.wheelMaterial.emissiveIntensity = 0
	}

	/** Burnt-out wreck: dark paint, turret knocked askew. */
	setWreck(on: boolean) {
		this.material.color.set(on ? wreckColor : '#ffffff')
		this.wheelMaterial.color.set(on ? wreckColor : '#ffffff')
		this.trackMaterial?.color.set(on ? wreckColor : '#ffffff')
		this.flight = null
		this.torch = Infinity
		if (this.def.shape.turret) {
			this.turret.position.copy(this.turretHome)
			this.turret.rotation.set(0, this.turret.rotation.y, on ? 0.12 : 0)
			this.turret.position.y = this.turretY + (on ? 0.25 : 0)
		}
		if (on) this.gun.rotation.x = 0.25
	}

	/**
	 * The ammunition rack went up, one of two ways: the turret is thrown off, or it stays and the charges burn out
	 * through the roof in a jet of flame (`torch`; a casemate has no turret to throw). Only what is seen differs.
	 */
	cookOff() {
		if (this.def.shape.turret && Math.random() < TANK_VIEW.torch.toss) this.blowTurret()
		else this.torch = 0
	}

	/** The roof hatch the flame comes out of, in the world. */
	hatch(out: THREE.Vector3): THREE.Vector3 {
		const s = this.def.shape
		return this.turret.localToWorld(out.set(0, s.turret ? s.tH : 0.1, s.turret ? -s.tL * 0.12 : 0))
	}

	/** The turret flies off, tumbling. */
	blowTurret() {
		if (!this.def.shape.turret) return
		const a = Math.random() * Math.PI * 2
		const out = blownOut[0] + Math.random() * (blownOut[1] - blownOut[0])
		const up = blownUp[0] + Math.random() * (blownUp[1] - blownUp[0])
		const spin = () => (Math.random() - 0.5) * 7
		this.flight = {
			v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out),
			w: new THREE.Vector3(spin(), spin(), spin()),
		}
	}

	/** Ballistic tumble until the turret comes down on the hull roof or on the ground beside it. */
	private fly(dt: number) {
		const f = this.flight
		if (!f) return
		const t = this.turret
		const s = this.def.shape
		f.v.y -= GRAVITY * dt
		t.position.addScaledVector(f.v, dt)
		t.rotation.x += f.w.x * dt
		t.rotation.y += f.w.y * dt
		t.rotation.z += f.w.z * dt
		const overHull = Math.abs(t.position.x) < s.hullW / 2 && Math.abs(t.position.z) < s.hullL / 2
		const floor = overHull ? this.hullTop : 0
		if (f.v.y > 0 || t.position.y > floor + s.tH) return
		// Down: settle on its roof or on its ring, whichever way up it landed
		const flipped = Math.cos(t.rotation.x) * Math.cos(t.rotation.z) < 0
		t.rotation.x = (flipped ? Math.PI : 0) + 0.15 * Math.sign(Math.sin(t.rotation.x))
		t.rotation.z = 0.2 * Math.sign(Math.sin(t.rotation.z))
		t.position.y = floor + (flipped ? s.tH : 0)
		this.flight = null
	}

	dispose() {
		for (const g of this.owned) g.dispose()
		this.material.dispose()
		this.wheelMaterial.dispose()
		this.trackMaterial?.dispose()
		this.wheels.dispose()
	}
}
