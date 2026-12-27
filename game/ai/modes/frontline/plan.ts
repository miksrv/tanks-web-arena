import { BOT_AI, CAPTURE } from '../../../config'
import { inZone, type CaptureZone } from '../../../match/capture'
import { Spotting } from '../../../match/spotting'
import type { Tank, WorldRefs } from '../../../tank/tank'
import type { Member } from '../../team'
import { averageRating, seenWeightNear, underFire } from '../../weight'
import type { Objective, TeamPlan } from '../types'
import type { FrontTactic } from './tactics'

const cfg = BOT_AI.front

/** A point and how many bots the team wants there. */
interface Need extends Objective {
	n: number
	/** The enemy is at it now: the nearest bots go, whatever they were doing. */
	urgent: boolean
	count: number
}

const dist = (z: CaptureZone, t: Tank) => Math.hypot(z.x - t.pos.x, z.z - t.pos.z)
const travel = (z: CaptureZone, t: Tank) => dist(z, t) / t.def.speed

/**
 * One side's plan for a frontline battle. A tactic (`tactics.ts`) is picked at random for the battle: it weighs the three
 * middle points and the enemy base, and says whether a point we hold keeps a guard. Every `assignInterval` the bots
 * (mediums, heavies and tank destroyers: artillery stays at the base, the scout goes its own way) are dealt out over
 * the points by those weights; a point of ours the enemy is at gets the nearest bots first. A bot keeps its job while
 * the point still needs it, so the deal does not send tanks back and forth.
 */
export class FrontPlan implements TeamPlan {
	/** Weight of each zone as a target (by its index in `w.zones`). */
	private readonly weights: number[]
	/** The middle one of the middle points. */
	private readonly centre: CaptureZone | null
	private readonly jobs = new Map<Tank, Objective>()
	private timer = 0

	constructor(
		private readonly team: 0 | 1,
		w: WorldRefs,
		private readonly tactic: FrontTactic,
	) {
		const plan = tactic
		// The middle points from one flank to the other; the plan's own flank is either of them
		const { px, pz } = w.terrain.axis
		const mids = w.zones.filter((z) => z.home === null).sort((a, b) => a.x * px + a.z * pz - (b.x * px + b.z * pz))
		this.centre = mids[Math.floor(mids.length / 2)] ?? null
		if (Math.random() < 0.5) mids.reverse()
		this.weights = w.zones.map((z) => {
			if (z.home === team) return cfg.homeWeight
			return z.home === null ? (plan.mids[mids.indexOf(z)] ?? 1) : plan.base
		})
	}

	/** Enemies the team sees within `threatRange` of the point (or in it). */
	enemiesAt(w: WorldRefs, z: CaptureZone, time: number): number {
		let n = 0
		for (const o of w.tanks) {
			if (o.team === this.team || !o.alive || !Spotting.visibleTo(this.team, o, time)) continue
			if (dist(z, o) < cfg.threatRange) n++
		}
		return n
	}

	/**
	 * A point for the scout: not ours, nobody of theirs in it or seen within shot of it (`underFire`), not full of
	 * our own tanks already; the nearest one, a flank rather than the middle. Capture points the enemy left on it do
	 * not keep the scout off: nobody is there to defend them. Null when there is none.
	 */
	freePoint(w: WorldRefs, me: Tank, time: number): CaptureZone | null {
		let best: CaptureZone | null = null
		let bs = Infinity
		for (const z of w.zones) {
			if (z.owner === this.team || underFire(w, this.team, z, time)) continue
			const friends = w.tanks.filter(
				(t) => t !== me && t.alive && t.team === this.team && inZone(z, t.pos.x, t.pos.z),
			)
			if (friends.length >= CAPTURE.maxTanks) continue
			const s = dist(z, me) * (z === this.centre || z.home !== null ? cfg.scoutFar : 1)
			if (s < bs) {
				bs = s
				best = z
			}
		}
		return best
	}

	/** The job of `t`, dealt at once if it has none yet (a tank just back at its base). */
	objectiveOf(w: WorldRefs, t: Tank, time: number): Objective {
		let job = this.jobs.get(t)
		if (!job) {
			const needs = this.needs(w, [t], time)
			for (const o of this.jobs.values()) {
				const n = needs.find((x) => x.zone === o.zone)
				if (n) n.count++
			}
			job = this.pick(needs, t)
			this.jobs.set(t, job)
		}
		return job
	}

