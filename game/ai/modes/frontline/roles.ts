import { BOT_AI, POINTS } from '../../../config'
import type { WorldRefs } from '../../../tank/tank'
import { inZone, type CaptureZone } from '../../../match/capture'
import { holdSpot, shelter, vantage } from '../../positions'
import { IdleClock } from '../../roles/common'
import type { Bot, Frame, RoleAi, RoundPlan } from '../../roles/types'
import { flankVia, watchPoint } from '../../routes'
import { friendSpots } from '../../steering'
import type { Pt } from '../../types'
import { underFire } from '../../weight'
import type { Objective } from '../types'

const cfg = BOT_AI.front

/**
 * A frontline's mediums, heavies and tank destroyers (a breakthrough's scouts too): each has a point from the team's
 * plan (`objectiveOf`) and goes
 * there again after every return to the base. Mediums and heavies drive into the circle and fight from it; an enemy
 * that gets within `contactRange` on the way is fought first. A tank destroyer covers its point from a firing spot
 * `coverBack` short of it, and drives in itself only when nobody else does. Nobody falls back hurt: a lost tank is
 * back in a moment, a point given up is not.
 *
 * In a mode with one circle the side's tactic adds two things (`../point.ts`). A bot may be told to hold a circle of
 * ours from around it (`ringOf`) rather than sit on it: from a spot ahead of it or off its flanks, behind a building
 * where there is one (`holdSpot`); once the enemy is in the circle or its capture has begun, everyone drives back in.
 * And it may be told to come at a circle to take round its flank (`approachOf`, `flankVia`) rather than straight, or
 * to go for it at once without stopping to fight on the way (`rushOf`), as everyone does in the final push; a tank
 * destroyer told so drives into the circle rather than cover it, a scout with no watch from the flank. A side that goes in
 * by groups (`rallyOf`) has its bots gather at a rally point out of the circle's sight until the plan says go; then the
 * group drives in at one pace. On the way nobody halts for a shot or backs away from a hit (`charging`); in the circle
 * they spread over spots of their own, behind cover where there is some, and change the spot when hit.
 *
 * `scout` (a light tank of a mode with one circle): it drives into a circle to take only while nobody of the enemy
 * is in it or seen within shot of it (`underFire`); otherwise it watches the point from off its flank, past it toward
 * the enemy (`scoutAhead`, `scoutFlank`), lighting up its defenders, and drives in once the point is clear. In the
 * final push it drives in like everyone else.
 */
export class FrontAi implements RoleAi {
	private job: Objective | null = null
	/** A tank destroyer on its firing spot (or on the way to it) rather than in the circle. */
	private covering = false
	private relocateTimer = 0
	private readonly idle = new IdleClock()
	/** A scout kept off its point, watching it from the flank; the spot, and s until it looks at the point again. */
	private flank: Pt | null = null
	private scoutTimer = 0
	/** The side of the point it watches from (+1 / −1 across the way to it). */
	private readonly flankSide = Math.random() < 0.5 ? 1 : -1
	/** The rally point it gathers at for a push into the circle (`rallyOf`); null while it does not. */
	private rally: Pt | null = null
	/** s until it may change its spot in a circle it is taking. */
	private shiftTimer = 0

	/** `cover`: a tank destroyer's way, from a firing spot short of the point; `scout`: see above. */
	constructor(
		private readonly cover: boolean,
		private readonly scout = false,
	) {}

	plan(_w: WorldRefs, bot: Bot): RoundPlan {
		this.job = null
		this.covering = false
		this.relocateTimer = 0
		this.flank = null
		this.scoutTimer = 0
		this.rally = null
		this.shiftTimer = 0
		this.idle.reset()
		// The first `think` sends it to its point
		const me = bot.tank
		return { mode: 'hold', path: [], holdSpot: { x: me.pos.x, z: me.pos.z } }
	}

	think(bot: Bot, f: Frame) {
		this.decide(bot, f)
		this.charge(bot)
	}

