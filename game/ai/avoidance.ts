import * as THREE from 'three'
import { BOT_AI, DRIVE, WORLD_HALF } from '../config'
import { wrapAngle } from '../core/math'
import type { Tank, WorldRefs } from '../tank/tank'
import { inWoods } from './positions'
import { routeAcross } from './routes'
import type { Pt } from './types'

const tmpPush = { x: 0, z: 0 }
const tmpGrad = new THREE.Vector2()

interface TankInWay {
	o: Tank
	/** Bearing off our hull heading (positive = toward +yaw). */
	bearing: number
	/** Clear distance between the hulls. */
	gap: number
}

/**
 * Obstacle avoidance and unsticking. Terrain, buildings and rocks are probed ahead and to both sides of the hull;
 * other tanks are handled as traffic: swerve away from the side the tank is on, and give way when two tanks are
 * heading into each other (the player always has right of way, between bots the older one does). A bot that wanted
 * to move but did not backs out (unless something is behind it); repeatedly stuck → the route is redirected through
 * the nearest lane point.
 */
export class Avoidance {
	/** Steering override this frame (0 = none). */
	steer = 0
	/** Throttle cap from traffic this frame (≤ 0 = stop / back off, null = none). */
	private throttleCap: number | null = null
	private stuckTimer = 0
	private stuckEvents = 0
	/** Where the bot last got stuck: once it is far enough from there, it is no longer stuck "in a row". */
	private readonly stuckAt = { x: NaN, z: NaN }
	/** s left of backing out (or pivoting, when something is behind too) after getting stuck. */
	private reverseTimer = 0
	private unstickSteer = 0
	private pivot = false
	private lastPos = { x: 0, z: 0 }
	/** Where the bot was when it last got anywhere, and s it has wanted to drive since without leaving that place. */
	private readonly millAt = { x: NaN, z: NaN }
	private millTimer = 0
	private side = Math.random() < 0.5 ? 1 : -1
	private sideTimer = 0
	private yieldTimer = 0
	private yieldCooldown = 0

	constructor(private readonly me: Tank) {}

	/** A new start (the round's, or back in the battle): nothing of a jam or a give-way it was in before is left. */
	reset() {
		this.steer = this.stuckTimer = this.stuckEvents = this.reverseTimer = 0
		this.sideTimer = this.yieldTimer = this.yieldCooldown = 0
		this.throttleCap = null
		this.pivot = false
		this.stuckAt.x = this.stuckAt.z = this.millAt.x = this.millAt.z = NaN
		this.millTimer = 0
		this.lastPos.x = this.me.pos.x
		this.lastPos.z = this.me.pos.z
	}

	/** Advance the timers (once per frame, before `update`). */
	tick(dt: number) {
		this.sideTimer -= dt
		this.yieldCooldown -= dt
	}

	/**
	 * Returns a new route to splice in when the bot keeps getting stuck, else null. `throttle`: the planned input;
	 * the probes and the traffic scan only steer a bot driving forward (see `apply`), so a standing one skips them.
	 * `onPath`: the bot drives along its route (only then can it mill about; one fighting shuttles on purpose).
	 */
	update(w: WorldRefs, dt: number, path: Pt[], wp: number, throttle: number, onPath: boolean): Pt[] | null {
		if (throttle > 0) {
			this.probe(w)
			this.traffic(w, dt)
		} else {
			this.steer = 0
			this.throttleCap = null
		}
		return this.checkStuck(w, dt, path, wp, onPath)
	}

	/** Apply the override to the planned inputs: back out while reversing, give way, else swerve. */
	apply(dt: number, cmd: { throttle: number; steer: number }) {
		if (this.reverseTimer > 0) {
			this.reverseTimer -= dt
			cmd.throttle = this.pivot ? 0 : -1
			cmd.steer = this.unstickSteer
			return
		}
		if (cmd.throttle <= 0) return
		if (this.steer) cmd.steer = this.steer
		if (this.throttleCap !== null) cmd.throttle = Math.min(cmd.throttle, this.throttleCap)
		else if (this.steer) cmd.throttle = Math.max(cmd.throttle, 0.4)
	}

