import { BOT_AI } from '../../../config'
import type { WorldRefs } from '../../../tank/tank'
import { vantage } from '../../positions'
import { IdleClock } from '../../roles/common'
import type { Bot, Frame, RoleAi, RoundPlan } from '../../roles/types'
import { watchPoint } from '../../routes'
import { friendSpots } from '../../steering'
import type { Objective } from '../types'

const cfg = BOT_AI.front

/**
 * A frontline's mediums, heavies and tank destroyers (a breakthrough's scouts too): each has a point from the team's
 * plan (`objectiveOf`) and goes
 * there again after every return to the base. Mediums and heavies drive into the circle and fight from it; an enemy
 * that gets within `contactRange` on the way is fought first. A tank destroyer covers its point from a firing spot
 * `coverBack` short of it, and drives in itself only when nobody else does. Nobody falls back hurt: a lost tank is
 * back in a moment, a point given up is not.
 */
export class FrontAi implements RoleAi {
	private job: Objective | null = null
	/** A tank destroyer on its firing spot (or on the way to it) rather than in the circle. */
	private covering = false
	private relocateTimer = 0
	private readonly idle = new IdleClock()

	constructor(private readonly cover: boolean) {}

	plan(_w: WorldRefs, bot: Bot): RoundPlan {
		this.job = null
		this.covering = false
		this.relocateTimer = 0
		this.idle.reset()
		// The first `think` sends it to its point
		const me = bot.tank
		return { mode: 'hold', path: [], holdSpot: { x: me.pos.x, z: me.pos.z } }
	}

	think(bot: Bot, f: Frame) {
		const front = bot.tactics.plan
		// The player's order comes first, for as long as it holds
		if (!front?.objectiveOf || bot.onOrder || bot.defending) {
			this.job = null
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
		const moving = !bot.holdingCircle && (bot.mode === 'advance' || bot.mode === 'hold')
		const foe = moving && !late && !changed ? bot.target : null
		if (foe && bot.dist(foe) < cfg.contactRange) bot.mode = 'engage'
		// A fight is left for a new point (the team may need it at once), in the final push, or once the target is
		// far off; otherwise it is fought out
		const far = !bot.target || bot.dist(bot.target) > cfg.contactRange * cfg.leaveFight
		if (bot.mode === 'engage' && !changed && !late && !far) return
		// The fight (or a blocked spot) took it off its point: back to it
		if (changed || (!this.covering && !bot.capturing)) this.go(bot, f.w, job)
		else if (this.covering) this.holdCover(bot, f, job, idle)
	}

	private go(bot: Bot, w: WorldRefs, job: Objective) {
		this.idle.reset()
		if (this.cover && !(bot.tactics.late && job.kind === 'take')) this.takeCover(bot, w, job)
		else bot.occupy(w, job.zone)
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

	/** On the firing spot: move when found out; with nobody about for a while, take the point itself. */
	private holdCover(bot: Bot, f: Frame, job: Objective, idle: number) {
		if (bot.mode !== 'hold') return
		if (f.hurt && this.relocateTimer <= 0) {
			this.relocateTimer = cfg.relocateCooldown
			this.takeCover(bot, f.w, job)
		} else if (job.kind === 'take' && idle > cfg.coverIdle) {
			this.covering = false
			bot.occupy(f.w, job.zone)
		}
	}
}
