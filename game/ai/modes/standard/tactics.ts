import { LANE_TACTICS } from '../lanes'
import type { LaneTactic } from '../types'

/** Standard battle: the shared lane tactics as they are. Add a line here for a tactic of its own. */
export const TACTICS: readonly LaneTactic[] = [...LANE_TACTICS]
