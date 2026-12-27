import { SMALL_TANKS } from '../smallTanks'
import type { SoundRecipe } from '../types'
import { BIG } from './big'
import { MEDIUM } from './medium'
import { SAU } from './sau'
import { TANK10 } from './tank10'
import { TANK12 } from './tank12'
import { TANK13 } from './tank13'
import { TANK14 } from './tank14'
import { TANK2 } from './tank2'
import { TANK3 } from './tank3'
import { TANK6 } from './tank6'
import { TANK7 } from './tank7'
import { TANK8 } from './tank8'
import { TANK9 } from './tank9'

// Every measured set of a vehicle's movement (`scripts/sound-recipe.mjs`), by a name of its own. Part of the sound bank
// (`BANK.moves`): only a type of it is imported elsewhere in the game, or the numbers would come with the page.

/**
 * The light tanks' squeaks without the two the user picked out on the sound board as grating (2026-12-10, «Скрип
 * №9» and «№10»: the loudest, pure tones at about 955 Hz in `cycle3.wav`). All the rest stay.
 */
const DROPPED = [
	['cycle3.wav', 1.776],
	['cycle3.wav', 2.023],
] as const
const LIGHT_SQUEAKS = SMALL_TANKS.squeaks && {
	...SMALL_TANKS.squeaks,
	squeaks: SMALL_TANKS.squeaks.squeaks.filter(
		(sq) => !DROPPED.some(([file, at]) => sq.file === file && sq.at === at),
	),
}

/**
 * The heavy and medium tanks squeak as the light ones do (the user, 2026-12-10: their own measured squeaks were too
 * high), `often` × as often. Their own measured squeaks were removed.
 */
const lightSqueaks = (often: number) => LIGHT_SQUEAKS && { ...LIGHT_SQUEAKS, rate: LIGHT_SQUEAKS.rate * often }

export const MOVE_SETS = {
	small: { ...SMALL_TANKS, squeaks: LIGHT_SQUEAKS },
	big: { ...BIG, squeaks: lightSqueaks(1.3) },
	medium: { ...MEDIUM, squeaks: lightSqueaks(1.3) },
	sau: SAU,
	tank2: TANK2,
	tank3: TANK3,
	tank6: TANK6,
	tank7: TANK7,
	tank8: TANK8,
	tank9: TANK9,
	tank10: TANK10,
	tank12: TANK12,
	tank13: TANK13,
	tank14: TANK14,
} satisfies Record<string, SoundRecipe>

export type MoveSets = typeof MOVE_SETS
export type MoveSetId = keyof MoveSets
