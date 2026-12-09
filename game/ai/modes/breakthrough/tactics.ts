import type { PointTactic } from '../types'

/** Breakthrough, the attacking side: the way its bots come at the sector's circle (`approach`). */
export const ATTACK: readonly PointTactic[] = [
	{ id: 'storm', weight: 1, approach: 'front', hold: 'in' }, // everyone the straight way
	{ id: 'pincer', weight: 0.8, approach: 'pincer', hold: 'in' }, // round both flanks of the point at once
	{ id: 'flank', weight: 0.6, approach: 'flank', hold: 'in' }, // everyone round one flank
	{ id: 'fork', weight: 1, approach: 'fork', hold: 'in' }, // half pin the defence from the front, half come round
]
/** Breakthrough, the defending side: how it holds the sector's circle (`hold`). */
export const DEFENCE: readonly PointTactic[] = [
	{ id: 'hold', weight: 1, approach: 'front', hold: 'in' }, // everyone stands on the circle
	{ id: 'core', weight: 1, approach: 'front', hold: 'core' }, // the heavies on the circle, the rest in cover around it
	{ id: 'ring', weight: 0.8, approach: 'front', hold: 'ring' }, // everyone in cover around it, in once it is entered
	{ id: 'forward', weight: 0.5, approach: 'front', hold: 'forward' }, // well ahead of it, meeting the attack on its way
]
