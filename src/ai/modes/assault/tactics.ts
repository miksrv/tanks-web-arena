import { LANE_TACTICS } from '../lanes'
import type { LaneTactic } from '../types'

/** Assault, the attacking side: the shared lane tactics as they are. */
export const ATTACK: readonly LaneTactic[] = [...LANE_TACTICS]
/** Assault, the defending side: the same (its groups hold the middle of their lanes). */
export const DEFENCE: readonly LaneTactic[] = [...LANE_TACTICS]
