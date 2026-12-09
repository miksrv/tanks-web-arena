import type { BattleMode } from '../../config'
import { assault } from './assault'
import { breakthrough } from './breakthrough'
import { encounter } from './encounter'
import { frontline } from './frontline'
import { skirmish } from './skirmish'
import { standard } from './standard'
import type { ModeAi } from './types'

export type { Brief, LanePlan, ModeAi, PointTactic, Stance, Tactic, TeamPlan } from './types'

/** How the bots play each battle mode. A new mode: its folder here, and its line in this table. */
export const MODE_AI: Record<BattleMode, ModeAi> = {
	skirmish,
	standard,
	encounter,
	assault,
	frontline,
	breakthrough,
}
