import { RANK_IDS, RANKS, type RankId } from '../config/ranks'

/** Where a player stands on the ladder of ranks. */
export interface Standing {
	/** 1 … the ladder's length. */
	level: number
	rank: RankId
	/** The level within the rank, from 1, of `steps`. */
	step: number
	steps: number
	/** Experience earned within this level, and what the level takes (0: the top of the ladder). */
	into: number
	need: number
}

/** The ladder: the rank and the step of each level, the first level first. */
const LADDER = RANK_IDS.flatMap((rank) =>
	Array.from({ length: RANKS.steps[rank] }, (_, i) => ({ rank, step: i + 1, steps: RANKS.steps[rank] })),
)

/** Experience from `level` to the next one. */
const needAt = (level: number) => RANKS.first + RANKS.grow * (level - 1)

/** The experience of a career: the battle scores of every vehicle, summed. */
export const experienceOf = (records: readonly { score: number }[]) => records.reduce((s, r) => s + r.score, 0)

/** The standing at the very start of `level` (what a badge needs: the rank and the step), clamped to the ladder. */
export function standingOf(level: number): Standing {
	const at = Math.max(1, Math.min(LADDER.length, Math.floor(level)))
	return { level: at, ...LADDER[at - 1], into: 0, need: at === LADDER.length ? 0 : needAt(at) }
}

/** The standing `xp` of experience gives. */
export function standingAt(xp: number): Standing {
	let level = 1
	let into = Math.max(0, Math.floor(xp))
	while (level < LADDER.length && into >= needAt(level)) into -= needAt(level++)
	const top = level === LADDER.length
	return { level, ...LADDER[level - 1], into: top ? 0 : into, need: top ? 0 : needAt(level) }
}
