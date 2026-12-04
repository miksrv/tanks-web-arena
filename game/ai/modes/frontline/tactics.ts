import type { Tactic } from '../types'

/**
 * A frontline tactic: how the team weighs the points. `mids`: weights of the three middle points (the first is the
 * tactic's own flank, either one at random); `base`: weight of the enemy base once enough of the middle is held
 * (`BOT_AI.front.baseAfter`); `guard`: bots left standing on each middle point the team holds.
 */
export interface FrontTactic extends Tactic {
	mids: readonly [number, number, number]
	base: number
	guard: number
}

/** One is picked at random for each side at the start of a battle. Add a line for a new one. */
export const TACTICS: readonly FrontTactic[] = [
	{ id: 'spread', weight: 1, mids: [1, 1, 1], base: 0.5, guard: 0 }, // a wide front: all three points at once
	{ id: 'centre', weight: 1, mids: [0.5, 2.2, 0.5], base: 0.6, guard: 0 }, // a fist through the middle
	{ id: 'flank', weight: 1, mids: [2.4, 1, 0.3], base: 0.8, guard: 0 }, // one flank in force, then roll the line up
	{ id: 'breakthrough', weight: 1, mids: [1, 1.2, 1], base: 2.5, guard: 0 }, // two points, then straight for their base
	{ id: 'hold', weight: 1, mids: [1.4, 1.4, 0.4], base: 0, guard: 1 }, // take two points, dig in, never the base
]
