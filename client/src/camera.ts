import * as THREE from 'three'
import type { Tank, WorldRefs } from '@game/tank/tank'
import { hitBoxes } from '@game/combat/armor'
import { CAMERA, HOWITZER } from '@game/config'
import { Spring } from '@game/core/spring'
import { howitzerSolve } from '@game/combat/ballistics'

const S = CAMERA.shake
const kickSpring = () => new Spring(S.kickFrequency, S.kickDamping)

/** A smooth tremble in −1..1: three sines that never line up, so it does not read as a hum. */
function tremble(t: number, phase: number): number {
	return (
		0.55 * Math.sin(t * S.frequency + phase) +
		0.3 * Math.sin(t * S.frequency * 1.73 + phase * 2.3) +
		0.15 * Math.sin(t * S.frequency * 2.91 + phase * 4.1)
	)
}

export type CamMode = 'chase' | 'sniper' | 'arty' | 'spectate'

/**
 * Third-person orbit camera with sniper zoom and the SPG satellite view. The reticle is always the screen centre;
 * `aimPoint` is where that ray meets the world and `aimedTank` is the tank under it (for the armour indicator).
 */
export class CameraRig {
	readonly camera: THREE.PerspectiveCamera
	mode: CamMode = 'chase'
	yaw = 0 // orbit heading (world), forward = (sin, 0, cos)
	pitch = CAMERA.pitch // positive = looking down
	distance = CAMERA.distance
	zoomLevel = 0
	aimPoint = new THREE.Vector3()
	aimedTank: Tank | null = null
	artyPoint = new THREE.Vector3()
	/** The artillery view straight from above (the `?view=top` overview), not along the shell's way. */
	artyTop = false
	/** The artillery view's angle above the horizon (rad), eased toward the shell's angle of fall. */
	private artyElev = Math.PI / 2
	private artyEased = false
	sensitivity = CAMERA.sensitivity
	/** × every shake and knock: a player's setting (0 = a steady camera). */
	shakeScale = 1
	/** Trauma, 0..1: the tremble is its square. */
	private shake = 0
	private shakeTime = 0
	/** The knock of an event with a direction: a push along the world x and z, the view thrown up, the horizon tilted. */
	private readonly kickX = kickSpring()
	private readonly kickZ = kickSpring()
	private readonly kickRise = kickSpring()
	private readonly kickTilt = kickSpring()
	private readonly kicks = [this.kickX, this.kickZ, this.kickRise, this.kickTilt]
	private pos = new THREE.Vector3()
	private look = new THREE.Vector3()
	private dir = new THREE.Vector3()
	private smoothPos = new THREE.Vector3()
	private initialized = false
	private wheelAcc = 0
	private wheelAt = 0
	private burstNotched = false
	private wheelLockUntil = 0
	/** The flight before a battle (`CAMERA.intro`): seconds left of it, and its length. */
	private introLeft = 0
	private introTotal = 0
	/** Held at the flight's start (`holdIntro`: a network battle's room, until the count) rather than flying. */
	private introHeld = false
	private readonly introLook = new THREE.Vector3()
	/** The flight after a battle (`CAMERA.outro`): seconds into it, −1 when it is not on. */
	private outroAt = -1

	constructor() {
		this.camera = // Far enough for the clouds in the far corner of their square (`CLOUDS.puffs.span`) from anywhere on the map
			this.camera = new THREE.PerspectiveCamera(CAMERA.fov, window.innerWidth / window.innerHeight, 0.5, 3000)
	}
	resize(w: number, h: number) {
		this.camera.aspect = w / h
		this.camera.updateProjectionMatrix()
	}
	/** Trauma without a direction: the camera trembles and settles. */
	addShake(a: number) {
		this.shake = Math.min(1, this.shake + a)
	}