	private decide(bot: Bot, f: Frame) {
		const front = bot.tactics.plan
		// The player's order comes first, for as long as it holds
		if (!front?.objectiveOf || bot.onOrder || bot.defending) {
			this.job = this.rally = null
			return
		}
		this.relocateTimer -= f.dt
		const idle = this.idle.tick(bot, f.dt)
		const job = front.objectiveOf(f.w, bot.tank, f.time)
		const changed = this.job?.zone !== job.zone || this.job.kind !== job.kind
		this.job = job
		// The final push: nobody stops to fight on the way or sits back, everyone drives into the circles
		const late = bot.tactics.late
		if (late && job.kind === 'take') this.covering = false
		// A side that rushes its circle does the same from the start
		const rush = this.rushing(bot, job)
		if (changed) this.rally = null
		// A guard must break off a duel outside the circle before the enemy completes the capture.
		const urgent = job.kind === 'hold' && job.zone.capturing === 1 - bot.tank.team
		if (this.guardTurn(bot, f.w, job) || this.fighting(bot, changed || late || rush || urgent)) return
		if (this.gatherTurn(bot, f.w, job) || this.shiftTurn(bot, f, job)) return
		if (this.scout && !rush && this.scoutTurn(bot, f, job, changed)) return
		// The fight (or a blocked spot) took it off its point: back to it
		if (changed || (!this.covering && !bot.capturing)) this.go(bot, f.w, job)
		else if (this.covering) this.holdCover(bot, f, job, idle)
	}

	/**
	 * An enemy within `contactRange` on the way is fought (not with a new point to go to, nor in the final push:
	 * `pressing`). A fight is left once the target is far off; otherwise it is fought out. True while it fights.
	 */
	private fighting(bot: Bot, pressing: boolean): boolean {
		const moving = !bot.holdingCircle && (bot.mode === 'advance' || bot.mode === 'hold')
		const foe = moving && !pressing ? bot.target : null
		if (foe && bot.dist(foe) < cfg.contactRange) bot.mode = 'engage'
		const far = !bot.target || bot.dist(bot.target) > cfg.contactRange * cfg.leaveFight
		return bot.mode === 'engage' && !pressing && !far
	}

	/** Told to go for the circle to take without stopping to fight on the way (`rushOf`). */
	private rushing(bot: Bot, job: Objective): boolean {
		return job.kind === 'take' && !!bot.tactics.plan?.rushOf?.(bot.tank)
	}

	/**
	 * A side that goes in by groups: until its group is ready the bot waits at the rally point, on a spot out of the
	 * circle's sight, and fires only at who comes near; when the plan says go (or in the final push), it drives in. True
	 * while it waits.
	 */
	private gatherTurn(bot: Bot, w: WorldRefs, job: Objective): boolean {
		const me = bot.tank
		const z = job.zone
		const off = bot.tactics.late || job.kind !== 'take' || inZone(z, me.pos.x, me.pos.z)
		const rally = off ? null : (bot.tactics.plan?.rallyOf?.(me) ?? null)
		if (rally === this.rally) return rally !== null
		this.rally = rally
		if (!rally) this.go(bot, w, job)
		else bot.goTo(w, shelter(w, me, rally, cfg.gather.shelter, z, friendSpots(w, me)))
		return true
	}

	/** Hit in the circle it is taking: to another spot in it, not to be a standing target. */
	private shiftTurn(bot: Bot, f: Frame, job: Objective): boolean {
		this.shiftTimer -= f.dt
		if (!f.hurt || this.shiftTimer > 0 || !bot.holdingCircle || bot.mode !== 'hold' || !this.rushing(bot, job))
			return false
		const [least, most] = cfg.shiftSpot
		this.shiftTimer = least + Math.random() * (most - least)
		bot.shiftIn(f.w, job.zone)
		return true
	}

