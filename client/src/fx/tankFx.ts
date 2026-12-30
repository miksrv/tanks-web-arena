import * as THREE from 'three'
import { ENGINES, TANK_FX, TANK_VIEW, type EngineVoice } from '@game/config'
import { jitter } from '@game/core/math'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import type { Particles } from './particles'

const { dust: DUST, exhaust: EX } = TANK_FX
const TORCH = TANK_VIEW.torch
const at = new THREE.Vector3()

/** What the effects remember of a tank between frames: its gear, its throttle and the black smoke still to come. */
interface FxState {
	gear: number
	throttle: number
	soot: number
}
const states = new WeakMap<Tank, FxState>()

/** How dusty the map is under any tank (its season and weather): 0 on snow and in the rain. */
export function mapDust(terrain: Terrain): number {
	return (DUST.season[terrain.season] ?? 1) * (DUST.weather[terrain.weather] ?? 1)
}

/**
 * A rack burning out through the roof (`TankView.torch`): a jet of flame straight up from the hatch, roaring at
 * first and sinking to a flicker, and smoke from the muzzle long after it.
 */
function torch(particles: Particles, t: Tank, dt: number) {
	const age = t.view.torch
	if (age < TORCH.time) {
		const k = age < TORCH.peak ? 1 : 1 - (age - TORCH.peak) / (TORCH.time - TORCH.peak)
		const { x, y, z } = t.view.hatch(at)
		for (let n = TORCH.rate * (0.25 + 0.75 * k) * dt; n > 0; n--) {
			if (n < 1 && Math.random() > n) break
			const up = (TORCH.up[0] + Math.random() * (TORCH.up[1] - TORCH.up[0])) * (0.35 + 0.65 * k)
			const white = Math.random() * 0.35 * k
			particles.emit({
				x: x + jitter(0.25),
				y: y + Math.random() * 0.6,
				z: z + jitter(0.25),
				vx: jitter(1.1),
				vy: up,
				vz: jitter(1.1),
				life: 0.22 + Math.random() * 0.22,
				size: 0.7 + Math.random() * 0.4,
				grow: 2.4,
				r: 1,
				g: 0.42 + white,
				b: 0.08 + white * 0.6,
				alpha: 0.95,
				hot: 0.9,
				glow: 1,
			})
		}
		// Black smoke rolls off the top of the jet
		if (Math.random() < 16 * dt)
			particles.smoke(x + jitter(0.6), y + 2.5 + 4 * k * Math.random(), z + jitter(0.6), 1.6)
	}
	if (t.def.shape.launcher || Math.random() > TORCH.smokeRate * dt) return
	const m = t.view.muzzle(at)
	particles.smoke(m.x, m.y, m.z, 0.45)
}

/**
 * Per-frame particles of one tank: wreck smoke, engine fire, track dust and exhaust. `dust` is the map's
 * (`mapDust`): the ground under the tank scales it further.
 */
export function emitTankFx(particles: Particles, t: Tank, dt: number, terrain: Terrain, dust: number) {
	// [air] if (t.def.air) {
	// [air] 	// An aircraft: no dust, no exhaust to see; a trail of smoke shot down, flames while it burns
	// [air] 	if (!t.alive && Math.random() < 30 * dt) particles.smoke(t.pos.x, t.pos.y, t.pos.z, 1.2)
	// [air] 	if (t.burning > 0 && Math.random() < 20 * dt) particles.fire(t.pos.x - t.fx * 2, t.pos.y, t.pos.z - t.fz * 2)
	// [air] 	return
	// [air] }
	if (!t.alive) {
		if (t.view.torch < TORCH.smoke) torch(particles, t, dt)
		if (Math.random() < 2.5 * dt) {
			particles.smoke(t.pos.x + jitter(2), t.pos.y + t.view.hullTop + 0.5, t.pos.z + jitter(2), 1.5)
		}
		return
	}
	if (t.burning > 0 && Math.random() < 14 * dt) {
		particles.fire(t.pos.x - t.fx * 1.5, t.pos.y + t.view.hullTop, t.pos.z - t.fz * 1.5)
	}
	const sp = Math.abs(t.speed)
	if (dust > 0 && sp > DUST.minSpeed) {
		const ground = dust * (DUST.biome[terrain.biome(t.pos.x, t.pos.z)] ?? 0)
		if (Math.random() < sp * DUST.rate * ground * dt) {
			const side = Math.random() < 0.5 ? 1 : -1
			const w = t.def.shape.hullW / 2
			particles.dust(
				t.pos.x - t.fx * 2 + t.fz * side * w,
				t.pos.y,
				t.pos.z - t.fz * 2 - t.fx * side * w,
				-t.fx * t.speed,
				-t.fz * t.speed,
				Math.min(1, sp / 12),
			)
		}
	}
	exhaust(particles, t, dt, sp)
}

/** The pipes: thin smoke at idle, more under load, a black cloud on a kick of the throttle and on a shift up. */
function exhaust(particles: Particles, t: Tank, dt: number, sp: number) {
	const e: EngineVoice = ENGINES[t.def.engine]
	let s = states.get(t)
	if (!s) states.set(t, (s = { gear: 0, throttle: 0, soot: 0 }))
	const move = Math.min(1, sp / Math.max(0.1, t.def.speed * t.engine))
	// The gear the revs are in: climbing past the top of one shifts up (a petrol-electric drive has no gears)
	const pos = move * e.gears
	if (pos > s.gear + 1) {
		s.gear = Math.min(e.gears - 1, Math.floor(pos))
		if (!e.electric) s.soot = Math.max(s.soot, EX.soot.shift)
	} else if (pos < s.gear - 0.25) s.gear = Math.max(0, Math.floor(pos))
	// The foot down from a standstill or low speed
	const throttle = Math.abs(t.throttle)
	if (throttle > 0.5 && s.throttle <= 0.5 && move < 0.5) s.soot = Math.max(s.soot, EX.soot.kick)
	s.throttle = throttle
	const load = throttle * (1 - move)
	const diesel = EX.petrol + (1 - EX.petrol) * e.diesel
	const back = t.def.shape.hullL * 0.5
	const y = t.pos.y + t.view.hullTop * 0.62
	// The pipes either side of the rear plate (a German muffler: its two outlets nearer the middle)
	const side = (Math.random() < 0.5 ? 1 : -1) * t.def.shape.hullW * (t.def.nation === 'germany' ? 0.13 : 0.22)
	const x = t.pos.x - t.fx * back + t.fz * side
	const z = t.pos.z - t.fz * back - t.fx * side
	if (s.soot > 0) {
		s.soot -= dt
		if (Math.random() < EX.soot.rate * diesel * dt) particles.soot(x, y, z, -t.fx, -t.fz, diesel)
	} else if (Math.random() < (EX.idleRate + load * EX.loadRate) * dt) {
		particles.exhaust(x, y, z, load * diesel)
	}
}
