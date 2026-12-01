import { BOT_AI } from '../../config'
import type { Brief, LaneTactic, Stance } from './types'

/**
 * The tactics the lane-based modes share: one column, or two groups. A mode lists its own in its `tactics.ts`
 * (these, re-weighted, or others).
 */
export const LANE_TACTICS: readonly LaneTactic[] = [
	{ id: 'column', weight: 0.45, groups: 1, lanes: 'any' }, // everyone up one lane
	{ id: 'pincer', weight: 0.18, groups: 2, lanes: 'flanks' }, // both flanks, the middle left open
	{ id: 'fork', weight: 0.37, groups: 2, lanes: 'fork' }, // a flank and the middle
]

/** A side with nothing special about it: it pushes when the middle is quiet, and closes in after `lateTime`. */
export const PLAIN_STANCE: Stance = {
	defence: false,
	wave: false,
	captureFirst: false,
	rush: false,
	lateTime: BOT_AI.team.lateTime,
}

/** The brief of a lane-based mode: the tactic's lanes, the side's stance, no plan of its own. */
export const laneBrief = (t: LaneTactic, stance: Stance): Brief => ({
	tactic: t.id,
	lanes: { groups: t.groups, lanes: t.lanes },
	stance,
	plan: null,
})
