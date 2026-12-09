import { BOT_AI, MATCH } from '../../../config'
import { FrontAi } from '../frontline/roles'
import { PLAIN_STANCE } from '../lanes'
import { PointPlan } from '../point'
import { pickTactic, type ModeAi } from '../types'
import { ATTACK, DEFENCE } from './tactics'

/**
 * Assault: one side holds its base, the other comes back at its start until its reserves run out. Both have one
 * objective, the base's circle (`../point.ts`). The attack goes for it the way a frontline's tanks go for a point,
 * the straight way or round its flanks by the tactic of the battle (`tactics.ts`); the defence never goes far from
 * it: by its own tactic it holds it from cover around it, a little ahead and off to the flanks, or well ahead of it,
 * and drives back in once the enemy is in the circle or its capture has begun (`../frontline/roles.ts`). The
 * attack's artillery opens with a couple of blind shots into the base (`../../roles/spg.ts`), then keeps its shared
 * rules, as the defence's does.
 */
export const assault: ModeAi = {
	brief: (team, w) => {
		const tactic = pickTactic(w.terrain.defender === team ? DEFENCE : ATTACK)
		return {
			tactic: tactic.id,
			lanes: { groups: 1, lanes: 'any' },
			stance: { ...PLAIN_STANCE, lateTime: MATCH.roundTime - BOT_AI.front.finalPush },
			plan: new PointPlan(team, tactic),
		}
	},
	role: (tank) => {
		const role = tank.def.role
		if (role === 'spg') return null
		// The attack's tank destroyers cover the push; the defence guards its base (it holds it from the start)
		return new FrontAi(role === 'td', role === 'light')
	},
}
