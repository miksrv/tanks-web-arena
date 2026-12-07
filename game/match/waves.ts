import type { Tank } from '../tank/tank'

/**
 * Returns in waves: a side's knocked-out tanks come back together, not each on its own clock. A side's clock starts
 * when it loses its first tank and then runs to the end of the battle, a wave every `period` seconds; the two sides'
 * clocks run apart, each from its own first loss. A tank knocked out just before a wave comes back with it.
 */
export class Waves {
	/** Knocked-out tanks: the seconds until their wave, 0 once it came (until the game has put the tank back). */
	private readonly waiting = new Map<Tank, number>()
	/** Seconds to each side's next wave; null until the side's first loss. */
	private readonly clock: [number | null, number | null] = [null, null]

	/** `period(team)`: seconds between a side's waves. */
	constructor(private readonly period: (team: 0 | 1) => number) {}

	/**
	 * Advance the clocks and the waits. `lost(t)` is called once for every tank newly knocked out. Returns the tanks
	 * whose wave has come: each stays among them until `returned`, so with no place open it is offered again next frame.
	 */
	update(dt: number, tanks: readonly Tank[], lost: (t: Tank) => void): Tank[] {
		const came = [false, false]
		for (const team of [0, 1] as const) {
			const c = this.clock[team]
			if (c === null) continue
			came[team] = c - dt <= 0
			this.clock[team] = came[team] ? c - dt + this.period(team) : c - dt
		}
		const back: Tank[] = []
		for (const t of tanks) {
			if (t.alive) continue
			const left = this.waiting.get(t)
			if (left === undefined) {
				// The side's first loss starts its clock; a tank lost the instant a wave comes waits for the next
				this.clock[t.team] ??= this.period(t.team)
				this.waiting.set(t, this.clock[t.team] ?? 0)
				lost(t)
			} else if (left === 0 || came[t.team]) {
				this.waiting.set(t, 0)
				back.push(t)
			} else this.waiting.set(t, this.clock[t.team] ?? 0)
		}
		return back
	}

	/** Seconds until `t` is back; null while it is in the battle. */
	wait(t: Tank): number | null {
		return this.waiting.get(t) ?? null
	}

	/** An online battle: the server's count of `t`'s wait (null: the tank is in the battle). */
	setWait(t: Tank, left: number | null) {
		if (left === null) this.waiting.delete(t)
		else this.waiting.set(t, left)
	}

	/** `t` is back in the battle. */
	returned(t: Tank) {
		this.waiting.delete(t)
	}
}