	update(w: WorldRefs, members: readonly Member[], time: number, dt: number) {
		this.timer -= dt
		if (this.timer > 0) return
		this.timer = cfg.assignInterval
		const bots = members
			.filter(
				(m) =>
					m.tank.alive &&
					!m.onOrder &&
					!m.resupplying &&
					m.tank.def.role !== 'spg' &&
					m.tank.def.role !== 'light',
			)
			.map((m) => m.tank)
		for (const t of this.jobs.keys()) if (!bots.includes(t)) this.jobs.delete(t)
		const needs = this.needs(w, bots, time)
		const free = new Set(bots)
		const give = (t: Tank, n: Need) => {
			this.jobs.set(t, { zone: n.zone, kind: n.kind })
			n.count++
			free.delete(t)
		}
		// A point of ours under attack: one bot to each alarm, the one that gets there soonest, before any alarm gets a
		// second; the points worth most first
		const alarms = needs.filter((n) => n.urgent).sort((a, b) => b.zone.points - a.zone.points)
		for (let wave = 0; wave < cfg.maxDefenders && free.size; wave++)
			for (const n of alarms) {
				if (n.count >= Math.round(n.n)) continue
				let best: Tank | null = null
				let cost = Infinity
				for (const t of free) {
					const eta = this.cost(t, n)
					if (eta < cost) {
						best = t
						cost = eta
					}
				}
				if (best) give(best, n)
			}
		// Everyone else keeps its point while that still wants it (the nearest to each point first)
		const kept = [...free].sort((a, b) => this.toJob(a) - this.toJob(b))
		for (const t of kept) {
			const job = this.jobs.get(t)
			const n = job && needs.find((x) => x.zone === job.zone && !x.urgent)
			if (n && n.count < n.n + 0.5) give(t, n)
		}
		for (const t of [...free]) give(t, this.pickNeed(needs, t))
	}

	/** Travel time to the point, less for a bot whose job it already is. */
	private cost(t: Tank, n: Need): number {
		return travel(n.zone, t) * (this.jobs.get(t)?.zone === n.zone ? cfg.keepJob : 1)
	}

	private toJob(t: Tank): number {
		const job = this.jobs.get(t)
		return job ? dist(job.zone, t) : Infinity
	}

	/** What the team wants where, for `bots` to share out. */
	private needs(w: WorldRefs, bots: readonly Tank[], time: number): Need[] {
		const plan = this.tactic
		const needs: Need[] = []
		const ours = w.zones.filter((z) => z.owner === this.team)
		// What one of our tanks weighs: the enemies at a point are counted in our tanks (a heavy is more than one)
		const unit = averageRating(w, this.team)
		for (const z of ours) {
			const foes = seenWeightNear(w, this.team, z, cfg.threatRange, time) / unit
			const threatened = foes > 0 || (z.capturing === 1 - this.team && z.points > 0)
			const n = threatened ? Math.min(cfg.maxDefenders, Math.ceil(foes) + 1) : z.home === null ? plan.guard : 0
			if (n <= 0) continue
			needs.push({ zone: z, kind: 'hold', n, urgent: threatened, count: 0 })
		}
		// The rest go for what is not ours: the middle points by the plan's weights, the enemy base once enough of
		// the middle is held, our own base before anything if it was lost
		const heldMids = ours.filter((z) => z.home === null).length
		let targets = w.zones.filter(
			(z) => z.owner !== this.team && (z.home !== 1 - this.team || heldMids >= cfg.baseAfter),
		)
		targets = targets.filter((z) => this.weights[w.zones.indexOf(z)] > 0)
		// With something left to take, the points we hold do not swallow everyone: `minAttack` bots keep going for it,
		// and the defenders of each point are thinned in proportion (one at least stays on each)
		const holding = needs.reduce((s, n) => s + n.n, 0)
		const room = targets.length ? Math.max(needs.length, bots.length - cfg.minAttack) : bots.length
		if (holding > room) for (const n of needs) n.n = Math.max(1, Math.floor((n.n * room) / holding))
		const left = Math.max(0, bots.length - needs.reduce((s, n) => s + n.n, 0))
		// Nothing left to take: the points we hold are stood on instead
		const kind = targets.length ? 'take' : 'hold'
		if (!targets.length) targets = ours.filter((z) => z.home === null && !needs.some((n) => n.zone === z))
		const sum = targets.reduce((s, z) => s + this.weights[w.zones.indexOf(z)], 0) || 1
		for (const z of targets) {
			needs.push({ zone: z, kind, n: (left * this.weights[w.zones.indexOf(z)]) / sum, urgent: false, count: 0 })
		}
		// A side that holds everything and guards it all still gives every bot a point
		if (!needs.length) {
			const home = w.zones.find((z) => z.home === this.team) ?? w.zones[0]
			needs.push({ zone: home, kind: 'hold', n: bots.length, urgent: false, count: 0 })
		}
		return needs
	}

	/** The point that is shortest of bots, a nearer one before a farther one. */
	private pickNeed(needs: Need[], t: Tank): Need {
		let best = needs[0]
		let bs = -Infinity
		for (const n of needs) {
			const s = n.n - n.count - travel(n.zone, t) / 200 + (n.urgent ? 1 : 0)
			if (s > bs) {
				bs = s
				best = n
			}
		}
		return best
	}

	private pick(needs: Need[], t: Tank): Objective {
		const n = this.pickNeed(needs, t)
		return { zone: n.zone, kind: n.kind }
	}
}
