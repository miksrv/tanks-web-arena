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

/**
 * A tactic of the lane-based modes (skirmish, «Рубеж»): where the strike groups go and, if it says so, how the side
 * stands (`Stance`; the mode's own otherwise).
 */
export interface LaneTactic extends Tactic, LanePlan, Partial<Stance> {}

/**
 * A tactic of the modes with one circle fought over (`point.ts`).
 *
 * `approach`, for the side taking the circle, the way its bots come at it: `front`: all the straight way; `flank`: all
 * round one flank of it (either, at random); `pincer`: half round each flank; `fork`: half the straight way, half
 * round a flank.
 *
 * `hold`, for the side holding it: `in`: everyone stands in the circle; `ring`: from spots around it
 * (`BOT_AI.front.guardRing`), and into it once the enemy is in it or its capture has begun; `forward`: the same from
 * well ahead of it (`forwardRing`), meeting the enemy on its way; `core`: the heavies in the circle, the rest around.
 *
 * `rush`, for the side taking it: who goes for the circle at once and does not stop to fight on the way (shooting
 * from short halts and from the circle). `fast`: the light and medium tanks, the heavies and tank destroyers fight
 * behind them as ever; `all`: everyone but the artillery, the tank destroyers into the circle too, the scouts with no
 * watch from the flank.
 *
 * `together`, for the side taking it: it goes in as one. Whoever comes near the circle first waits short of it for
 * the rest (`BOT_AI.front.gather`), then everyone drives in at once; a push that fails gathers again.
 */
export interface PointTactic extends Tactic {
	approach: 'front' | 'flank' | 'pincer' | 'fork'
	hold: 'in' | 'ring' | 'forward' | 'core'
	rush?: 'fast' | 'all'
	together?: boolean
}

/** How a side stands in the battle: what it waits for and what it goes for. */
export interface Stance {
	/** s into the battle after which everyone closes in anyway. */
	lateTime: number
	/** × the time a strike group holds a quiet centre before it pushes on (1: `BOT_AI.roles.strike.centreIdle`). */
	patience: number
}

/** A bot's job in a mode with a plan: the circle to take, or the circle of ours to stand on. */
export interface Objective {
	zone: CaptureZone
	kind: 'take' | 'hold'
}

/**
 * A team's plan for a mode with objectives of its own (a frontline's points, the one circle of an encounter, an assault or a breakthrough's sector): it deals the bots out every frame, and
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
	/** The way `t` comes at a circle to take: 0 the straight one, ±1 round that flank of it (no hook: straight). */
	approachOf?(t: Tank): number
	/** m around a circle of ours within which `t` holds it from a spot of its own; 0 (or no hook): it stands in it. */
	ringOf?(t: Tank): number
	/** `t` goes for a circle to take without stopping to fight on the way (no hook: it fights whoever comes close). */
	rushOf?(t: Tank): boolean
	/**
	 * m from the circle to take within which the side's bots wait for one another now (`PointTactic.together`); 0 (or
	 * no hook): nobody waits, they drive in.
	 */
	gatherRange?(): number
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
