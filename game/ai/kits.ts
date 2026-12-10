import { BOTS } from '../config'
import type { Tank } from '../tank/tank'

// A bot's consumables: the repair kit, the extinguisher and the medkit, each used after a human-like moment.

export class BotKits {
	/** Game time at which the pending repair / extinguishing / first aid happens. */
	private repairAt: number | null = null
	private extinguishAt: number | null = null
	private medkitAt: number | null = null

	constructor(
		private readonly tank: Tank,
		private readonly skill: number,
	) {}

	reset() {
		this.repairAt = this.extinguishAt = this.medkitAt = null
	}

	/** A human-like moment to notice the broken track or the fire before reaching for the kit. */
	private delay([min, max]: readonly [number, number]) {
		return (min + Math.random() * (max - min)) * (1.3 - this.skill)
	}

	update(time: number) {
		const me = this.tank
		if ((me.tracked > 0 || me.engineDamaged > 0) && me.repairKit) {
			this.repairAt ??= time + this.delay(BOTS.repairDelay)
			if (time >= this.repairAt) me.useRepairKit()
		} else this.repairAt = null
		if (me.burning > 0 && me.extinguisher) {
			this.extinguishAt ??= time + this.delay(BOTS.extinguishDelay)
			if (time >= this.extinguishAt) me.useExtinguisher()
		} else this.extinguishAt = null
		if (me.crew.any && me.crew.medkit) {
			this.medkitAt ??= time + this.delay(BOTS.medkitDelay)
			if (time >= this.medkitAt) me.crew.treat()
		} else this.medkitAt = null
	}
}
