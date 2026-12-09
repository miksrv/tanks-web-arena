import { LANE_TACTICS as T } from '../lanes'
import type { LaneTactic } from '../types'

/**
 * Standard battle: tanks come back, so pressing on costs less than in a skirmish and waiting gains less. Add a line
 * here for a tactic of its own.
 */
export const TACTICS: readonly LaneTactic[] = [
	{ ...T.column, weight: 0.3 },
	{ ...T.fork, weight: 0.25 },
	{ ...T.rush, weight: 0.2 },
	{ ...T.pincer, weight: 0.15 },
	{ ...T.ambush, weight: 0.1 },
]
