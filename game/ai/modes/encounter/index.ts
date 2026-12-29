import { BOT_AI, MATCH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/**
 * Encounter: no bases, one point in the middle (a town or a factory district stands on it), tanks that come back at
 * their start. The fight is in the middle, not spread over the map. While the point is not ours, every class but the
 * artillery drives into the circle, all of them, and takes it: the straight way or round the town's sides, by the
 * tactic of the battle (`tactics.ts`). Once it is ours they hold it by the same tactic: spread out in cover around
 * it, behind the town's buildings, or ahead of it, and drive back in when the enemy comes for it
 * (`../frontline/roles.ts`). The artillery stays at the start (and drives in once it has nothing left to fire).
 */
export const encounter: ModeAi = {
	brief: (team) => {
		const tactic = pickTactic(TACTICS)
		return {
			tactic: tactic.id,
			lanes: { groups: 1, lanes: 'centre' },
			stance: { ...PLAIN_STANCE, lateTime: MATCH.roundTime - BOT_AI.front.finalPush },
			plan: new PointPlan(team, tactic),
		}
	},
	role: (tank) => (tank.def.role === 'spg' ? null : new FrontAi(tank.def.role === 'td', tank.def.role === 'light')),
}