	/** On the way to the circle or the rally point of a side that rushes: no stopping for a shot, at its group's pace. */
	private charge(bot: Bot) {
		const { job } = this
		const rush = job !== null && this.rushing(bot, job)
		bot.waiting = rush && this.rally !== null
		bot.charging = rush && bot.mode === 'advance'
		bot.pace = bot.charging ? (bot.tactics.plan?.paceOf?.(bot.tank) ?? 1) : 1
		bot.gunner.snapShots = bot.charging
		bot.gunner.snapReach = cfg.chargeFire
	}

	/**
	 * A held circle under attack: everyone guarding it drives back in; once it is clear, out to the spots again.
	 * True when that decided the frame.
	 */
	private guardTurn(bot: Bot, w: WorldRefs, job: Objective): boolean {
		if (!this.guarding(bot, job)) return false
		const pressed = this.pressed(w, bot, job)
		if (this.covering && pressed) {
			this.covering = false
			this.idle.reset()
			bot.occupy(w, job.zone)
			return true
		}
		if (this.covering || pressed) return false
		this.go(bot, w, job)
		return true
	}

	/**
	 * A scout's look at the point it is to take, every `pointCheck` s: under fire, it keeps off it and watches it from
	 * the flank; clear, it drives in. True while it keeps off.
	 */
	private scoutTurn(bot: Bot, f: Frame, job: Objective, changed: boolean): boolean {
		const off = job.kind === 'take' && !bot.tactics.late
		if (!off) {
			if (!this.flank) return false
			this.flank = null
			this.go(bot, f.w, job)
			return true
		}
		this.scoutTimer -= f.dt
		if (this.scoutTimer > 0 && !changed) return this.flank !== null
		this.scoutTimer = BOT_AI.roles.light.pointCheck
		if (!underFire(f.w, bot.tank.team, job.zone, f.time)) {
			if (!this.flank) return false
			this.flank = null
			this.go(bot, f.w, job)
			return true
		}
		const me = bot.tank
		// Pushed off its spot (a fight, a slip away): back to it, or to a new one if the point has moved on
		const far = !this.flank || Math.hypot(me.pos.x - this.flank.x, me.pos.z - this.flank.z) > 30
		// Not kept off yet (on its way into the circle): it turns away now, not once it has driven in
		if (changed || !this.flank || (far && (bot.pathDone || bot.mode === 'hold'))) {
			bot.dropCapture()
			this.flank = this.flankSpot(bot, f.w, job)
			bot.goTo(f.w, this.flank)
		}
		return true
	}

	/** Off the point's flank, a little past it toward the enemy, with the circle in view. */
	private flankSpot(bot: Bot, w: WorldRefs, job: Objective): Pt {
		const me = bot.tank
		const z = job.zone
		const own = w.terrain.bases[me.team]
		const l = Math.hypot(z.x - own.x, z.z - own.z) || 1
		const fx = (z.x - own.x) / l
		const fz = (z.z - own.z) / l
		const p = {
			x: z.x + fx * cfg.scoutAhead - fz * cfg.scoutFlank * this.flankSide,
			z: z.z + fz * cfg.scoutAhead + fx * cfg.scoutFlank * this.flankSide,
		}
		return vantage(w, p, 45, { bushes: true, watch: watchPoint(w.terrain, z), avoid: friendSpots(w, me) })
	}

	/** Holding a circle from around it rather than sitting on it. */
	private guarding(bot: Bot, job: Objective): boolean {
		return job.kind === 'hold' && this.ring(bot, job.zone) > 0
	}

	/** m around a circle of ours this bot holds it from, by the side's tactic (0: it stands in it). */
	private ring(bot: Bot, z: CaptureZone): number {
		const ring = bot.tactics.plan?.ringOf?.(bot.tank) ?? 0
		// The rings are measured for a point of the usual size
		return ring && ring + Math.max(0, z.radius - POINTS.radius)
	}

