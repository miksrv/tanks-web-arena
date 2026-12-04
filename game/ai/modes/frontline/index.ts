import { BOT_AI, MATCH } from '../../../config'
import { PLAIN_STANCE } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { FrontPlan } from './plan'
import { FrontAi } from './roles'
import { TACTICS } from './tactics'

/**
 * Frontline: five points to hold, tanks that come back. The team deals its bots over the points by the tactic of the
 * battle (`plan.ts`); mediums, heavies and tank destroyers follow that plan (`roles.ts`) instead of their lanes. The
 * scout and the artillery keep their shared rules (the scout takes unguarded points on the way: it asks the plan).
 */
export const frontline: ModeAi = {
	brief: (team, w) => {
		const tactic = pickTactic(TACTICS)
		return {
			tactic: tactic.id,
			lanes: { groups: 1, lanes: 'any' },
			// Nobody is thinned out for good here: only the clock makes everyone close in
			stance: { ...PLAIN_STANCE, lateTime: MATCH.roundTime - BOT_AI.front.finalPush },
			plan: new FrontPlan(team, w, tactic),
		}
	},
	role: (tank) => {
		const role = tank.def.role
		return role === 'light' || role === 'spg' ? null : new FrontAi(role === 'td')
	},
}
