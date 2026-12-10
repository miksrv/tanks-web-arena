import type { Tank, WorldRefs } from '../tank/tank'
import { BOT_AI } from '../config'
import { vantage } from './positions'
import { friendSpots } from './steering'
import type { Pt } from './types'

// New spots for a holding bot: toward a target it cannot see from where it stands, or aside from a blow.

/** Ground that sees the target `t`, 25 m toward it. */
export function spotToward(w: WorldRefs, me: Tank, t: Tank): Pt {
	const dx = t.pos.x - me.pos.x
	const dz = t.pos.z - me.pos.z
	const l = Math.hypot(dx, dz) || 1
	const around = { x: me.pos.x + (dx / l) * 25, z: me.pos.z + (dz / l) * 25 }
	return vantage(w, around, 20, {
		watch: { x: t.pos.x, y: t.pos.y + 1.5, z: t.pos.z },
		bushes: me.def.role === 'td' || me.def.role === 'light',
		avoid: friendSpots(w, me),
	})
}

/** A spot `hitShift` m to a random side of the line from `from`, a little further back, away from the `old` one. */
export function spotAside(w: WorldRefs, me: Tank, from: Tank, old: Pt | null): Pt {
	const dx = me.pos.x - from.pos.x
	const dz = me.pos.z - from.pos.z
	const l = Math.hypot(dx, dz) || 1
	const side = (Math.random() < 0.5 ? 1 : -1) * BOT_AI.core.hitShift
	const around = {
		x: me.pos.x + (-dz / l) * side + (dx / l) * 10,
		z: me.pos.z + (dx / l) * side + (dz / l) * 10,
	}
	const avoid = friendSpots(w, me)
	if (old) avoid.push(old)
	return vantage(w, around, 15, {
		watch: { x: from.pos.x, y: from.pos.y + 1.5, z: from.pos.z },
		bushes: me.def.role === 'td' || me.def.role === 'light',
		avoid,
	})
}
