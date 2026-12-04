import type { CaptureZone } from '../../match/capture'
import type { Tank, WorldRefs } from '../../tank/tank'
import type { RoleAi } from '../roles/types'
import type { Member } from '../team'

/**
 * How a battle mode is played by the bots. The rules of each vehicle class are shared (`../roles`); a mode adds its
 * own on top: the tactics a team may pick for a battle, how the team stands in it, a plan that hands out objectives,
 * and its own behaviour for some classes. One folder per mode in this directory, listed in `index.ts`.
 */
export interface ModeAi {
	/** One team's brief for a battle: a tactic picked from the mode's list (`tactics.ts`), and what follows from it. */
	brief(team: 0 | 1, w: WorldRefs): Brief
	/** The mode's own behaviour for `tank`'s class; null (or no hook) for the class's shared one. */
	role?(tank: Tank): RoleAi | null
}

export interface Brief {
	/** The tactic's id (shown in the debug log). */
	tactic: string
	lanes: LanePlan
	stance: Stance
	/** The team's plan for the mode's objectives, if the mode has one. */
	plan: TeamPlan | null
}

/** A tactic of any mode: its id and how often it comes up against the others of its list. */
export interface Tactic {
	id: string
	weight: number
}

/**
 * Where the strike groups (mediums and heavies) go: one group or two, and on which lanes. `flank`: either outer
 * lane; `centre`: the middle one; `flanks`: both outer lanes; `fork`: a flank and the middle; `any`: at random.
 */
export interface LanePlan {
	groups: 1 | 2
	lanes: 'any' | 'flank' | 'centre' | 'flanks' | 'fork'
}

/** A tactic of the lane-based modes (standard, encounter, assault). */
export interface LaneTactic extends Tactic, LanePlan {}

/** How a side stands in the battle: what it waits for and what it goes for. */
export interface Stance {
	/** Holds its ground: no push past the middle, no going for a base; only losses send it forward. */
	defence: boolean
	/** Pushes past the middle as one wave, once the battle turns late, not tank by tank. */
	wave: boolean
	/** Past the middle, a base to take beats driving on up the lane. */
	captureFirst: boolean
	/** Can only win by a capture: near the end everyone not fighting makes for the circle. */
	rush: boolean
	/** s into the battle after which everyone closes in anyway. */
	lateTime: number
}

/** A bot's job in a mode with a plan: the circle to take, or the circle of ours to stand on. */
export interface Objective {
	zone: CaptureZone
	kind: 'take' | 'hold'
}

/**
 * A team's plan for a mode with objectives of its own (a frontline's points): it deals the bots out every frame, and
 * answers what the shared roles ask about the objectives.
 */
export interface TeamPlan {
	update(w: WorldRefs, members: readonly Member[], time: number, dt: number): void
	/** Enemies the team sees at the circle `z`. */
	enemiesAt(w: WorldRefs, z: CaptureZone, time: number): number
	/** A circle a scout may take on its own, or null. */
	freePoint(w: WorldRefs, me: Tank, time: number): CaptureZone | null
	/** The job of `t`, in a plan that gives every bot one (`FrontAi` follows it). */
	objectiveOf?(w: WorldRefs, t: Tank, time: number): Objective
}

/** A tactic from `list`, at random by the weights. */
export function pickTactic<T extends Tactic>(list: readonly T[]): T {
	let roll = Math.random() * list.reduce((s, t) => s + t.weight, 0)
	for (const t of list) {
		roll -= t.weight
		if (roll <= 0) return t
	}
	return list[list.length - 1]
}
