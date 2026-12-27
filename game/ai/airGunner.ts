import * as THREE from 'three'
import { velocity } from '../air/flight'
import { AIR, GRAVITY } from '../config'
import type { Shells } from '../combat/shells'
import { wrapAngle } from '../core/math'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'

const at = new THREE.Vector3()
const vel = new THREE.Vector3()
const eye = new THREE.Vector3()

/** rad the turret may be off the lead point and still fire (a burst sprays round it anyway). */
const ON = 0.06
/** s between rolls of the aim error. */
const REROLL = 1

/**
 * An anti-aircraft bot's guns against aircraft, which come before anything on the ground: the nearest enemy aircraft
 * in sight and in range, led by its velocity and the shell's drop, fired at in bursts while the turret is on it.
 */
export class AirGunner {
	private readonly err = new THREE.Vector3()
	private errTimer = 0

	constructor(
		private readonly me: Tank,
		private readonly skill: number,
	) {}

	/** True while it has an aircraft to fight (the ground waits). */
	update(w: WorldRefs, shells: Shells, time: number, dt: number): boolean {
		const me = this.me
		const target = this.pick(w, time)
		if (!target) return false
		const speed = me.def.gun.shellSpeed
		me.eye(eye)
		// The lead: where it will be when the round gets there (twice round, the second time on the better distance)
		let tf = eye.distanceTo(target.pos) / speed
		// A crew leads by eye: the greener, the less it leads
		velocity(target, vel).multiplyScalar(0.55 + 0.4 * this.skill)
		for (let i = 0; i < 2; i++) {
			at.copy(target.pos).addScaledVector(vel, tf)
			tf = eye.distanceTo(at) / speed
		}
		at.y += 0.5 * GRAVITY * tf * tf
		this.errTimer -= dt
		if (this.errTimer <= 0) {
			this.errTimer = REROLL
			const e = AIR.aaError * (1 - this.skill)
			this.err.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * e)
		}
		me.aimTarget.copy(at).addScaledVector(this.err, eye.distanceTo(at) / 100)
		const off = wrapAngle(Math.atan2(at.x - me.pos.x, at.z - me.pos.z) - me.worldTurretYaw)
		if (Math.abs(off) < ON && me.reload <= 0) {
			const shot = me.fire()
			if (shot) shells.fire(me, shot)
		}
		return true
	}

	/** The nearest enemy aircraft up, seen by the side, in range and over the hills. */
	private pick(w: WorldRefs, time: number): Tank | null {
		const me = this.me
		me.eye(eye)
		let best: Tank | null = null
		let bestD = AIR.aaRange
		for (const o of w.air) {
			if (o.team === me.team || !o.alive || o.crashed || !Spotting.visibleTo(me.team, o, time)) continue
			const d = eye.distanceTo(o.pos)
			if (d >= bestD || !w.terrain.lineOfSight(eye.x, eye.y, eye.z, o.pos.x, o.pos.y, o.pos.z)) continue
			best = o
			bestD = d
		}
		return best
	}
}
