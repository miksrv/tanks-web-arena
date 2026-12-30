import { BOT_AI } from '../../config'
import type { CaptureZone } from '../../match/capture'
import type { Tank, WorldRefs } from '../../tank/tank'
import type { Member } from '../team'
import type { Pt } from '../types'
import { Pushes } from './pushes'
import type { Objective, PointTactic, TeamPlan } from './types'

/**
 * A plan with one objective for the whole team: the one circle fought over (an encounter's point, an assault's point,
 * a breakthrough's sector). The side that does not hold it takes it, the side that does stands on it; when it changes
 * hands, or the front moves on, so does everyone. The side's tactic says which way its bots come at a circle to take
 * (`approachOf`), which of them go for it without a fight on the way (`rushOf`), whether they gather short of it
 * and go in by groups (`rallyOf`) and where they stand to hold one (`ringOf`).
 */
export class PointPlan implements TeamPlan {
	private job: Objective | null = null
	/** Each bot's number in the order they first asked: the tactic splits the side by it. */
	private readonly order = new Map<Tank, number>()
	/** The flank of a one-sided approach, for the whole battle. */
	private readonly flank = Math.random() < 0.5 ? 1 : -1
	/** A side that goes in by groups (`together`): who waits for whom, and who drives in. */
	private readonly pushes: Pushes | null

	constructor(
		private readonly team: 0 | 1,
		private readonly tactic: PointTactic,
	) {
		this.pushes = tactic.together ? new Pushes(team, tactic.around ?? 0) : null
	}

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

	rushOf(): boolean {
		return !!this.tactic.rush
	}

	rallyOf(t: Tank): Pt | null {
		return this.pushes?.rallyOf(t) ?? null
	}

	paceOf(t: Tank): number {
		return this.pushes?.paceOf(t) ?? 1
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

	/** Nothing to deal out (everyone has the same objective), but the groups of a side that goes in by them. */
	update(w: WorldRefs, members: readonly Member[], _time: number, dt: number) {
		if (!this.pushes) return
		const zone = this.objectiveOf(w).zone
		if (zone.owner === this.team) this.pushes.stop()
		else this.pushes.update(w, zone, members, dt)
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
