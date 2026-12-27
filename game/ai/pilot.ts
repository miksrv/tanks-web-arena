import * as THREE from 'three'
import { bombFall, dropBomb } from '../air/arms'
import { groundAt, heightOver, velocity } from '../air/flight'
import { AIR, GRAVITY } from '../config'
import type { Shells } from '../combat/shells'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'

const fall = new THREE.Vector3()
const lead = new THREE.Vector3()
const vel = new THREE.Vector3()
const nose = new THREE.Vector3()

/** rad the nose may be off the lead point for a burst. */
const ON = 0.05
/** m the bomb's point may be off the target to let go, for the best pilot and for the worst. */
const RELEASE = [8, 22]
/** s it climbs away after the bomb, before it looks for anything again. */
const CLIMB = 5
/** m a bomb run's correction of its aim point may grow to. */
const OFFSET_MAX = 160

/**
 * A bot in its side's aircraft: the enemy aircraft first when it is near (led, and fired at when the nose is on it);
 * else, with the bomb aboard, a bomb run on the nearest enemy vehicle seen (the base when none is), steering so that
 * the bomb's point comes onto it and letting go there; without the bomb, low over its own base to rearm. It never
 * dives under `AIR.pullUp` over the ground.
 */
export class Pilot {
	private readonly offset = new THREE.Vector3()
	private climb = 0
	private target: Tank | null = null

	constructor(
		private readonly me: Tank,
		private readonly skill: number,
	) {}

	update(w: WorldRefs, shells: Shells, time: number, dt: number) {
		const me = this.me
		if (!me.alive) return
		me.throttle = 0.85
		this.climb -= dt
		const foe = this.enemyPlane(w, time)
		if (foe) this.dogfight(foe, shells)
		else if (this.climb > 0) this.climbAway()
		else if (me.bombs > 0) this.bombRun(w, shells, time, dt)
		else this.home(w)
		// Never into the ground: too low for the way it is sinking (a dive takes a while to pull out of), the nose
		// comes up whatever it was after
		const sink = Math.max(0, -velocity(me, vel).y)
		if (heightOver(me, w.terrain) < AIR.pullUp + sink * 2.2 && me.aimTarget.y < me.pos.y + 20) {
			me.aimTarget.y = me.pos.y + 120
			this.climb = Math.max(this.climb, 1.5)
		}
	}

	/** The enemy aircraft up near enough to fight, seen by the side. */
	private enemyPlane(w: WorldRefs, time: number): Tank | null {
		const me = this.me
		for (const o of w.air) {
			if (o.team === me.team || !o.alive || o.crashed || !Spotting.visibleTo(me.team, o, time)) continue
			if (me.pos.distanceTo(o.pos) < AIR.dogfight) return o
		}
		return null
	}

	/** On its tail: the nose on where it will be when the rounds get there, a burst when it is on and in range. */
	private dogfight(foe: Tank, shells: Shells) {
		const me = this.me
		const d = me.pos.distanceTo(foe.pos)
		const tf = (d / me.def.gun.shellSpeed) * (0.5 + 0.5 * this.skill)
		lead.copy(foe.pos).addScaledVector(velocity(foe, vel), tf)
		me.aimTarget.copy(lead)
		this.burst(lead, d, shells)
	}

	/** Fire the wing guns when the nose is on `at` and it is within their range. */
	private burst(at: THREE.Vector3, d: number, shells: Shells) {
		const me = this.me
		if (d > AIR.gunRange || me.reload > 0) return
		velocity(me, nose).normalize()
		lead.copy(at).sub(me.pos).normalize()
		if (nose.angleTo(lead) > ON) return
		const shot = me.fire()
		if (shot) shells.fire(me, shot)
	}

	private climbAway() {
		const me = this.me
		me.aimTarget.set(me.pos.x + me.fx * 400, me.pos.y + 120, me.pos.z + me.fz * 400)
	}

	/**
	 * The bomb run: high toward the target, then down at it, the aim point moved on by however far the bomb's point
	 * falls short of the target (the bomb drops under the line of flight); let go once that point is on it.
	 */
	private bombRun(w: WorldRefs, shells: Shells, time: number, dt: number) {
		const me = this.me
		const t = this.groundTarget(w, time)
		// A vehicle on the move is led by about the bomb's fall from here
		const lead = t ? Math.sqrt((2 * Math.max(10, heightOver(me, w.terrain))) / GRAVITY) * t.speed : 0
		const tx = t ? t.pos.x + t.fx * lead : w.terrain.bases[1 - me.team].x
		const tz = t ? t.pos.z + t.fz * lead : w.terrain.bases[1 - me.team].z
		const ty = groundAt(w.terrain, tx, tz)
		const flat = Math.hypot(tx - me.pos.x, tz - me.pos.z)
		if (flat > 380) {
			// The approach: high, straight at it
			this.offset.set(0, 0, 0)
			me.aimTarget.set(tx, ty + AIR.runHeight, tz)
			return
		}
		const at = bombFall(me, w.terrain, fall)
		if (at) {
			this.offset.x += (tx - at.x) * 0.8 * dt
			this.offset.z += (tz - at.z) * 0.8 * dt
			this.offset.clampLength(0, OFFSET_MAX)
			const miss = Math.hypot(at.x - tx, at.z - tz)
			if (miss < RELEASE[1] - (RELEASE[1] - RELEASE[0]) * this.skill && heightOver(me, w.terrain) > AIR.pullUp) {
				const bomb = dropBomb(me)
				if (bomb) shells.fire(me, bomb)
				this.climb = CLIMB
				return
			}
		}
		me.aimTarget.set(tx + this.offset.x, ty, tz + this.offset.z)
		// Passed over it: round again from the approach
		const ahead = (tx - me.pos.x) * me.fx + (tz - me.pos.z) * me.fz
		if (ahead < 0) this.climb = CLIMB
		if (t) this.burst(t.pos, me.pos.distanceTo(t.pos), shells)
	}

	/** The enemy vehicle to bomb: the one it had while it is still up and seen, else the nearest seen. */
	private groundTarget(w: WorldRefs, time: number): Tank | null {
		const me = this.me
		const ok = (o: Tank | null) => !!o?.alive && Spotting.visibleTo(me.team, o, time)
		if (ok(this.target)) return this.target
		let best: Tank | null = null
		let bestD = Infinity
		for (const o of w.tanks) {
			if (o.team === me.team || !ok(o)) continue
			const d = Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z)
			if (d < bestD) {
				best = o
				bestD = d
			}
		}
		this.target = best
		return best
	}

	/** Home to rearm: low over the base, slower. */
	private home(w: WorldRefs) {
		const me = this.me
		const base = w.terrain.bases[me.team]
		const d = Math.hypot(base.x - me.pos.x, base.z - me.pos.z)
		me.aimTarget.set(base.x, groundAt(w.terrain, base.x, base.z) + AIR.rearmHeight * 0.6, base.z)
		if (d < AIR.rearmRadius) me.throttle = 0.3
	}
}
