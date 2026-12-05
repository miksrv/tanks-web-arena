import { PLAIN_STANCE, laneBrief } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/** Skirmish: no bases, no returns. The classes play by their shared rules up the lanes; the last side standing wins. */
export const skirmish: ModeAi = {
	brief: () => laneBrief(pickTactic(TACTICS), PLAIN_STANCE),
}
