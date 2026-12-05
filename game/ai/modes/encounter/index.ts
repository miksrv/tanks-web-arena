import { BOT_AI, MATCH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/**
 * Encounter: no bases, one point in the middle (a town or a factory district stands on it), tanks that come back at
 * their start. The fight is in the middle, not spread over the map. While the point is not ours, every class but the
 * artillery drives into the circle, all of them, and takes it. Once it is ours they spread out and hold it from cover
 * around it, behind the town's buildings, and drive back in when the enemy comes for it (`guard` in
 * `../frontline/roles.ts`). The artillery stays at the start (and drives in once it has nothing left to fire).
 */
export const encounter: ModeAi = {
	brief: (team) => ({
		tactic: pickTactic(TACTICS).id,
		lanes: { groups: 1, lanes: 'centre' },
		stance: { ...PLAIN_STANCE, lateTime: MATCH.roundTime - BOT_AI.front.finalPush },
		plan: new PointPlan(team),
	}),
	role: (tank) => (tank.def.role === 'spg' ? null : new FrontAi(false, true, tank.def.role === 'light')),
}