	/** Keep swerving to one side around the same obstacle; pick a new side only after it has been clear a while. */
	private pickSide(lClear: boolean, rClear: boolean) {
		if (lClear !== rClear && this.sideTimer <= 0) this.side = lClear ? 1 : -1
		this.sideTimer = BOT_AI.avoidance.sideHold
		return this.side
	}

	/** Terrain, buildings and rocks. */
	private probe(w: WorldRefs) {
		const L = this.me.def.shape.hullL
		const ahead = this.hardAt(w, 0, L * 1.5) || this.hardAt(w, 0, L * 2.5)
		const left = this.hardAt(w, 0.5, L * 1.8)
		const right = this.hardAt(w, -0.5, L * 1.8)
		this.steer = 0
		if (ahead) this.steer = this.pickSide(!this.hardAt(w, 1.0, L * 1.6), !this.hardAt(w, -1.0, L * 1.6))
		else if (left && !right) this.steer = -0.6
		else if (right && !left) this.steer = 0.6
	}

	/**
	 * Other tanks ahead: give way to one that is driving at us and has right of way (stop, or back off a little when
	 * already touching), slow down behind one going our way, and swerve around anything else — always away from the
	 * side it is on, so two bots meeting head-on both turn to their own side and pass.
	 */
	private traffic(w: WorldRefs, dt: number) {
		this.throttleCap = null
		const t = this.tankInWay(w)
		if (!t) {
			this.yieldTimer = 0
			return
		}
		const me = this.me
		const o = t.o
		const away = -Math.sign(t.bearing) || this.side
		const close = THREE.MathUtils.clamp(1.4 - t.gap / (me.def.shape.hullL * 1.5), 0.4, 1)
		const swerving = !this.steer // terrain and buildings keep priority over traffic
		if (swerving) this.steer = away * close
		const oMoving = o.alive && Math.abs(o.speed) > 1
		// Where we are relative to its heading (it is coming at us when we are in its own cone ahead, or behind it
		// while it reverses)
		const back = wrapAngle(Math.atan2(me.pos.x - o.pos.x, me.pos.z - o.pos.z) - o.yaw)
		const comingAtUs =
			oMoving &&
			(o.speed > 0
				? Math.abs(back) < BOT_AI.avoidance.tankCone
				: Math.abs(back) > Math.PI - BOT_AI.avoidance.tankCone)
		if (comingAtUs && this.givesWayTo(o) && this.yieldCooldown <= 0) {
			this.yieldTimer += dt
			if (this.yieldTimer > BOT_AI.avoidance.yieldMax) {
				this.yieldTimer = 0
				this.yieldCooldown = BOT_AI.avoidance.yieldCooldown
			}
			this.throttleCap = t.gap < 1.5 ? -0.5 : 0
			if (t.gap < 1.5) this.steer = -away // reversing: the opposite steer swings the nose the same way
			return
		}
		this.yieldTimer = 0
		const sameWay = oMoving && o.speed > 0 && Math.abs(wrapAngle(o.yaw - me.yaw)) < 0.6
		this.throttleCap = sameWay && o.speed >= me.speed * 0.8 ? 0.35 : 0.55
		if (swerving && sameWay && t.gap > 3) this.steer *= 0.3 // follow it rather than weave around it
	}

	/** Right of way: the player never gives way, so bots give way to it; between bots the older one goes first. */
	private givesWayTo(o: Tank) {
		if (o.team !== this.me.team) return false // nobody clears the road for the enemy
		if (o.isPlayer) return true
		if (this.me.isPlayer) return false
		return o.uid < this.me.uid
	}

