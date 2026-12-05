import { PLAIN_STANCE, laneBrief } from '../lanes'
import { pickTactic, type ModeAi } from '../types'
import { TACTICS } from './tactics'

/**
 * «Рубеж» (Line): a base each that nobody can take, tanks that come back. The classes play by their shared rules up
 * the lanes, over the whole map; an enemy in our base (it closes the base to our returns) is driven out.
 */
export const standard: ModeAi = {
	brief: () => laneBrief(pickTactic(TACTICS), PLAIN_STANCE),
}
