import { BOT_AI } from '../../config'
import { inZone, type CaptureZone } from '../../match/capture'
import { Spotting } from '../../match/spotting'
import type { Tank, WorldRefs } from '../../tank/tank'
import type { Member } from '../team'
import type { Objective, PointTactic, TeamPlan } from './types'

/**
 * A plan with one objective for the whole team: the one circle fought over (an encounter's point, an assault's base,
 * a breakthrough's sector). The side that does not hold it takes it, the side that does stands on it; when it changes
 * hands, or the front moves on, so does everyone. The side's tactic says which way its bots come at a circle to take
 * (`approachOf`), which of them go for it without a fight on the way (`rushOf`), whether they wait short of it for
 * one another and go in together (`gatherRange`) and where they stand to hold one (`ringOf`).
 */
export class PointPlan implements TeamPlan {
	private job: Objective | null = null
	/** Each bot's number in the order they first asked: the tactic splits the side by it. */
	private readonly order = new Map<Tank, number>()
	/** The flank of a one-sided approach, for the whole battle. */
	private readonly flank = Math.random() < 0.5 ? 1 : -1
	/** A side that goes in as one (`together`): the circle it gathers for, and whether it is pushing into it now. */
	private gatherFor: CaptureZone | null = null
	private pushing = false
	/** s since the first bot came near the circle (gathering), or since the push began. */
	private clock = 0

	constructor(
		private readonly team: 0 | 1,
		private readonly tactic: PointTactic,
	) {}

	private numberOf(t: Tank): number {
		let n = this.order.get(t)
		if (n === undefined) {
			n = this.order.size
			this.order.set(t, n)
		}
		return n
	}

	approachOf(t: Tank): number {
		const odd = this.numberOf(t) % 2 === 1
		switch (this.tactic.approach) {
			case 'front':
				return 0
			case 'flank':
				return this.flank
			case 'pincer':
				return odd ? this.flank : -this.flank
			case 'fork':
				return odd ? this.flank : 0
		}
	}

	rushOf(t: Tank): boolean {
		const { rush } = this.tactic
		return rush === 'all' || (rush === 'fast' && (t.def.role === 'light' || t.def.role === 'medium'))
	}

	gatherRange(): number {
		return this.gatherFor && !this.pushing ? BOT_AI.front.gather.range : 0
	}

	ringOf(t: Tank): number {
		const { guardRing, forwardRing } = BOT_AI.front
		switch (this.tactic.hold) {
			case 'in':
				return 0
			case 'ring':
				return guardRing
			case 'forward':
				return forwardRing
			case 'core':
				return t.def.role === 'heavy' ? 0 : guardRing
		}
	}

	/**
	 * Nothing to deal out (everyone has the same objective); a side that goes in as one counts who has come near the
	 * circle to take, and says when to go in (`BOT_AI.front.gather`).
	 */
	update(w: WorldRefs, members: readonly Member[], _time: number, dt: number) {
		if (!this.tactic.together) return
		const zone = this.objectiveOf(w).zone
		if (zone.owner === this.team) {
			this.gatherFor = null
			return
		}
		if (zone !== this.gatherFor) {
			this.gatherFor = zone
			this.pushing = false
			this.clock = 0
		}
		const g = BOT_AI.front.gather
		let all = 0
		let near = 0
		let inside = 0
		for (const m of members) {
			const t = m.tank
			// Only crews free to join the push count toward the rally threshold.
			if (!t.alive || t.def.aa || t.def.role === 'spg' || m.resupplying || m.onOrder || t.tracked > 0) continue
			all++
			if (Math.hypot(zone.x - t.pos.x, zone.z - t.pos.z) < g.range) near++
			if (inZone(zone, t.pos.x, t.pos.z)) inside++
		}
		// Reinforce a player who has already entered the sector, even with the rest still en route.
		const committed =
			inside > 0 ||
			w.tanks.some((t) => t.team === this.team && t.isPlayer && t.alive && inZone(zone, t.pos.x, t.pos.z))
		if (this.pushing) {
			this.clock += dt
			if (this.clock > g.pushMin && !committed && near < g.regroup) {
				this.pushing = false
				this.clock = 0
			}
			return
		}
		this.clock = near > 0 ? this.clock + dt : 0
		if (committed || (near > 0 && (near >= Math.ceil(all * g.share) || this.clock > g.maxWait))) {
			this.pushing = true
			this.clock = 0
		}
	}

	enemiesAt(w: WorldRefs, z: CaptureZone, time: number): number {
		let n = 0
		for (const o of w.tanks) {
			if (o.team === this.team || !o.alive || !Spotting.visibleTo(this.team, o, time)) continue
			if (Math.hypot(z.x - o.pos.x, z.z - o.pos.z) < BOT_AI.front.threatRange) n++
		}
		return n
	}

	freePoint(): CaptureZone | null {
		return null
	}

	objectiveOf(w: WorldRefs): Objective {
		const zone = w.zones.find((z) => !z.locked) ?? w.zones[0]
		const kind = zone.owner === this.team ? 'hold' : 'take'
		if (this.job?.zone !== zone || this.job.kind !== kind) this.job = { zone, kind }
		return this.job
	}
}
