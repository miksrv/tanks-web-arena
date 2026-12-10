import { AMMO_LOAD, BOT_AI, BOTS, STATION } from '../config'
import type { Station } from '../match/stations'
import type { Tank, WorldRefs } from '../tank/tank'
import { whereToRestock } from './routes'
import type { Pt } from './types'

// A bot's trips to a supply station: for shells and repairs when it runs low, or a short top-up when nothing is near.

/** What the resupply needs of its bot. */
interface SupplyBot {
	readonly tank: Tank
	readonly bold: number
	readonly onObjective: boolean
	readonly defending: boolean
	readonly hunting: boolean
	goTo(w: WorldRefs, spot: Pt): void
}

/** The bot's own moves the resupply calls on: plan the role's route anew, and back away from contact. */
interface SupplyMoves {
	replan(w: WorldRefs): void
	backOut(): void
}

export class BotSupply {
	/** Driving back to the base for shells, or taking them on there. */
	restocking = false
	/** The base or the circle the bot went to restock at (as `restockAt` gave it). */
	private restockAt: Pt | null = null
	/** The station of a top-up (`BOT_AI.core.topUpBelow`; null: none, or a restock in earnest), s of it left at the station, and no other before this time. */
	private topUp: Station | null = null
	private topUpLeft = 0
	private noTopUpUntil = 0
	/** s at a station waiting for a repair that the enemy's fire keeps from starting. */
	private repairStall = 0
	/** Gave a repair up (`repairStall`): not off to a station for one again before this time. */
	private noRepairUntil = 0

	constructor(
		private readonly bot: SupplyBot,
		private readonly moves: SupplyMoves,
	) {}

	/** A new round (or a return to the battle): no trip under way. */
	reset() {
		this.restocking = false
		this.topUp = null
		this.noTopUpUntil = 0
		this.repairStall = 0
		this.noRepairUntil = 0
	}

	/**
	 * Nearly out of shells or badly hurt (not hunting the last enemy, on an objective or an order): off to a supply
	 * station where `whereToRestock` says, then the role plans anew. True while that is what the bot is doing.
	 */
	update(w: WorldRefs, dt: number, enemyNear: number, now: number): boolean {
		const bot = this.bot
		const me = bot.tank
		const busy = bot.onObjective || bot.defending
		if (this.restocking && this.topUp) return this.toppingUp(w, dt, enemyNear, busy)
		if (this.restocking) {
			// Sent elsewhere on the way (a capture, a base to defend, an order), or the last enemy turned up: that first
			if (busy || (bot.hunting && me.ammoShare > 0)) {
				this.restocking = false
				return false
			}
			// Stocked up but under fire at the station, so the repair never starts: back to the fight after a while
			const stalled = me.ammoShare >= BOT_AI.core.resupplyDone && this.repairBlocked(w)
			this.repairStall = stalled ? this.repairStall + dt : 0
			const short =
				(me.ammoShare < BOT_AI.core.resupplyDone || me.hpFrac < BOT_AI.core.resupplyDone) &&
				this.repairStall < BOT_AI.core.repairGiveUp
			if (this.repairStall >= BOT_AI.core.repairGiveUp) this.noRepairUntil = now + BOT_AI.core.repairRetry
			const rear = this.restockAt && short ? whereToRestock(w, me) : null
			if (rear) {
				// The circle it was heading for has changed hands: shells are somewhere else now
				if (rear !== this.restockAt) this.restockTo(w, rear)
				return true
			}
			this.restocking = false
			this.moves.replan(w)
			return false
		}
		// A bold bot fights on at a health that sends a cautious one off for a repair
		const repairBelow = BOT_AI.core.repairBelow * (1 - BOTS.temper.hurt * bot.bold)
		const low = me.ammoShare < AMMO_LOAD.lowShare || (me.hpFrac < repairBelow && now >= this.noRepairUntil)
		if (bot.hunting || busy) return false
		if (!low) return this.startTopUp(w, enemyNear, now)
		const rear = whereToRestock(w, me)
		if (!rear) return false
		this.restocking = true
		this.topUp = null
		this.repairStall = 0
		this.restockTo(w, rear)
		this.moves.backOut()
		return true
	}

	/** Nothing to hurry for (no enemy in sight) and a station of its side near: off to top up (`topUpBelow`). */
	private startTopUp(w: WorldRefs, enemyNear: number, now: number): boolean {
		const me = this.bot.tank
		const cfg = BOT_AI.core
		if (enemyNear !== Infinity || now < this.noTopUpUntil) return false
		if (me.ammoShare >= cfg.topUpBelow && me.hpFrac >= cfg.topUpBelow) return false
		const s = w.stations?.nearest(me.team, me.pos)
		if (!s || Math.hypot(s.x - me.pos.x, s.z - me.pos.z) > cfg.topUpReach) return false
		this.restocking = true
		this.topUp = s
		this.topUpLeft = cfg.topUpStay
		this.noTopUpUntil = now + cfg.topUpRetry
		this.restockTo(w, s)
		return true
	}

	/** On a top-up: on to the station, then up to `topUpStay` s there, unless an enemy shows or the bot is needed. */
	private toppingUp(w: WorldRefs, dt: number, enemyNear: number, busy: boolean): boolean {
		const me = this.bot.tank
		const st = w.stations
		if (st?.serving(me)) this.topUpLeft -= dt
		const full = me.ammoShare >= 1 && me.hpFrac >= 1
		const gone = !st || !this.topUp || !st.working(this.topUp) || st.owner(this.topUp) !== me.team
		if (enemyNear === Infinity && !busy && !this.bot.hunting && !full && !gone && this.topUpLeft > 0) return true
		this.restocking = false
		this.topUp = null
		this.moves.replan(w)
		return false
	}

	/** At a station of its side, but taking damage too often for the repair to begin (`STATION.repairCalm`). */
	private repairBlocked(w: WorldRefs): boolean {
		const st = w.stations
		return !!st && !!st.serving(this.bot.tank) && st.calmOf(this.bot.tank) < STATION.repairCalm
	}

	private restockTo(w: WorldRefs, rear: Pt) {
		this.restockAt = rear
		this.bot.goTo(w, w.terrain.findSpot(rear.x, rear.z, BOT_AI.core.resupplySpot))
	}
}
