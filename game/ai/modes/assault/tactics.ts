import type { PointTactic } from '../types'

/**
 * Assault, the attacking side: the way its bots come at the base (`approach`). Its lights and mediums go
 * straight for the circle, the heavies and tank destroyers fight behind them (`rush`). Add a line for a new one.
 */
export const ATTACK: readonly PointTactic[] = [
	{ id: 'storm', weight: 1, approach: 'front', hold: 'in', rush: 'fast' }, // everyone the straight way
	{ id: 'pincer', weight: 1, approach: 'pincer', hold: 'in', rush: 'fast' }, // round both flanks of the base at once
	{ id: 'flank', weight: 0.8, approach: 'flank', hold: 'in', rush: 'fast' }, // everyone round one flank
	{ id: 'fork', weight: 1, approach: 'fork', hold: 'in', rush: 'fast' }, // half pin the defence from the front, half come round
]
/** Assault, the defending side: how it holds its base (`hold`). */
export const DEFENCE: readonly PointTactic[] = [
	{ id: 'hold', weight: 1, approach: 'front', hold: 'ring' }, // from cover around the base
	{ id: 'forward', weight: 0.7, approach: 'front', hold: 'forward' }, // well ahead of it, meeting the attack on its way
	{ id: 'core', weight: 0.8, approach: 'front', hold: 'core' }, // the heavies in the circle, the rest around it
]
