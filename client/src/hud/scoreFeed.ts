import { HUD } from '@game/config'
import { SCORE_PARTS, scorePartsOf, type ScorePart } from '@game/match/score'
import type { Tank } from '@game/tank/tank'
import { t } from '../i18n'

const { tick, event, color } = HUD.scoreFeed

/**
 * The parts of the score announced as they come in, and how long each gathers its points before a line is written:
 * what trickles in (a capture, one knocked down) is told in portions, a single event at once. Whatever it is, the next
 * line of the same part comes no sooner than `tick` s after the last: repeats are added up into it. Damage, penetrations and kills are not
 * here: the hit's own lines tell them.
 */
const TOLD = {
	assist: tick,
	killAssist: event,
	capture: tick,
	taken: event,
	defense: tick,
	pointAttack: event,
	pointDefense: event,
	artyAssist: tick,
} satisfies Partial<Record<ScorePart, number>>
const told = (id: ScorePart): id is keyof typeof TOLD => id in TOLD

/**
 * The points coming in, told in the battle's log (the lines a hit is told in): «Захват +10» (Capture +10), again and
 * again while the player stands in the circle.
 */
export class ScoreFeed {
	/** The whole points of each part already told or gathered; null: take the vehicle's as they are (a new battle). */
	private seen: number[] | null = null
	private readonly pending = SCORE_PARTS.map(() => 0)
	private readonly wait = SCORE_PARTS.map(() => 0)
	/** s until a part may be told again. */
	private readonly quiet = SCORE_PARTS.map(() => 0)

	constructor(private readonly log: (text: string, color: string) => void) {}

	reset() {
		this.seen = null
		this.pending.fill(0)
		this.quiet.fill(0)
	}

	update(dt: number, player: Tank) {
		const now = scorePartsOf(player).map(Math.floor)
		const seen = (this.seen ??= now)
		SCORE_PARTS.forEach((id, i) => {
			const gain = now[i] - seen[i]
			seen[i] = now[i]
			if (!told(id)) return
			this.quiet[i] = Math.max(0, this.quiet[i] - dt)
			if (gain > 0) {
				if (!this.pending[i]) this.wait[i] = Math.max(TOLD[id], this.quiet[i])
				this.pending[i] += gain
			}
			if (!this.pending[i] || (this.wait[i] -= dt) > 0) return
			this.log(t(`hud.gain.${id}`, { points: this.pending[i] }), color)
			this.pending[i] = 0
			this.quiet[i] = tick
		})
	}
}
