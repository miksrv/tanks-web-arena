import { PLAIN_STANCE, laneBrief } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/**
 * Encounter: one neutral base in the middle. Past the middle the strike groups drive into the circle rather than on
 * to the enemy base, and near the end everyone not fighting goes for it.
 */
export const encounter: ModeAi = {
	brief: () => laneBrief(pickTactic(TACTICS), { ...PLAIN_STANCE, captureFirst: true, rush: true }),
}
