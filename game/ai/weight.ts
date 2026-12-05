import { BOT_AI } from '../config'
import { inZone, type CaptureZone } from '../match/capture'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'

/**
 * Bots weigh a side the way a circle's capture does (`Capture`): by the sum of its tanks' hidden ratings
 * (`TankDef.rating`), not by their count, so one heavy counts for more than two light tanks.
 */
export const weightOf = (tanks: Iterable<Tank>): number => {
	let sum = 0
	for (const t of tanks) sum += t.def.rating
	return sum
}

/** The average rating of `team`'s vehicles: what one tank of it weighs, to turn a weight into a number of tanks. */
export function averageRating(w: WorldRefs, team: 0 | 1): number {
	const own = w.tanks.filter((t) => t.team === team)
	return own.length ? weightOf(own) / own.length : 1
}

/** The summed rating of the enemies of `team` it sees within `r` of `p`. */
export function seenWeightNear(
	w: WorldRefs,
	team: 0 | 1,
	p: { x: number; z: number },
	r: number,
	time: number,
): number {
	let sum = 0
	for (const o of w.tanks) {
		if (o.team === team || !o.alive || !Spotting.visibleTo(team, o, time)) continue
		if (Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < r) sum += o.def.rating
	}
	return sum
}

/**
 * Is a circle no place for `team`'s scout: an enemy stands in it, or one it sees is within `scoutSafe` of it, close
 * enough to shoot a light tank off it. Then the scout goes elsewhere (another point, round a flank, the enemy rear).
 */
export function underFire(w: WorldRefs, team: 0 | 1, z: CaptureZone, time: number): boolean {
	if (w.tanks.some((o) => o.alive && o.team !== team && inZone(z, o.pos.x, o.pos.z))) return true
	return seenWeightNear(w, team, z, BOT_AI.front.scoutSafe, time) > 0
}
