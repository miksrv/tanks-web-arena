import * as THREE from 'three'
import { AIR, AMMO, GRAVITY } from '../config'
import { distXZ } from '../core/math'
import type { ShotParams, Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import { airOf, groundAt, heightOver, velocity } from './flight'

const tmpV = new THREE.Vector3()

/** A random normal deviate (Box–Muller). */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())

/**
 * A round from the wing guns: along the nose with their spread, the aircraft's own speed added to the shell's (they
 * are fired forward from a moving gun).
 */
export function gunShot(t: Tank): ShotParams {
	const g = t.def.gun
	const origin = t.view.muzzle(new THREE.Vector3())
	const dir = new THREE.Vector3(
		Math.sin(t.yaw) * Math.cos(t.pitch),
		Math.sin(t.pitch),
		Math.cos(t.yaw) * Math.cos(t.pitch),
	)
	const s = AIR.gunSpread * (t.gunDamaged > 0 ? 2 : 1)
	dir.x += gauss() * s
	dir.y += gauss() * s
	dir.z += gauss() * s
	const v = dir.normalize().multiplyScalar(g.shellSpeed).add(velocity(t, tmpV))
	const speed = v.length()
	return {
		origin,
		breech: origin.clone(),
		dir: v.divideScalar(speed),
		speed,
		ammo: AMMO.ap,
		pen: g.pen,
		dmg: g.dmg,
		caliber: g.caliber,
		splash: 0,
		howitzer: false,
		rocket: false,
		shock: false,
	}
}

/** The bomb leaves the aircraft (null: it has none): it falls from under the fuselage at the aircraft's speed. */
export function dropBomb(t: Tank): ShotParams | null {
	if (!t.alive || t.bombs <= 0) return null
	t.bombs--
	const b = airOf(t).bomb
	const v = velocity(t, new THREE.Vector3())
	const speed = Math.max(1, v.length())
	const origin = t.pos.clone()
	origin.y -= 1.2
	return {
		origin,
		breech: origin.clone(),
		dir: v.divideScalar(speed),
		speed,
		ammo: AMMO.he,
		pen: b.pen,
		dmg: b.dmg,
		caliber: b.caliber,
		splash: b.splash,
		howitzer: false,
		rocket: false,
		shock: false,
		life: AIR.fallMax,
	}
}

/**
 * Where the bomb would come down if dropped now (the bomb sight of the HUD and the bots' release): its fall from
 * here at the aircraft's velocity, step by step onto the ground. Null when it would not land within `fallMax` s.
 */
export function bombFall(t: Tank, terrain: Terrain, out = new THREE.Vector3()): THREE.Vector3 | null {
	const v = velocity(t, tmpV)
	let { x, z } = t.pos
	let y = t.pos.y - 1.2
	let vy = v.y
	const dt = AIR.fallStep
	for (let time = 0; time < AIR.fallMax; time += dt) {
		const nx = x + v.x * dt
		const nz = z + v.z * dt
		const ny = y + vy * dt - 0.5 * GRAVITY * dt * dt
		vy -= GRAVITY * dt
		const ground = groundAt(terrain, nx, nz)
		if (ny <= ground) {
			// Between the last two steps, where the fall crossed the ground
			const k = (y - groundAt(terrain, x, z)) / Math.max(1e-3, y - groundAt(terrain, x, z) - (ny - ground))
			return out.set(x + (nx - x) * k, ground, z + (nz - z) * k)
		}
		x = nx
		y = ny
		z = nz
	}
	return null
}

/**
 * Over its own base, low: after `rearm` s there the bomb is aboard again and the guns are full. Returns true the
 * moment it is done.
 */
export function rearm(t: Tank, dt: number, base: { x: number; z: number }, terrain: Terrain): boolean {
	const needs = t.bombs < 1 || t.ammoShare < 1
	const over = distXZ(t.pos, base) < AIR.rearmRadius && heightOver(t, terrain) < AIR.rearmHeight
	if (!needs || !over) {
		t.rearming = 0
		return false
	}
	t.rearming += dt
	if (t.rearming < airOf(t).rearm) return false
	t.rearming = 0
	t.bombs = 1
	t.rack.refill()
	t.reload = 0
	t.magLeft = 0
	return true
}
