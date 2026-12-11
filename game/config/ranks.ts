/**
 * The player's rank («Звание»): one ladder for both sides, climbed with experience. Experience is the battle score
 * («Очки») of every battle fought, on any vehicle; a rank has several levels, and the whole ladder is `levels` long.
 * A rank gives nothing in battle: it only shows how far the player has come.
 */
export const RANK_IDS = [
	'private',
	'corporal',
	'sergeant',
	'sergeantMajor',
	'lieutenant',
	'captain',
	'major',
	'colonel',
] as const
export type RankId = (typeof RANK_IDS)[number]

export const RANKS = {
	/** Experience from level 1 to level 2 (a battle or two: a battle brings 3000 to 12 000, about 6000 on average). */
	first: 10000,
	/** Each next level takes this much more than the one before it. */
	grow: 10000,
	/** Levels in each rank, in the ladder's order (30 in all: 4 350 000 to the top, about 700 battles). */
	steps: {
		private: 3,
		corporal: 3,
		sergeant: 4,
		sergeantMajor: 4,
		lieutenant: 4,
		captain: 4,
		major: 4,
		colonel: 4,
	} satisfies Record<RankId, number>,
}
