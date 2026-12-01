import { FRONTLINE } from '../config'
import type { Tank } from '../tank/tank'
import type { Capture } from './capture'

/**
 * The frontline's score: each side's reserves and the tanks waiting to come back. A lost tank costs its side
 * `lossCost`; the side holding fewer points loses `bleed` a second for every point of the difference.
 */
export class Frontline {
	readonly reserves: [number, number] = [FRONTLINE.reserves, FRONTLINE.reserves]
	/** Knocked-out tanks and the seconds until each is back at its base. */
	private readonly waiting = new Map<Tank, number>()

	/** Seconds until `t` comes back, or null while it is in the battle. */
	respawnIn(t: Tank): number | null {
		return this.waiting.get(t) ?? null
	}

	/** Advance the score and the waits; returns the tanks whose wait has just ended (the game puts them back). */
	update(dt: number, tanks: readonly Tank[], capture: Capture): Tank[] {
		const back: Tank[] = []
		for (const t of tanks) {
			if (t.alive) continue
			const left = this.waiting.get(t)
			if (left === undefined) {
				this.waiting.set(t, FRONTLINE.respawn)
				this.lose(t.team, FRONTLINE.lossCost)
			} else if (left - dt <= 0) {
				this.waiting.delete(t)
				back.push(t)
			} else this.waiting.set(t, left - dt)
		}
		const lead = capture.held(0) - capture.held(1)
		if (lead !== 0) this.lose(lead > 0 ? 1 : 0, Math.abs(lead) * FRONTLINE.bleed * dt)
		return back
	}

	private lose(team: 0 | 1, points: number) {
		this.reserves[team] = Math.max(0, this.reserves[team] - points)
	}
}
