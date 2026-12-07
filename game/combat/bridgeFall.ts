import type { Tank, WorldRefs } from '../tank/tank'
import { WATER_LEVEL, type Crossing } from '../world/terrain'

/**
 * Every tank on the deck of a bridge just brought down goes with it: destroyed at once, whatever its health and its
 * shield after a return, credited to nobody. Not in an online battle's browser: the server tells who was lost.
 */
export function dropFromFallen(w: WorldRefs) {
	const fallen = w.buildings.fallen
	while (fallen.length) {
		const c = fallen.pop()
		if (c) for (const t of w.tanks) if (t.alive && onDeck(c, t)) wreck(t)
	}
}

/** On the deck: within its length and width (a hull's half-width spare), above the water. */
function onDeck(c: Crossing, t: Tank): boolean {
	const dx = t.pos.x - c.x
	const dz = t.pos.z - c.z
	const along = Math.abs(dx * c.nx + dz * c.nz)
	const across = Math.abs(-dx * c.nz + dz * c.nx)
	return along < c.half && across < c.hw + 1.5 && t.pos.y > WATER_LEVEL + 0.3
}

function wreck(t: Tank) {
	t.shield = 0
	t.damage(t.hp, null, false)
}
