import { BREAKTHROUGH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { ATTACK, DEFENCE } from './tactics'

/**
 * Breakthrough: the sectors are taken one after another, tanks come back. Both sides have one objective, the circle
 * of the sector fought over (`../point.ts`): every class but the artillery goes for it the way a frontline's tanks go
 * for their points, and moves on with the front. The attack gathers out of the fight and drives in by groups
 * (`../pushes.ts`); the tactic of the battle (`tactics.ts`) says how often a group comes round a flank, and whether
 * the defence stands on the circle or holds it from cover around it.
 */
export const breakthrough: ModeAi = {
	brief: (team, w) => {
		const tactic = pickTactic(team === w.terrain.defender ? DEFENCE : ATTACK)
		return {
			tactic: tactic.id,
			lanes: { groups: 1, lanes: 'any' },
			stance: { ...PLAIN_STANCE, lateTime: BREAKTHROUGH.roundTime - BREAKTHROUGH.finalPush },
			plan: new PointPlan(team, tactic),
		}
	},
	role: (tank) => (tank.def.role === 'spg' ? null : new FrontAi(tank.def.role === 'td', tank.def.role === 'light')),
}
