import type { PointTactic } from '../types'

/**
 * Assault, the attacking side: its bots gather out of the fight and drive into the base by groups, without
 * stopping on the way (`together`, `rush`), the odd group round a flank (`around`). Add a line for a new one.
 */
export const ATTACK: readonly PointTactic[] = [
	{ id: 'storm', weight: 1, approach: 'front', hold: 'in', rush: true, together: true, around: 0.15 }, // nearly always straight in
	{ id: 'mixed', weight: 1, approach: 'front', hold: 'in', rush: true, together: true, around: 0.35 }, // now straight, now round a flank
]
/** Assault, the defending side: how it holds its base (`hold`). */
export const DEFENCE: readonly PointTactic[] = [
	{ id: 'hold', weight: 1, approach: 'front', hold: 'ring' }, // from cover around the base
	{ id: 'forward', weight: 0.7, approach: 'front', hold: 'forward' }, // well ahead of it, meeting the attack on its way
	{ id: 'core', weight: 0.8, approach: 'front', hold: 'core' }, // the heavies in the circle, the rest around it
]
