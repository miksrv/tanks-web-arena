import { BOT_AI } from '../../../config'
import { PLAIN_STANCE, laneBrief } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { ATTACK, DEFENCE } from './tactics'

const lateTime = BOT_AI.team.assaultLateTime

/**
 * Assault: one side holds its base, the other has nothing to lose. The defence keeps the middle until it has taken
 * losses; the attack goes in as one wave once the battle turns late, takes the base rather than driving past it, and
 * rushes it near the end.
 */
export const assault: ModeAi = {
	brief: (team, w) =>
		w.terrain.defender === team
			? laneBrief(pickTactic(DEFENCE), { ...PLAIN_STANCE, defence: true, lateTime })
			: laneBrief(pickTactic(ATTACK), { ...PLAIN_STANCE, wave: true, captureFirst: true, rush: true, lateTime }),
}