	/**
	 * A knock along the world direction (dx, dz): the camera is thrown that way and swings back, and the horizon
	 * tilts when it came from the side. `rise` throws the view up as well (the player's own shot).
	 */
	knock(dx: number, dz: number, strength: number, rise = 0) {
		const l = Math.hypot(dx, dz)
		if (l > 1e-6) {
			this.kickX.kick((dx / l) * strength * S.push)
			this.kickZ.kick((dz / l) * strength * S.push)
			// Screen right is (−cos yaw, sin yaw): pushed to the right, the horizon drops on the right
			const side = (-dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw)) / l
			this.kickTilt.kick(-side * strength * S.tilt)
		}
		if (rise) this.kickRise.kick(rise * S.rise)
	}

	/** A blast of `power` (about 0..1.2) at a point in the world: trauma and a knock away from it, by the distance. */
	blast(x: number, y: number, z: number, power: number) {
		const c = this.camera.position
		const reach = S.blastReach[0] + S.blastReach[1] * power
		const d = Math.hypot(c.x - x, c.y - y, c.z - z)
		if (d >= reach) return
		const k = power * (1 - d / reach) ** 2
		this.addShake(k)
		this.knock(c.x - x, c.z - z, k * 0.8)
	}

	/** Mouse input for this frame. */
	turn(dx: number, dy: number, wheel: number, tank: Tank | null) {
		const notches = this.wheelNotches(wheel)
		if (this.mode === 'arty') {
			this.dragArtyPoint(dx, dy)
			// Wheel: height; one more notch out at the top returns to the chase view
			if (notches > 0 && this.distance >= CAMERA.artyHeight[1] - 0.5) {
				this.switchByWheel('chase', tank)
				return
			}
			if (wheel) {
				const h = this.distance * (1 + wheel * 0.0012)
				this.distance = THREE.MathUtils.clamp(h, CAMERA.artyHeight[0], CAMERA.artyHeight[1])
			}
			return
		}
		const sens = this.sensitivity * (this.mode === 'sniper' ? CAMERA.sniperSensitivity[this.zoomLevel] : 1)
		const sniper = this.mode === 'sniper'
		this.yaw -= dx * sens
		this.pitch = THREE.MathUtils.clamp(this.pitch + dy * sens, sniper ? -0.3 : -0.15, sniper ? 0.35 : 1.2)
		if (sniper) {
			// Wheel notches step the zoom; one more notch out at the widest returns to the chase view
			if (notches > 0 && this.zoomLevel === 0) this.switchByWheel('chase', tank)
			else if (notches) {
				this.zoomLevel = THREE.MathUtils.clamp(this.zoomLevel - notches, 0, CAMERA.sniperFov.length - 1)
			}
			return
		}
		if (wheel) {
			const d = this.distance * (1 + wheel * 0.001)
			this.distance = THREE.MathUtils.clamp(d, CAMERA.minDistance, CAMERA.maxDistance)
		}
		// A notch in at the closest orbit enters the aiming view: sniper scope, or the satellite view for a howitzer
		if (notches < 0 && this.distance <= CAMERA.minDistance + 0.01) {
			this.switchByWheel(tank?.def.gun.howitzer ? 'arty' : 'sniper', tank)
		}
	}

	/**
	 * Artillery view: the mouse drags the aim point across the ground 1:1 at the screen centre (one pixel = one pixel
	 * of ground there; the view is tilted, so a pixel up covers 1 / sin(elev) as much ground as a pixel across).
	 */
	private dragArtyPoint(dx: number, dy: number) {
		// Screen right is (−cos yaw, sin yaw) for a camera looking along (sin yaw, cos yaw); screen up is forward
		const k = (2 * this.artyRange() * Math.tan((this.camera.fov * Math.PI) / 360)) / window.innerHeight
		const kf = k / Math.max(0.3, Math.sin(this.artyElev))
		this.artyPoint.x += -dx * Math.cos(this.yaw) * k - dy * Math.sin(this.yaw) * kf
		this.artyPoint.z += dx * Math.sin(this.yaw) * k - dy * Math.cos(this.yaw) * kf
	}

	/** How far the artillery view stands from the aim point: the wheel's distance, closer for a flatter view. */
	private artyRange(): number {
		const A = CAMERA.artyTilt
		const share = Math.sin(this.artyElev) / Math.sin((A.fullElev * Math.PI) / 180)
		return this.distance * THREE.MathUtils.clamp(share, A.nearShare, 1)
	}

	/**
	 * Where the artillery view stands: heading from the gun to the aim point and the angle the shell falls at there
	 * (`howitzerSolve`), easing toward them; past the default distance the angle rises toward the overview's.
	 */
	private aimArtyView(dt: number, t: Tank) {
		const A = CAMERA.artyTilt
		const deg = Math.PI / 180
		const p = this.artyPoint
		const dx = p.x - t.pos.x
		const dz = p.z - t.pos.z
		const d = Math.hypot(dx, dz)
		let yaw = this.yaw
		let elev = this.artyElev
		if (this.artyTop) elev = Math.PI / 2 - 0.01
		else {
			if (d > A.nearGun) yaw = Math.atan2(dx, dz)
			const sol = howitzerSolve(d, p.y - (t.pos.y + t.view.hullTop), t.def.gun.elevMax)
			if (sol) elev = Math.atan2(Math.abs(sol.vy - HOWITZER.gravity * sol.time), sol.vx)
			const [, far, def] = CAMERA.artyHeight
			const up = THREE.MathUtils.smoothstep(this.distance, def, far)
			elev = Math.max(A.minElev * deg, THREE.MathUtils.lerp(elev, A.topElev * deg, up))
		}
		if (!this.artyEased) {
			this.yaw = yaw
			this.artyElev = elev
			this.artyEased = true
			return
		}
		const k = 1 - Math.exp(-A.turnRate * dt)
		let turn = yaw - this.yaw
		turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
		this.yaw += turn * k
		this.artyElev += (elev - this.artyElev) * k
	}

	/**
	 * Whole wheel notches in this frame's delta (call every frame, also with 0). A big delta is a notch at once; small
	 * deltas — a trackpad stream, or a mouse that reports a few pixels per click — add up, and a short burst that ends
	 * below a notch still counts as one once the wheel has been quiet for a moment. Reversing direction drops the
	 * remainder, and for a moment after a wheel-driven mode switch the wheel only scrolls (trackpad momentum must not
	 * flip modes back).
	 */
	private wheelNotches(wheel: number): number {
		const now = performance.now()
		if (!wheel) {
			if (!this.wheelAcc || now - this.wheelAt < CAMERA.wheelQuietMs) return 0
			const n = this.burstNotched ? 0 : Math.sign(this.wheelAcc)
			this.wheelAcc = 0
			this.burstNotched = false
			return now < this.wheelLockUntil ? 0 : n
		}
		if (now - this.wheelAt >= CAMERA.wheelQuietMs) this.burstNotched = false
		if (Math.sign(wheel) !== Math.sign(this.wheelAcc)) this.wheelAcc = 0
		this.wheelAcc += wheel
		this.wheelAt = now
		if (now < this.wheelLockUntil) {
			this.wheelAcc = 0
			return 0
		}
		const n = Math.trunc(this.wheelAcc / CAMERA.wheelNotch)
		this.wheelAcc -= n * CAMERA.wheelNotch
		if (n) this.burstNotched = true
		return n
	}

	private switchByWheel(m: CamMode, tank: Tank | null) {
		this.setMode(m, tank)
		this.wheelAcc = 0
		this.wheelLockUntil = performance.now() + CAMERA.wheelModeLockMs
	}

	setMode(m: CamMode, tank: Tank | null) {
		if (m === 'arty' && tank) {
			this.artyPoint.copy(tank.aimTarget)
			this.distance = CAMERA.artyHeight[2]
			this.artyEased = false
		}
		if (this.mode === 'arty' && m !== 'arty') this.distance = CAMERA.distance
		if (m === 'sniper') {
			this.zoomLevel = 0
			this.pitch = THREE.MathUtils.clamp(this.pitch, -0.3, 0.35)
		}
		if (m === 'chase') this.distance = Math.max(this.distance, CAMERA.distance * 0.8)
		// The gun sight or the satellite view ends the flight before a battle
		if (m !== 'chase') this.introLeft = 0
		this.mode = m
		this.camera.fov = m === 'sniper' ? CAMERA.sniperFov[this.zoomLevel] : m === 'arty' ? CAMERA.artyFov : CAMERA.fov
		this.camera.updateProjectionMatrix()
	}

	/** A new round: the chase camera faces `yaw`, `pitch` and jumps straight there instead of gliding from the last map. */
	snap(yaw: number, pitch: number) {
		this.yaw = yaw
		this.pitch = pitch
		this.initialized = false
		this.introLeft = 0
		this.introHeld = false
		this.outroAt = -1
		this.shake = 0
		for (const k of this.kicks) k.reset()
	}

	/** The camera is on its flight before a battle: the reticle waits. */
	get flying() {
		return this.introLeft > 0 && this.mode === 'chase'
	}

	/** Fly in from high over the field for `seconds` (the count before a battle); 0: straight to the tank. */
	intro(seconds: number) {
		this.introHeld = false
		this.introLeft = this.introTotal = Math.max(0, seconds)
	}

	/**
	 * Stay high over the field where the flight before a battle starts (a network battle's room, while the people
	 * get ready), until `intro` sets it going from there.
	 */
	holdIntro() {
		this.introHeld = true
		this.introLeft = this.introTotal = 1
	}

	/** The battle is over: the camera leaves the tank, up and back over the field (from whatever view it was in). */
	outro(tank: Tank | null) {
		if (this.outroAt >= 0) return
		if (this.mode !== 'chase') this.setMode('chase', tank)
		this.introLeft = 0
		this.introHeld = false
		this.outroAt = 0
	}

	/** The camera is on its flight after a battle: the mouse does not turn it. */
	get leaving() {
		return this.outroAt >= 0
	}

	update(dt: number, target: Tank, w: WorldRefs) {
		if (this.mode === 'sniper') {
			const f = CAMERA.sniperFov[this.zoomLevel]
			if (this.camera.fov !== f) {
				this.camera.fov = f
				this.camera.updateProjectionMatrix()
			}
		}
		// Paused (dt 0): the shake holds where it is and the picture stays still
		this.shake = Math.max(0, this.shake - dt * S.decay)
		this.shakeTime += dt
		for (const k of this.kicks) k.step(dt)
		const t = target
		const hullTop = t.pos.y + t.view.hullTop
		if (this.mode === 'arty') {
			this.artyPoint.y = w.terrain.height(this.artyPoint.x, this.artyPoint.z)
			this.aimArtyView(dt, t)
			// Back along the shell's way in, on the gun's side of the aim point
			const range = this.artyRange()
			const back = range * Math.cos(this.artyElev)
			this.pos.set(
				this.artyPoint.x - Math.sin(this.yaw) * back,
				this.artyPoint.y + range * Math.sin(this.artyElev),
				this.artyPoint.z - Math.cos(this.yaw) * back,
			)
			this.pos.y = Math.max(this.pos.y, w.terrain.height(this.pos.x, this.pos.z) + 8)
			this.look.copy(this.artyPoint)
			this.camera.position.copy(this.pos)
			this.camera.lookAt(this.look)
			this.aimPoint.copy(this.artyPoint)
			this.aimedTank = this.tankAt(this.artyPoint, w)
			this.camera.updateMatrixWorld()
			return
		}
		const cp = Math.cos(this.pitch)
		const sp = Math.sin(this.pitch)
		this.dir.set(Math.sin(this.yaw) * cp, -sp, Math.cos(this.yaw) * cp)
		if (this.mode === 'sniper') {
			this.pos.set(t.pos.x, hullTop + t.def.shape.tH + 0.2, t.pos.z).addScaledVector(this.dir, 1.5)
		} else {
			// Orbit: pull the camera back along -dir; keep it above the ground
			const anchor = this.look.set(t.pos.x, hullTop + CAMERA.height * 0.35, t.pos.z)
			this.pos.copy(anchor).addScaledVector(this.dir, -this.distance)
			this.pos.y += CAMERA.height * 0.5
			// Buildings: stop short of the first wall between the tank and the camera
			const tb = w.buildings.raySegment(anchor.x, anchor.y, anchor.z, this.pos.x, this.pos.y, this.pos.z)
			if (tb >= 0)
				this.pos
					.sub(anchor)
					.multiplyScalar(Math.max(0.12, tb - 0.04))
					.add(anchor)
			const ground = w.terrain.height(this.pos.x, this.pos.z) + 1.2
			if (this.pos.y < ground) this.pos.y = ground
			if (!this.initialized) {
				this.smoothPos.copy(this.pos)
				this.initialized = true
			}
			this.smoothPos.lerp(this.pos, Math.min(1, 12 * dt))
			this.pos.copy(this.smoothPos)
		}
		this.look.copy(this.pos).add(this.dir)
		if (this.introLeft > 0 && this.mode === 'chase') {
			if (!this.introHeld) this.introLeft = Math.max(0, this.introLeft - dt)
			this.flyIn(t, w)
		}
		if (this.outroAt >= 0 && this.mode === 'chase') {
			this.outroAt += dt
			this.flyOut(t, w)
		}
		this.camera.position.copy(this.pos)
		this.camera.lookAt(this.look)
		// The reticle ray is cast from the steady camera: a shake never moves the aim point
		this.raycastAim(w, t)
		this.applyShake()
		this.camera.updateMatrixWorld()
	}

	/**
	 * The flight before a battle: `pos` and `look` (the chase camera's, where it ends) are moved to the point of the
	 * flight. It starts high over the field ahead of the tank, looking the way the tank faces (toward the corner
	 * farthest from its base, as every tank of the team does at the start: `Match.placeTeams`) and down at the field,
	 * and flies backwards: over the tank and down to the chase camera's own place, the look rising to the chase
	 * camera's as it goes. The heading never changes, so the view does not turn round.
	 */
	private flyIn(t: Tank, w: WorldRefs) {
		const I = CAMERA.intro
		const k = THREE.MathUtils.smoothstep(this.introTotal - this.introLeft, 0, this.introTotal)
		// The height comes down after the distance: the camera is still over the treetops as it passes the tank
		const x = THREE.MathUtils.lerp(t.pos.x + Math.sin(t.yaw) * I.ahead, this.pos.x, k)
		const z = THREE.MathUtils.lerp(t.pos.z + Math.cos(t.yaw) * I.ahead, this.pos.z, k)
		const y = THREE.MathUtils.lerp(t.pos.y + I.height, this.pos.y, k * k)
		this.pos.set(x, Math.max(y, w.terrain.height(x, z) + 2), z)
		const pitch = THREE.MathUtils.lerp(I.pitch, this.pitch, k)
		const flat = Math.cos(pitch)
		this.look.set(x + Math.sin(this.yaw) * flat, this.pos.y - Math.sin(pitch), z + Math.cos(this.yaw) * flat)
	}

	/**
	 * The flight after a battle: from the chase camera's place up and back along its own heading, the look coming
	 * down onto the ground ahead of the tank; once risen it drifts on slowly.
	 */
	private flyOut(t: Tank, w: WorldRefs) {
		const O = CAMERA.outro
		const u = Math.min(1, this.outroAt / O.duration)
		const k =
			1 - (1 - u) ** 3 + (THREE.MathUtils.clamp(this.outroAt - O.duration, 0, O.driftFor) * O.drift) / O.height
		const fx = Math.sin(this.yaw)
		const fz = Math.cos(this.yaw)
		const ax = t.pos.x + fx * O.lookAhead
		const az = t.pos.z + fz * O.lookAhead
		this.introLook.set(ax, w.terrain.height(ax, az), az)
		this.look.lerp(this.introLook, Math.min(1, k))
		this.pos.x -= fx * O.back * k
		this.pos.z -= fz * O.back * k
		this.pos.y = Math.max(this.pos.y + O.height * k, w.terrain.height(this.pos.x, this.pos.z) + 3)
	}

	/** Tremble and knock on top of the steady view. */
	private applyShake() {
		const scale = S.strength * this.shakeScale
		if (scale <= 0) return
		const cam = this.camera
		const sniper = this.mode === 'sniper'
		// Through the gun sight an angle is magnified: scale it down with the field of view
		const zoom = cam.fov / CAMERA.fov
		const a = this.shake * this.shake * scale
		const time = this.shakeTime
		const push = scale * (sniper ? S.sniperPush : 1)
		cam.position.x += this.kickX.x * push
		cam.position.z += this.kickZ.x * push
		if (a > 0 && !sniper) {
			cam.translateX(tremble(time, 0.3) * a * S.sway)
			cam.translateY(tremble(time, 1.9) * a * S.sway)
		}
		cam.rotateX((this.kickRise.x * scale + tremble(time, 3.1) * a * S.turn) * zoom)
		cam.rotateY(tremble(time, 4.7) * a * S.turn * zoom)
		cam.rotateZ((this.kickTilt.x * scale + tremble(time, 6.2) * a * S.roll) * (sniper ? S.sniperRoll : 1))
	}

	/** Spectator orbit around another tank (same maths, no aiming). */
	updateSpectate(dt: number, target: Tank, w: WorldRefs) {
		this.update(dt, target, w)
	}

	/** Reticle ray from the camera: first tank box, building or ground along it. */
	private raycastAim(w: WorldRefs, self: Tank) {
		const o = this.camera.position
		const d = this.dir
		const maxD = this.mode === 'sniper' ? CAMERA.sniperAimRange : CAMERA.aimRange
		let bestT = maxD
		this.aimedTank = null
		const ex = o.x + d.x * maxD
		const ey = o.y + d.y * maxD
		const ez = o.z + d.z * maxD
		for (const t of w.tanks) {
			if (t === self || !t.view.group.visible || !t.nearSegment(o.x, o.z, ex, ez)) continue
			const h = hitBoxes(t, o.x, o.y, o.z, ex, ey, ez)
			if (h && h.t * maxD < bestT) {
				bestT = h.t * maxD
				this.aimedTank = t
			}
		}
		const tb = w.buildings.raySegment(o.x, o.y, o.z, ex, ey, ez)
		if (tb >= 0 && tb * maxD < bestT) {
			bestT = tb * maxD
			this.aimedTank = null
		}
		// Ground: coarse march then refine
		let prev = 0
		for (let s = 2; s < bestT; s += s < 60 ? 2 : 6) {
			const x = o.x + d.x * s
			const y = o.y + d.y * s
			const z = o.z + d.z * s
			if (y < w.terrain.height(x, z)) {
				let lo = prev
				let hi = s
				for (let i = 0; i < 6; i++) {
					const m = (lo + hi) / 2
					if (o.y + d.y * m < w.terrain.height(o.x + d.x * m, o.z + d.z * m)) hi = m
					else lo = m
				}
				bestT = hi
				this.aimedTank = null
				break
			}
			prev = s
		}
		this.aimPoint.set(o.x + d.x * bestT, o.y + d.y * bestT, o.z + d.z * bestT)
	}

	private tankAt(p: THREE.Vector3, w: WorldRefs): Tank | null {
		for (const t of w.tanks) if (t.alive && t.view.group.visible && t.hullBox.contains(p.x, p.z, 1.5)) return t
		return null
	}
}
