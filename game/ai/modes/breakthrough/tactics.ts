import type { PointTactic } from '../types'

/**
 * Breakthrough, the attacking side: the way its bots come at the sector's circle (`approach`). Whatever the way, the
 * side goes in as one and drives into the circle, the defenders' place to come back at, stopping on the way only to
 * shoot (`rush`, `together`).
 */
export const ATTACK: readonly PointTactic[] = [
	{ id: 'storm', weight: 1, approach: 'front', hold: 'in', rush: 'all', together: true }, // everyone the straight way
	{ id: 'pincer', weight: 0.8, approach: 'pincer', hold: 'in', rush: 'all', together: true }, // round both flanks of the point at once
	{ id: 'flank', weight: 0.6, approach: 'flank', hold: 'in', rush: 'all', together: true }, // everyone round one flank
	{ id: 'fork', weight: 1, approach: 'fork', hold: 'in', rush: 'all', together: true }, // half the straight way, half round a flank
]
/** Breakthrough, the defending side: how it holds the sector's circle (`hold`). */
export const DEFENCE: readonly PointTactic[] = [
	{ id: 'hold', weight: 1, approach: 'front', hold: 'in' }, // everyone stands on the circle
	{ id: 'core', weight: 1, approach: 'front', hold: 'core' }, // the heavies on the circle, the rest in cover around it
	{ id: 'ring', weight: 0.8, approach: 'front', hold: 'ring' }, // everyone in cover around it, in once it is entered
	{ id: 'forward', weight: 0.5, approach: 'front', hold: 'forward' }, // well ahead of it, meeting the attack on its way
]
