import type { Tactic } from '../types'

/** Breakthrough, the attacking side: everyone into the sector's circle. */
export const ATTACK: readonly Tactic[] = [{ id: 'storm', weight: 1 }]
/** Breakthrough, the defending side: everyone stands on the sector's circle. */
export const DEFENCE: readonly Tactic[] = [{ id: 'hold', weight: 1 }]
