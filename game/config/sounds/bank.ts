import { ARMOR_HITS } from './armorHits'
import { BUILDING_HITS } from './buildingHits'
import { CANNONS } from './cannons'
import { HARD_HITS } from './hardHits'
import { INCOMING } from './incoming'
import { LAUNCHES } from './launches'
import { MOVE_SETS } from './move/sets'
import { RADIO } from './radio'
import { RELOADED } from './reloaded'
import { RICOCHETS } from './ricochets'
import { SHOTS } from './shots'
import { SOFT_HITS } from './softHits'
import { TREE_FALLS } from './treeFalls'
import { WATER_HITS } from './waterHits'

// The measured sounds of a battle (its one-shots and the movement of its vehicles) in one chunk of their own (`loadSoundBank`), fetched once the sound starts, not
// with the page: half a megabyte of numbers the garage never needs. The configs name a set by its key here
// (`BankSet`); the guns take theirs from `guns` (`gunTake`).
export const BANK = {
	/** The sets the guns take their recordings from (`GUN_SOUNDS`, `scripts/shot-recipe.mjs`). */
	guns: [CANNONS, LAUNCHES, SHOTS],
	/** The loops of the vehicles' movement (`moveSoundOf`). */
	moves: MOVE_SETS,
	ricochets: RICOCHETS,
	incoming: INCOMING,
	hardHits: HARD_HITS,
	softHits: SOFT_HITS,
	armourHits: ARMOR_HITS,
	buildingHits: BUILDING_HITS,
	treeFalls: TREE_FALLS,
	waterHits: WATER_HITS,
	radio: RADIO,
	reloaded: RELOADED,
}
