import { LANE_TACTICS } from '../lanes'
import type { LaneTactic } from '../types'

/** Encounter: the shared lane tactics as they are (the neutral base is on the middle lane). */
export const TACTICS: readonly LaneTactic[] = [...LANE_TACTICS]
