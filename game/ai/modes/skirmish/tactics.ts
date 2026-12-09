import { LANE_TACTICS as T } from '../lanes'
import type { LaneTactic } from '../types'

/**
 * Skirmish: nobody comes back, so a side is as likely to wait for the enemy as to go at it. Add a line here for a
 * tactic of its own.
 */
export const TACTICS: readonly LaneTactic[] = [
	{ ...T.column, weight: 0.3 },
	{ ...T.fork, weight: 0.25 },
	{ ...T.ambush, weight: 0.2 },
	{ ...T.pincer, weight: 0.15 },
	{ ...T.rush, weight: 0.1 },
]
