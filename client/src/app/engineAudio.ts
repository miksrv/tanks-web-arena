import type { Audio } from '../fx/audio'
import type { EngineSource } from '../fx/engineMix'
import type { EngineState } from '../fx/engineSound'
import type { Tank } from '@game/tank/tank'

/** An engine switched off (the garage, a wreck). */
const ENGINE_OFF: EngineState = { throttle: 0, speed: 0, maxSpeed: 1, turn: 0, traverse: 0, alive: false }

/** What the engine and the running gear of a tank are doing, for its sound. */
function engineState(t: Tank): EngineState {
	return {
		throttle: t.throttle,
		speed: t.speed,
		maxSpeed: t.def.speed,
		turn: t.yawRate,
		traverse: t.turretRate / t.def.turretTurn,
		alive: t.alive,
	}
}

/**
 * The other vehicles whose engines the player may hear: those drawn on screen (an unspotted enemy stays silent, so
 * the sound gives away nothing the eyes do not).
 */
function engineSources(tanks: readonly Tank[], own: Tank | null): EngineSource[] {
	const out: EngineSource[] = []
	for (const t of tanks) {
		// [no-air] begin
		if (t === own || !t.alive || !t.view.group.visible) continue
		// [no-air] end
		// [air] if (t === own || !t.alive || !t.view.group.visible || t.def.air) continue
		out.push({
			...engineState(t),
			traverse: 0,
			key: t,
			engine: t.def.engine,
			role: t.def.role,
			x: t.pos.x,
			z: t.pos.z,
		})
	}
	return out
}

/**
 * Per frame: the player's engine and the vehicles around, and their guns' shots made ready. Nothing is
 * simulated in the garage: the tank's last throttle must not keep the engine roaring there.
 */
export function playEngines(audio: Audio, garage: boolean, player: Tank, tanks: readonly Tank[]) {
	// Every gun of the battle has its shot made before it is first fired, every engine its loops before it is heard
	audio.prepareEngine(player.def)
	audio.prepareGun(player.def.gun.sound)
	if (!garage)
		for (const t of tanks) {
			audio.prepareEngine(t.def)
			audio.prepareGun(t.def.gun.sound)
		}
	if (garage) {
		audio.engine(player.def, ENGINE_OFF)
		audio.traffic([])
		// [air] audio.aircraft([])
		return
	}
	// [no-air] begin
	audio.engine(player.def, engineState(player))
	// [no-air] end
	// [air] // In an aircraft the tank's engine is off; the aircraft are heard by their own voice
	// [air] audio.engine(player.homeDef, player.def.air ? ENGINE_OFF : engineState(player))
	audio.traffic(engineSources(tanks, player))
	// [air] audio.aircraft(
	// [air] 	tanks
	// [air] 	.filter((t) => t.def.air && t.alive && !t.crashed && (t === player || t.view.group.visible))
	// [air] 	.map((t) => ({
	// [air] 				key: t,
	// [air] 				x: t.pos.x,
	// [air] 				y: t.pos.y - player.pos.y,
	// [air] 				z: t.pos.z,
	// [air] 				throttle: t.throttle,
	// [air] 				speed: t.speed,
	// [air] 				own: t === player,
	// [air] 	})),
	// [air] )
}
