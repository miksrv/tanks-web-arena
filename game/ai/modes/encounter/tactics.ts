import type { PointTactic } from '../types'

/**
 * Encounter: how a side comes at the point in the middle while it is not its own, and how it holds it once it is.
 * Add a line here for a new one.
 */
export const TACTICS: readonly PointTactic[] = [
	{ id: 'centre', weight: 1, approach: 'front', hold: 'ring' }, // straight in, then spread out around it
	{ id: 'pincer', weight: 0.8, approach: 'pincer', hold: 'ring' }, // round both sides of the town
	{ id: 'fist', weight: 0.8, approach: 'fork', hold: 'core' }, // the heavies sit on the point, the rest work round it
	{ id: 'flank', weight: 0.6, approach: 'flank', hold: 'forward' }, // round one side, then meet the enemy ahead of it
]
