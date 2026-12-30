import type { CaptureZone } from '../../match/capture'
import type { Tank, WorldRefs } from '../../tank/tank'
import type { Fighter } from '../fight'
import type { BotGunner } from '../gunner'
import type { TeamTactics } from '../team'
import type { BotMode, DriveCommand, Pt } from '../types'

/** What a role sees of its bot, and may steer: the shared state and the moves every role can make. */
export interface Bot {
	readonly tank: Tank
	readonly tactics: TeamTactics
	readonly gunner: BotGunner
	readonly fighter: Fighter
	/** Its temperament: −1 cautious, 0 steady, +1 aggressive (`BOTS.temper`). */
	readonly bold: number
	mode: BotMode
	target: Tank | null
	/** Where to stop at the end of the current path (null = drive through). */
	holdSpot: Pt | null
	/** Badly hurt and already fallen back to cover this round: it holds there until it is hit again. */
	fellBack: boolean
	readonly pathDone: boolean
	/**
	 * On its way to a circle with orders not to fight on the way (the role sets it every frame): no halts for a shot, no
	 * backing away from a hit. `pace`: × its throttle meanwhile.
	 */
	charging: boolean
	pace: number
	/** Waiting for its group out of the fight: a target it cannot see from there does not draw it out. */
	waiting: boolean
	/** The last enemy is out there: everyone hunts it, nobody waits or falls back. */
	readonly hunting: boolean
	/** Sent back to break up a capture of our base: stay put there. */
	readonly defending: boolean
	/** On the way to (or in) a base circle to take it. */
	readonly capturing: boolean
	/** Taking a base or sent to defend one: no joining fights on the way, no moving off. */
	readonly onObjective: boolean
	/** Following the player's order, until it runs out. */
	readonly onOrder: boolean
	/** On an objective and inside its circle: it must not leave it. */
	readonly holdingCircle: boolean
	setPath(path: Pt[], holdSpot: Pt | null): void
	/** Drive to `spot` (over a crossing if one is in the way) and stop there. */
	goTo(w: WorldRefs, spot: Pt): void
	/** Go and look for the enemy (mode 'hunt'): around the last sighting, or across its half of the map. */
	seek(w: WorldRefs, time: number): void
	/** Drive into the circle `z` and stay in it (to take it, or to keep it); by way of `via` when given. */
	occupy(w: WorldRefs, z: CaptureZone, via?: Pt | null): void
	/** To another spot in the circle `z` it stands in. */
	shiftIn(w: WorldRefs, z: CaptureZone): void
	/** Give up the circle it was taking (the next move is the role's). */
	dropCapture(): void
	dist(p: Pt | Tank): number
}

/** One frame's inputs for a role. */
export interface Frame {
	w: WorldRefs
	dt: number
	time: number
	/** Distance to the nearest enemy the team sees (∞ when none). */
	enemyNear: number
	/** Took damage since the last frame. */
	hurt: boolean
}

/** Round-start plan: where to go and where to stop. */
export interface RoundPlan {
	mode: BotMode
	path: Pt[]
	holdSpot: Pt | null
}

/**
 * The behaviour of one vehicle class. One instance per bot, so a role may keep its own state; the bot core
 * (`bot.ts`) does the targeting, gunnery, driving and the hunt for the last enemy, and asks the role for the rest.
 */
export interface RoleAi {
	plan(w: WorldRefs, bot: Bot): RoundPlan
	/** The role's decisions each frame, after targeting and before driving: survival, joining a fight, moving on. */
	think(bot: Bot, f: Frame): void
	/** A target the role insists on (e.g. a raiding scout's enemy artillery), else null for the usual choice. */
	preferTarget?(bot: Bot, w: WorldRefs, time: number): Tank | null
	/** In a fight: metres past where the team wants us (> 0 = come no further forward). */
	aheadBy?(bot: Bot, w: WorldRefs, engaged: boolean): number
	/** Driving in a role's own mode (e.g. 'regroup'); true when it drove this frame. */
	drive?(bot: Bot, w: WorldRefs, cmd: DriveCommand): boolean
	/** A spot on the ground the gun shells instead of a target (the artillery's opening barrage), else null. */
	barrage?(bot: Bot, w: WorldRefs, time: number): Pt | null
}
