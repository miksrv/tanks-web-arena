import { PLAIN_STANCE, laneBrief } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/** Standard battle: a base each. The classes play by their shared rules; a base is taken when the chance comes. */
export const standard: ModeAi = {
	brief: () => laneBrief(pickTactic(TACTICS), PLAIN_STANCE),
}
