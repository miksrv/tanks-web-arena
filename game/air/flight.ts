import * as THREE from 'three'
import { AIR, GRAVITY, WORLD_HALF, type AirDef } from '../config'
import { wrapAngle } from '../core/math'
import type { Tank, WorldRefs } from '../tank/tank'
import type { Terrain } from '../world/terrain'

const { clamp } = THREE.MathUtils
const push = { x: 0, z: 0 }

/** The aircraft's definition (only ever called for one). */
export function airOf(t: Tank): AirDef {
	if (!t.def.air) throw new Error(`${t.def.id} is not an aircraft`)
	return t.def.air
}

/** Its velocity, m/s: along the nose (heading `yaw`, `pitch` nose up) at its speed. */
export function velocity(t: Tank, out = new THREE.Vector3()): THREE.Vector3 {
	const c = Math.cos(t.pitch)
	return out.set(Math.sin(t.yaw) * c, Math.sin(t.pitch), Math.cos(t.yaw) * c).multiplyScalar(t.speed)
}

/** The ground under (x, z) as an aircraft meets it: the land, or the water over it. */
export function groundAt(terrain: Terrain, x: number, z: number): number {
	return terrain.height(x, z) + terrain.waterDepth(x, z)
}

/** m over the ground under it. */
export const heightOver = (t: Tank, terrain: Terrain) => t.pos.y - groundAt(terrain, t.pos.x, t.pos.z)

/** Into the battle over (x, z), heading `yaw`, at its height and speed, the bomb aboard and the throttle open. */
export function takeOff(t: Tank, terrain: Terrain) {
	const a = airOf(t)
	t.pos.y = groundAt(terrain, t.pos.x, t.pos.z) + AIR.spawnHeight
	t.speed = a.cruise * AIR.spawnSpeed
	t.pitch = t.roll = t.yawRate = 0
	t.throttle = 0.8
	t.bombs = 1
	t.rearming = 0
	t.crashed = false
	t.aimTarget.set(t.pos.x + t.fx * 500, t.pos.y, t.pos.z + t.fz * 500)
}

/**
 * Where the pilot steers: at the aimed point, except near the map's edge (back toward the middle) and over the ceiling
 * (level, or down).
 */
function goal(t: Tank, terrain: Terrain): { yaw: number; pitch: number } {
	let dx = t.aimTarget.x - t.pos.x
	let dz = t.aimTarget.z - t.pos.z
	const dy = t.aimTarget.y - t.pos.y
	const lim = WORLD_HALF - AIR.edge
	if (Math.abs(t.pos.x) > lim || Math.abs(t.pos.z) > lim) {
		dx = -t.pos.x
		dz = -t.pos.z
	}
	let pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1)
	if (heightOver(t, terrain) > AIR.ceiling) pitch = Math.min(pitch, -0.1)
	return { yaw: Math.atan2(dx, dz), pitch: clamp(pitch, -1.35, 0.8) }
}

/**
 * One step of flight: the nose turns toward the aimed point as fast as the aircraft turns (banking into the turn),
 * the throttle sets the speed it gains toward, a climb costs speed and a dive gives it.
 */
export function fly(t: Tank, dt: number, terrain: Terrain) {
	const a = airOf(t)
	const engine = t.engineDamaged > 0 ? 0.75 : 1
	const g = goal(t, terrain)
	const slow = clamp(t.speed / a.cruise, 0.55, 1.25)
	const turn = a.turn * slow
	const want = clamp(wrapAngle(g.yaw - t.yaw) * AIR.steer, -turn, turn)
	t.yawRate += (want - t.yawRate) * Math.min(1, 4 * dt)
	t.yaw += t.yawRate * dt
	t.syncAxes()
	// Into a turn to the left (+yaw), the left wing goes down: roll is the left side up
	const bank = -(t.yawRate / a.turn) * a.bank
	t.roll += (bank - t.roll) * Math.min(1, 3 * dt)
	const pitchStep = a.pitchRate * slow * dt
	t.pitch += clamp(g.pitch - t.pitch, -pitchStep, pitchStep)
	const target = (a.min + (a.cruise - a.min) * clamp(t.throttle, 0, 1)) * engine
	t.speed += clamp(target - t.speed, -a.accel * dt, a.accel * dt)
	t.speed -= GRAVITY * Math.sin(t.pitch) * dt
	t.speed = clamp(t.speed, a.min * 0.8, a.dive)
	move(t, dt)
}

/** A shot-down aircraft: no one at the controls, the nose drops and it rolls until it strikes. */
export function fall(t: Tank, dt: number) {
	t.pitch = Math.max(-1.3, t.pitch - AIR.fallPitch * dt)
	t.roll += AIR.fallRoll * dt
	t.yaw += t.yawRate * dt
	t.syncAxes()
	t.speed = Math.min(airOf(t).dive, t.speed + GRAVITY * 0.5 * dt)
	move(t, dt)
}

function move(t: Tank, dt: number) {
	const c = Math.cos(t.pitch)
	t.pos.x += Math.sin(t.yaw) * c * t.speed * dt
	t.pos.y += Math.sin(t.pitch) * t.speed * dt
	t.pos.z += Math.cos(t.yaw) * c * t.speed * dt
}

/** The aircraft is down on the ground, on a wood or a building (or under the water). */
export function struck(t: Tank, w: WorldRefs): boolean {
	const { x, y, z } = t.pos
	const over = y - groundAt(w.terrain, x, z)
	if (over < AIR.floor) return true
	if (over > AIR.obstacle + 25) return false
	if (over < AIR.obstacle && w.props.treeAt(x, z, 2)) return true
	return w.buildings.collideCircle(x, z, 1.5, push, y)
}
