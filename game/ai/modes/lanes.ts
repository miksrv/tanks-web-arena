import { BOT_AI } from '../../config'
import type { Brief, LaneTactic, Stance } from './types'

/**
 * The tactics the lane-based modes share: one column or two groups, in a hurry or in no hurry at all. A mode lists
 * its own in its `tactics.ts` (these, re-weighted, or others).
 */
export const LANE_TACTICS = {
	/** Everyone up one lane. */
	column: { id: 'column', groups: 1, lanes: 'any' },
	/** Both flanks, the middle left open. */
	pincer: { id: 'pincer', groups: 2, lanes: 'flanks' },
	/** A flank and the middle. */
	fork: { id: 'fork', groups: 2, lanes: 'fork' },
	/** One flank in force and straight on: no waiting at the centre, and everyone closes in early. */
	rush: { id: 'rush', groups: 1, lanes: 'flank', patience: 0.25, lateTime: BOT_AI.team.lateTime * 0.6 },
	/** Two groups that hold the ground short of the centre and let the enemy come to them, then counter-attack. */
	ambush: { id: 'ambush', groups: 2, lanes: 'fork', patience: 2.5, lateTime: BOT_AI.team.lateTime * 1.5 },
} satisfies Record<string, Omit<LaneTactic, 'weight'>>

/** A side with nothing special about it: it pushes when the middle is quiet, and closes in after `lateTime`. */
export const PLAIN_STANCE: Stance = { lateTime: BOT_AI.team.lateTime, patience: 1 }

/** The brief of a lane-based mode: the tactic's lanes, the side's stance (the tactic's own where it has one), no plan. */
export const laneBrief = (t: LaneTactic, stance: Stance): Brief => ({
	tactic: t.id,
	lanes: { groups: t.groups, lanes: t.lanes },
	stance: { lateTime: t.lateTime ?? stance.lateTime, patience: t.patience ?? stance.patience },
	plan: null,
})
