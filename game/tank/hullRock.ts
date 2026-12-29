import * as THREE from 'three'
import { HULL_ROCK } from '../config'
import { Spring } from '../core/spring'

const { clamp } = THREE.MathUtils
const R = HULL_ROCK

/** Peak tilt (rad) a shell of this calibre gives a vehicle of this many hit points (its weight, near enough). */
export function rockAngle(caliber: number, hp: number): number {
	return R.shot * Math.pow(caliber / 75, R.caliberPower) * Math.sqrt(R.refHp / hp)
}

/**
 * The hull rocking on its suspension: it kicks back from its own shot, lurches from a hit or a blast, squats when
 * it pulls away, dips when it brakes and leans out of a turn. Looks only: the gun, the armour and the hit boxes
 * keep the pose of the ground under the tracks.
 */
export class HullRock {
	private readonly p = new Spring(R.frequency, R.damping)
	private readonly r = new Spring(R.frequency, R.damping)
	private accel = 0
	private lastSpeed = 0
	private resting = true
	private shifting = false

	/** Extra pitch (nose up) and roll (left side up), rad. */
	get pitch() {
		return clamp(this.p.x, -R.max, R.max)
	}
	get roll() {
		return clamp(this.r.x, -R.max, R.max)
	}

	/** A shove on the top of the hull along (lx, lz) in the hull's frame (x left, z forward), swinging it `peak` rad. */
	shove(lx: number, lz: number, peak: number) {
		this.p.kick(-lz * peak)
		this.r.kick(-lx * peak)
		this.resting = false
	}

	/** `shift`: the gearbox is changing gear (the hull nods forward as the drive lets go). */
	update(dt: number, speed: number, yawRate: number, shift = false) {
		if (dt <= 0) return
		if (shift && !this.shifting) this.shove(0, 1, R.shift)
		this.shifting = shift
		const raw = clamp((speed - this.lastSpeed) / dt, -R.maxAccel, R.maxAccel)
		this.lastSpeed = speed
		this.accel += (raw - this.accel) * Math.min(1, R.accelSmoothing * dt)
		const pitch = this.accel * R.accel
		const roll = clamp(speed * yawRate * R.turn, -R.maxLean, R.maxLean)
		if (this.resting && Math.abs(pitch) < R.rest && Math.abs(roll) < R.rest) return
		this.p.step(dt, pitch)
		this.r.step(dt, roll)
		this.resting =
			this.p.still(R.rest, pitch) && this.r.still(R.rest, roll) && Math.abs(pitch) + Math.abs(roll) < R.rest
		if (this.resting) {
			this.p.reset()
			this.r.reset()
		}
	}

	get active() {
		return !this.resting
	}

	reset() {
		this.p.reset()
		this.r.reset()
		this.accel = this.lastSpeed = 0
		this.resting = true
	}
}
