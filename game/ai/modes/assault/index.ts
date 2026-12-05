import { BOT_AI, MATCH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { ATTACK, DEFENCE } from './tactics'

/**
 * Assault: one side holds its base, the other comes back at its start until its reserves run out. Both have one
 * objective, the base's circle (`../point.ts`). The attack goes for it the way a frontline's tanks go for a point;
 * the defence never goes far from it: it holds it from cover around it, a little ahead and off to the flanks, and
 * drives back in once the enemy is in the circle or its capture has begun (`guard` in `../frontline/roles.ts`). The
 * attack's artillery opens with a couple of blind shots into the base (`../../roles/spg.ts`), then keeps its shared
 * rules, as the defence's does.
 */
export const assault: ModeAi = {
	brief: (team, w) => ({
		tactic: pickTactic(w.terrain.defender === team ? DEFENCE : ATTACK).id,
		lanes: { groups: 1, lanes: 'any' },
		stance: { ...PLAIN_STANCE, lateTime: MATCH.roundTime - BOT_AI.front.finalPush },
		plan: new PointPlan(team),
	}),
	role: (tank) => {
		const role = tank.def.role
		if (role === 'spg') return null
		// The attack's tank destroyers cover the push; the defence guards its base (it holds it from the start)
		return new FrontAi(role === 'td', true, role === 'light')
	},
}
