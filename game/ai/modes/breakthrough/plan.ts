import { BOT_AI } from '../../../config'
import type { CaptureZone } from '../../../match/capture'
import { Spotting } from '../../../match/spotting'
import type { WorldRefs } from '../../../tank/tank'
import type { Objective, TeamPlan } from '../types'

/**
 * One side's plan for a breakthrough: there is one objective, the circle of the sector fought over. The attackers
 * take it, the defenders stand on it; when the front moves, so does everyone.
 */
export class SectorPlan implements TeamPlan {
	private job: Objective | null = null

	constructor(private readonly team: 0 | 1) {}

	update() {
		// Nothing to deal out: everyone has the same objective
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
