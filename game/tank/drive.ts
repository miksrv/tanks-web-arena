import * as THREE from 'three'
import { DRIVE, ENGINES, WORLD_HALF, type EngineVoice } from '../config'
import { RAD_TO_DEG, wrapAngle } from '../core/math'
import type { Terrain } from '../world/terrain'
import type { Tank } from './tank'

const { clamp } = THREE.MathUtils
const tmpG = new THREE.Vector2()

/** Engine and tracks: speed toward the throttle's target, hull turn, then the move with terrain walls. */
export function drive(me: Tank, dt: number, t: Terrain) {
	// A siege mortar set up (or being set up or raised) stands where it is
	me.siege.tick(me, dt)
	if (me.siege.anchored) me.throttle = me.steer = 0
	updateSpeed(me, dt, t)
	updateHeading(me, dt)
	const ox = me.pos.x
	const oz = me.pos.z
	me.pos.x += me.fx * me.speed * dt
	me.pos.z += me.fz * me.speed * dt
	if (hitsWall(me, t, ox, oz)) {
		me.pos.x = ox
		me.pos.z = oz
		me.speed *= -DRIVE.wallBounce
	}
}

function updateSpeed(me: Tank, dt: number, t: Terrain) {
	const def = me.def
	const surface = t.surfaceSpeed(me.pos.x, me.pos.z)
	t.gradient(me.pos.x, me.pos.z, tmpG)
	const slopeAhead = tmpG.x * me.fx + tmpG.y * me.fz // rise per metre forward
	const dir = Math.sign(me.throttle) || Math.sign(me.speed)
	const uphill = Math.max(0, slopeAhead * dir)
	const slopeF = Math.max(DRIVE.minSlopeSpeed, 1 - Math.atan(uphill) * RAD_TO_DEG * DRIVE.slopeSpeed)
	let target = 0
	// A part throttle (bots easing off in a turn or in traffic) asks for that share of the top speed
	const crew = me.crew.drive * me.engine
	const share = surface * slopeF * crew * Math.min(1, Math.abs(me.throttle))
	if (me.throttle > 0) target = def.speed * share
	else if (me.throttle < 0) target = -def.reverse * share
	if (me.tracked > 0 || surface === 0) target = 0
	const braking = me.throttle === 0 || Math.sign(me.throttle) !== Math.sign(me.speed)
	const ground = DRIVE.softGroundAccel + (1 - DRIVE.softGroundAccel) * surface
	runEngine(me, dt)
	let pull = 1
	if (braking) pull = me.throttle === 0 && me.isPlayer ? DRIVE.coast : DRIVE.brakeAccel
	else if (Math.abs(target) > Math.abs(me.speed)) {
		// Gathering speed: as much as the engine gives at its revs, and next to nothing while the gear changes
		pull = (G.idlePull + (1 - G.idlePull) * me.revs) * (me.shift > 0 ? G.shiftPull : 1)
		if (target < 0) pull *= DRIVE.reverseAccel
	}
	const a = def.accel * pull * ground * crew
	me.speed += clamp(target - me.speed, -a * dt, a * dt)
}

const G = DRIVE.gearbox

/** The engine's revs after the throttle, and the gearbox: the gear for the speed, and the shift up under way. */
function runEngine(me: Tank, dt: number) {
	me.revs += clamp((me.throttle === 0 ? 0 : 1) - me.revs, -dt / G.spinDown, dt / G.spinUp)
	me.shift = Math.max(0, me.shift - dt)
	const engine: EngineVoice = ENGINES[me.def.engine]
	// Forward only: a tank backs in its one reverse gear. Over its own top speed (a road) it stays in top gear
	const pos = engine.electric ? 0 : clamp(me.speed / me.def.speed, 0, 1) * engine.gears
	if (pos > me.gear + 1) {
		me.gear = Math.min(engine.gears - 1, Math.floor(pos))
		if (me.throttle > 0) me.shift = G.shift * (me.def.shift ?? 1)
	} else if (pos < me.gear - G.down) me.gear = Math.max(0, Math.floor(pos))
}

function updateHeading(me: Tank, dt: number) {
	const def = me.def
	let steer = me.tracked > 0 ? 0 : me.steer
	// Casemates: when the gun cannot reach the aim point, the hull turns toward it
	if (!def.shape.turret && steer === 0 && me.tracked <= 0) {
		const want = wrapAngle(Math.atan2(me.aimTarget.x - me.pos.x, me.aimTarget.z - me.pos.z) - me.yaw)
		if (Math.abs(want) > def.gun.arc * DRIVE.casemateTurnAt) {
			steer = clamp(want * 2, -DRIVE.casemateSteer, DRIVE.casemateSteer)
		}
	}
	const speedK = 1 - DRIVE.speedTurnLoss * Math.min(1, Math.abs(me.speed) / def.speed)
	const yawTarget = steer * def.hullTurn * me.crew.drive * speedK * (me.speed < -0.5 ? -1 : 1)
	me.yawRate += (yawTarget - me.yawRate) * Math.min(1, DRIVE.yawResponse * dt)
	me.yaw += me.yawRate * dt
	me.syncAxes()
}

/**
 * Steep ground ahead, deep water or the world edge. A tank already past the water or edge limit (shoved there by
 * another one) is refused only the moves that take it further: it can always drive back out.
 */
function hitsWall(me: Tank, t: Terrain, ox: number, oz: number): boolean {
	const { x, z } = me.pos
	t.gradient(x, z, tmpG)
	const ahead = (tmpG.x * me.fx + tmpG.y * me.fz) * Math.sign(me.speed || 1)
	// Up on a railway bridge the deck is level, whatever the bank's ends under it are
	const onDeck = (t.railway?.deck(x, z, me.pos.y) ?? null) !== null
	if (ahead > DRIVE.maxSlope && !onDeck) return true
	const depth = t.waterDepth(x, z)
	if (depth > DRIVE.deepWater && depth >= t.waterDepth(ox, oz)) return true
	const edge = WORLD_HALF - DRIVE.edgeMargin
	return (Math.abs(x) > edge && Math.abs(x) > Math.abs(ox)) || (Math.abs(z) > edge && Math.abs(z) > Math.abs(oz))
}
