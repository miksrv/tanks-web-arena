import { AIR, PLANES, type BattleMode } from '../config'
import type { Tank, WorldRefs } from '../tank/tank'

/** A battle of this mode has aircraft (and an anti-aircraft vehicle in each side). */
export const airMode = (mode: BattleMode) => AIR.modes.includes(mode)

/** `team`'s aircraft is free to take: none of the side is up in it now. */
export function airFree(team: 0 | 1, all: readonly Tank[]): boolean {
	return !all.some((t) => t.team === team && t.def.air && t.alive)
}

/**
 * The battle's vehicles into the world's two lists, in place: the ground's and the air's (`WorldRefs`). Called when a
 * vehicle changes between the two (`Match.respawn`'s refit) and when the teams are made.
 */
export function sortFleet(all: readonly Tank[], w: WorldRefs) {
	w.tanks.length = 0
	w.air.length = 0
	for (const t of all) (t.def.air ? w.air : w.tanks).push(t)
}

/**
 * Coming back: into its side's aircraft if it asked for it, the mode has aircraft and nobody of the side is up in it;
 * otherwise into its own vehicle again. Returns true when it changed vehicle.
 */
export function refitFor(t: Tank, all: readonly Tank[], mode: BattleMode): boolean {
	// A bot rolls for it each time (an anti-aircraft crew stays on its guns); the player chose on the map of places
	if (!t.isPlayer) t.wantsAir = !t.homeDef.aa && Math.random() < AIR.botChance
	const def = t.wantsAir && airMode(mode) && airFree(t.team, all) ? PLANES[t.homeDef.nation] : t.homeDef
	if (def === t.def) return false
	t.refit(def)
	return true
}
