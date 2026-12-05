import type { Tactic } from '../types'

/** Assault, the attacking side: everyone for the base. Add a line for a new one. */
export const ATTACK: readonly Tactic[] = [{ id: 'storm', weight: 1 }]
/** Assault, the defending side: everyone around the base. */
export const DEFENCE: readonly Tactic[] = [{ id: 'hold', weight: 1 }]