	/** The nearest living or wrecked tank in our path ahead, close enough to matter at our speed. */
	private tankInWay(w: WorldRefs): TankInWay | null {
		const me = this.me
		const look = me.def.shape.hullL * 1.5 + Math.max(0, me.speed) * 0.8
		let best: TankInWay | null = null
		for (const o of w.tanks) {
			if (o === me) continue
			const dx = o.pos.x - me.pos.x
			const dz = o.pos.z - me.pos.z
			const gap = Math.hypot(dx, dz) - o.radius - me.radius
			if (gap > look || (best && gap > best.gap)) continue
			const bearing = wrapAngle(Math.atan2(dx, dz) - me.yaw)
			// Touching: anything off the front quarter; further out: only a hull that overlaps our track corridor
			const lateral = Math.abs(Math.sin(bearing)) * Math.hypot(dx, dz)
			const inCorridor = Math.abs(bearing) < BOT_AI.avoidance.tankCone && lateral < o.radius + me.radius + 1.5
			if (!inCorridor && !(gap < 1 && Math.abs(bearing) < 1.4)) continue
			best = { o, bearing, gap }
		}
		return best
	}

	/** Something within `len` metres behind the hull (a tank or a hard obstacle) that backing out would hit. */
	blockedBehind(w: WorldRefs) {
		const me = this.me
		const len = me.def.shape.hullL * 1.2
		if (this.hardAt(w, Math.PI, len)) return true
		for (const o of w.tanks) {
			if (o === me) continue
			const dx = o.pos.x - me.pos.x
			const dz = o.pos.z - me.pos.z
			const gap = Math.hypot(dx, dz) - o.radius - me.radius
			if (gap < len && Math.abs(wrapAngle(Math.atan2(dx, dz) - me.yaw)) > Math.PI - 1.0) return true
		}
		return false
	}

