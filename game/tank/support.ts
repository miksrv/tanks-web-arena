import type { Tank } from './tank'

/**
 * What a tank keeps for the support others earn off it (`stats.assist` for spotting, `stats.killAssists`,
 * `stats.artyAssist`; the points are in `SCORE`): the enemies that damaged it in its current life, and who called
 * each side's artillery onto it.
 */
export class SupportLedger {
	/** Enemies that damaged the tank in its current life: those that did not knock it out get a kill assist. */
	private readonly damagers = new Set<Tank>()
	/** By side: who called the artillery onto the tank, and s the call still holds. */
	private readonly caller: [Tank | null, Tank | null] = [null, null]
	private readonly left: [number, number] = [0, 0]

	/** `by` called its side's artillery onto the tank for `seconds`: the guns' damage to it is `by`'s support. */
	mark(by: Tank, seconds: number) {
		this.caller[by.team] = by
		this.left[by.team] = seconds
	}

	/** The enemy `from` dealt `dealt` to the tank `t` (the one this ledger is of): its spotter and caller helped. */
	hit(t: Tank, from: Tank, dealt: number) {
		const sp = t.spotter[from.team]
		if (sp && sp !== from && t.spottedBy[from.team]) {
			sp.stats.assist += dealt
			sp.stats.assistHits++
		}
		const caller = this.caller[from.team]
		if (caller && caller !== from && from.def.gun.howitzer) caller.stats.artyAssist += dealt
		this.damagers.add(from)
	}

	/** The tank is knocked out by `by`: everyone else who damaged it in this life helped. */
	knockedOut(by: Tank | null) {
		for (const d of this.damagers) if (d !== by) d.stats.killAssists++
		this.damagers.clear()
	}

	tick(dt: number) {
		if (this.caller[0] && (this.left[0] -= dt) <= 0) this.caller[0] = null
		if (this.caller[1] && (this.left[1] -= dt) <= 0) this.caller[1] = null
	}

	/** Back in the battle: a new life. */
	reset() {
		this.damagers.clear()
		this.caller[0] = this.caller[1] = null
	}
}
