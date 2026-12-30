import type { PointTactic } from '../types'

/**
 * Breakthrough, the attacking side: its bots gather out of the fight and drive into the sector's circle by groups,
 * without stopping on the way (`together`, `rush`), the odd group round a flank (`around`).
 */
export const ATTACK: readonly PointTactic[] = [
	{ id: 'storm', weight: 1, approach: 'front', hold: 'in', rush: true, together: true, around: 0.15 }, // nearly always straight in
	{ id: 'mixed', weight: 1, approach: 'front', hold: 'in', rush: true, together: true, around: 0.35 }, // now straight, now round a flank
]
/** Breakthrough, the defending side: how it holds the sector's circle (`hold`). */
export const DEFENCE: readonly PointTactic[] = [
	{ id: 'hold', weight: 1, approach: 'front', hold: 'in' }, // everyone stands on the circle
	{ id: 'core', weight: 1, approach: 'front', hold: 'core' }, // the heavies on the circle, the rest in cover around it
	{ id: 'ring', weight: 0.8, approach: 'front', hold: 'ring' }, // everyone in cover around it, in once it is entered
	{ id: 'forward', weight: 0.5, approach: 'front', hold: 'forward' }, // well ahead of it, meeting the attack on its way
]