	/** Whether terrain or buildings block a probe `len` metres out at `ang` off the hull heading. */
	private hardAt(w: WorldRefs, ang: number, len: number): boolean {
		const me = this.me
		const dx = Math.sin(me.yaw + ang)
		const dz = Math.cos(me.yaw + ang)
		const x = me.pos.x + dx * len
		const z = me.pos.z + dz * len
		if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF - BOT_AI.avoidance.edgeBand) return true
		// Deep water anywhere, and a lake's even where it is still shallow: a ford is the only water a bot drives into
		if (w.terrain.waterDepth(x, z) > 1.0 || w.terrain.inLake(x, z, BOT_AI.avoidance.lakeProbe)) return true
		// Slope: both the average rise to the probe and the local gradient there (the physics uses the local one).
		// Off the lanes a bot keeps to what it can climb at a fair speed, not to what it can climb at all
		const steep = this.climbLimit(w, x, z)
		const h0 = w.terrain.height(me.pos.x, me.pos.z)
		const h1 = w.terrain.height(x, z)
		if ((h1 - h0) / len > steep) return true
		w.terrain.gradient(x, z, tmpGrad)
		if (tmpGrad.x * dx + tmpGrad.y * dz > steep) return true
		const probeR = me.def.shape.hullW * 0.6
		if (w.buildings.collideCircle(x, z, probeR, tmpPush)) return true
		if (w.props.rockAt(x, z, probeR)) return true
		// Trees are steered round, except by a hull that fells them and is in a wood already: there is a trunk whichever
		// way it turns, so it keeps its heading and rams through
		return w.props.treeAt(x, z, probeR) && !this.ramsTrees(w)
	}

	/** In a wood (off its roads) with a hull heavy enough to bring its trees down. */
	private ramsTrees(w: WorldRefs): boolean {
		const me = this.me
		return me.mass >= DRIVE.tree.minMass && inWoods(w.terrain, me.pos.x, me.pos.z)
	}

	/** The steepest rise per metre the bot drives up at (x, z): its own limit, or the physics' on a lane. */
	private climbLimit(w: WorldRefs, x: number, z: number): number {
		const { climb, climbLane } = BOT_AI.avoidance
		return w.terrain.tracks.dist(x, z) < climbLane ? DRIVE.maxSlope * 0.8 : climb
	}

	/** Whether the ground rises too steeply for the bot straight ahead of it, here or a few hull lengths on. */
	private facesClimb(w: WorldRefs): boolean {
		const me = this.me
		const L = me.def.shape.hullL
		for (let k = 0; k <= BOT_AI.avoidance.climbLook; k++) {
			const x = me.pos.x + me.fx * L * k
			const z = me.pos.z + me.fz * L * k
			w.terrain.gradient(x, z, tmpGrad)
			if (tmpGrad.x * me.fx + tmpGrad.y * me.fz > this.climbLimit(w, x, z) * 0.85) return true
		}
		return false
	}

	/**
	 * Wanting to drive for `millTime` s without getting `millDistance` m from where it was: the swerve round an
	 * obstacle and the turn back to the waypoint behind it cancel out, and the hull only mills about. True once, then
	 * the count starts again. Only on a route: a bot fighting or holding moves back and forth on purpose (ducking
	 * behind cover between shots), and a halt ends the count.
	 */
	private milling(dt: number, onPath: boolean): boolean {
		const me = this.me
		const { millTime, millDistance } = BOT_AI.avoidance
		const moved = Math.hypot(me.pos.x - this.millAt.x, me.pos.z - this.millAt.z)
		if (!(moved < millDistance)) {
			this.millAt.x = me.pos.x
			this.millAt.z = me.pos.z
			this.millTimer = 0
			return false
		}
		// Off its route, standing on purpose (holding, halted for a shot, giving way) or on a broken track: not milling
		if (!onPath || me.tracked > 0 || Math.abs(me.throttle) < 0.25) {
			this.millTimer = 0
			return false
		}
		this.millTimer += dt
		if (this.millTimer < millTime) return false
		this.millTimer = 0
		return true
	}

	/** Stuck detection: wanted to move but did not. */
	private checkStuck(w: WorldRefs, dt: number, path: Pt[], wp: number, onPath: boolean): Pt[] | null {
		const me = this.me
		const moved = Math.hypot(me.pos.x - this.lastPos.x, me.pos.z - this.lastPos.z)
		// Stuck: under 30 % of the speed asked for (a part throttle in traffic really is slow), capped at 4 m/s
		const asked = Math.abs(me.throttle) * (me.throttle > 0 ? me.def.speed : me.def.reverse)
		// A broken track holds the tank where it is: that is not being stuck, and backing out would not move it either
		if (me.tracked > 0) this.stuckTimer = 0
		else if (Math.abs(me.throttle) > 0.3 && moved < 0.3 * dt * Math.min(4, asked)) this.stuckTimer += dt
		else this.stuckTimer = 0
		const away = Math.hypot(me.pos.x - this.stuckAt.x, me.pos.z - this.stuckAt.z)
		if (this.reverseTimer <= 0 && away > BOT_AI.avoidance.stuckClearDistance) this.stuckEvents = 0
		this.lastPos.x = me.pos.x
		this.lastPos.z = me.pos.z
		const milling = this.milling(dt, onPath)
		if ((this.stuckTimer <= BOT_AI.avoidance.stuckTime && !milling) || this.reverseTimer > 0) return null
		this.reverseTimer = BOT_AI.avoidance.reverseTime
		this.stuckTimer = 0
		this.stuckAt.x = me.pos.x
		this.stuckAt.z = me.pos.z
		// Back out with the nose swinging away from whatever is in front (reverse steering is mirrored); with
		// something behind as well, pivot on the spot instead
		const t = this.tankInWay(w)
		const s = t?.bearing ? Math.sign(t.bearing) : -this.side // side the obstacle is on
		this.pivot = this.blockedBehind(w)
		this.unstickSteer = this.pivot ? -s : s
		// Stopped by a climb: the same slope will stop it again, so it backs down and takes another way at once
		const climbing = me.throttle > 0 && this.facesClimb(w)
		if (climbing) this.pivot = false
		if (++this.stuckEvents < BOT_AI.avoidance.stuckEventsToReroute && !climbing) return null
		// Repeatedly stuck: give up on this leg and head for the nearest lane waypoint (never a base centre) instead
		this.stuckEvents = 0
		let best: Pt | null = null
		let bd = Infinity
		for (const lane of w.terrain.lanes) {
			for (let i = 1; i < lane.length - 1; i++) {
				const p = lane[i]
				const d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z)
				if (d > 25 && d < bd) {
					bd = d
					best = p
				}
			}
		}
		if (!best) return null
		return [...routeAcross(w.terrain, { x: me.pos.x, z: me.pos.z }, best), ...path.slice(wp)]
	}
}