	/** The way into a circle to take: round its flank when the side's tactic says so and it is still far off. */
	private via(bot: Bot, w: WorldRefs, job: Objective): Pt | null {
		const me = bot.tank
		const side = bot.tactics.plan?.approachOf?.(me) ?? 0
		// A circle the enemy holds is come at round its flank; one nobody holds yet is a race, the straight way
		if (job.kind !== 'take' || job.zone.owner !== 1 - me.team || bot.tactics.late || !side) return null
		return flankVia(w.terrain, { x: me.pos.x, z: me.pos.z }, w.terrain.bases[me.team], job.zone, side)
	}

	/** The enemy is in the circle, or its capture has begun. */
	private pressed(w: WorldRefs, bot: Bot, job: Objective): boolean {
		const z = job.zone
		const foe = 1 - bot.tank.team
		if (z.capturing === foe && z.points > 0) return true
		return w.tanks.some((o) => o.alive && o.team === foe && inZone(z, o.pos.x, o.pos.z))
	}

	private go(bot: Bot, w: WorldRefs, job: Objective) {
		this.idle.reset()
		// A spot around the circle or short of it is its business only while it is sent to one below
		this.covering = false
		if (this.guarding(bot, job) && !this.pressed(w, bot, job)) this.guardSpot(bot, w, job)
		else if (this.cover && job.kind === 'take' && !bot.tactics.late && !this.rushing(bot, job))
			this.takeCover(bot, w, job)
		else bot.occupy(w, job.zone, this.via(bot, w, job))
	}

	/** A spot around the circle we hold, facing the enemy's side of the map (`holdSpot`). */
	private guardSpot(bot: Bot, w: WorldRefs, job: Objective) {
		const me = bot.tank
		const from = w.terrain.bases[1 - me.team]
		const avoid = [...friendSpots(w, me), { x: me.pos.x, z: me.pos.z }]
		bot.goTo(w, holdSpot(w, me, job.zone, from, this.ring(bot, job.zone), avoid))
		this.covering = true
	}

	/** A firing spot short of the point, on our side of it: high ground or a bush with the circle in view. */
	private takeCover(bot: Bot, w: WorldRefs, job: Objective) {
		const me = bot.tank
		const z = job.zone
		const own = w.terrain.bases[me.team]
		const dx = own.x - z.x
		const dz = own.z - z.z
		const l = Math.hypot(dx, dz)
		// Our own base is covered from the far side of it, away from the enemy
		const k = l > cfg.coverBack ? cfg.coverBack / l : 0
		const around = l > cfg.coverBack ? { x: z.x + dx * k, z: z.z + dz * k } : { x: z.x - dx, z: z.z - dz }
		bot.goTo(
			w,
			vantage(w, around, 45, {
				bushes: true,
				height: BOT_AI.positions.tdHeight,
				watch: watchPoint(w.terrain, z),
				avoid: [...friendSpots(w, me), { x: me.pos.x, z: me.pos.z }],
			}),
		)
		this.covering = true
	}

	/**
	 * On the firing spot: move when found out. It shoots from there and leaves the circle to the tanks; with nobody
	 * about for a while it takes the point itself: soon when no tank of ours is left to, late and only into a quiet
	 * circle otherwise.
	 */
	private holdCover(bot: Bot, f: Frame, job: Objective, idle: number) {
		if (bot.mode !== 'hold') return
		if (f.hurt && this.relocateTimer <= 0) {
			this.relocateTimer = cfg.relocateCooldown
			if (this.guarding(bot, job)) this.guardSpot(bot, f.w, job)
			else this.takeCover(bot, f.w, job)
		} else if (job.kind === 'take' && idle > cfg.coverIdle) {
			const me = bot.tank
			const backed = f.w.tanks.some(
				(o) => o.alive && o.team === me.team && o !== me && o.def.role !== 'td' && o.def.role !== 'spg',
			)
			if (backed && (idle < cfg.coverIdleBacked || underFire(f.w, me.team, job.zone, f.time))) return
			this.covering = false
			bot.occupy(f.w, job.zone)
		}
	}
}
