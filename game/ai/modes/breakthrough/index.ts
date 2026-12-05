import { BREAKTHROUGH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { ATTACK, DEFENCE } from './tactics'

/**
 * Breakthrough: the sectors are taken one after another, tanks come back. Both sides have one objective, the circle
 * of the sector fought over (`../point.ts`): every class but the artillery goes for it the way a frontline's tanks go
 * for their points (tank destroyers cover it from a firing spot short of it), and moves on with the front.
 */
export const breakthrough: ModeAi = {
	brief: (team, w) => ({
		tactic: pickTactic(team === w.terrain.defender ? DEFENCE : ATTACK).id,
		lanes: { groups: 1, lanes: 'any' },
		stance: { ...PLAIN_STANCE, lateTime: BREAKTHROUGH.roundTime - BREAKTHROUGH.finalPush },
		plan: new PointPlan(team),
	}),
	role: (tank) =>
		tank.def.role === 'spg' ? null : new FrontAi(tank.def.role === 'td', false, tank.def.role === 'light'),
}
