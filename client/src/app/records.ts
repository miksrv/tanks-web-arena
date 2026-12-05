import { TANKS } from '@game/config'
import { api } from '../net/api'
import { ONLINE } from '@game/protocol'
import type { ShotTotals } from '@game/tank/crew'
import type { Tank } from '@game/tank/tank'
import { battleFacts, type BattleFacts } from '@game/match/facts'
import type { Match } from '@game/match/match'
import type { Medal } from '@game/match/medals'

/** The player's career totals on one vehicle. */
export interface TankRecord {
	battles: number
	wins: number
	draws: number
	/** Battles the vehicle was never knocked out in. */
	survived: number
	kills: number
	damage: number
	/** Damage taken. */
	taken: number
	/** Damage allies did to enemies this vehicle was spotting. */
	assist: number
	/** Shell damage the armour stopped. */
	blocked: number
	spots: number
	shots: number
	hits: number
	pens: number
	/** Battle scores («Очки») and their support part («Помощь»), summed. */
	score: number
	support: number
	/** The best single battle. */
	bestDamage: number
	bestKills: number
	bestScore: number
	/** Medal name → times awarded. */
	medals: Record<string, number>
	/** `Date.now()` of the last battle. */
	lastPlayed: number
}

/** Vehicle id → its record; a vehicle that has not fought has no entry. */
export type Records = Record<string, TankRecord>

function fresh(): TankRecord {
	return {
		battles: 0,
		wins: 0,
		draws: 0,
		survived: 0,
		kills: 0,
		damage: 0,
		taken: 0,
		assist: 0,
		blocked: 0,
		spots: 0,
		shots: 0,
		hits: 0,
		pens: 0,
		score: 0,
		support: 0,
		bestDamage: 0,
		bestKills: 0,
		bestScore: 0,
		medals: {},
		lastPlayed: 0,
	}
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

/** A stored record made safe to use: every number present and sane (hand-edited or older data). */
function restore(raw: unknown): TankRecord | null {
	if (typeof raw !== 'object' || raw === null) return null
	const src = raw as Record<string, unknown>
	const rec = fresh()
	for (const key of Object.keys(rec) as (keyof TankRecord)[]) {
		if (key !== 'medals') rec[key] = count(src[key])
	}
	if (typeof src.medals === 'object' && src.medals !== null) {
		for (const [name, n] of Object.entries(src.medals)) if (count(n)) rec.medals[name] = count(n)
	}
	return rec.battles ? rec : null
}

/** Records as the API sent them, made safe to show. */
function restoreAll(raw: Records): Records {
	const out: Records = {}
	for (const [id, r] of Object.entries(raw)) {
		const rec = id in TANKS ? restore(r) : null // a vehicle since removed from the game is dropped
		if (rec) out[id] = rec
	}
	return out
}

/**
 * The player's battle history per vehicle. It lives on the hosting, in the API's database (`api/`), not in the
 * browser: a battle is opened there when it begins and reported when it ends, and the totals come back from there.
 * With the API out of reach there is no history and battles are not recorded.
 */
export class TankRecords {
	/** Shared with the garage and the statistics dialog: refilled in place. */
	readonly all: Records = {}
	/** The records were loaded or changed. */
	onChange: (() => void) | null = null
	/** The battle being fought, as the API knows it (null: not recorded). */
	private open: Promise<string | null> | null = null
	/** The last battle's report on its way (it never rejects). */
	private reporting: Promise<void> = Promise.resolve()

	constructor() {
		void this.load()
	}

	/**
	 * Take the totals from the API (at start, and after a battle the ranked server reported). An unanswered question
	 * (the page is busy building the world at start) is asked again a few times.
	 */
	async load(tries = ONLINE.recordsTries) {
		const records = await api.records()
		if (records) this.replace(records)
		else if (tries > 1) setTimeout(() => void this.load(tries - 1), ONLINE.recordsRetry * 1000)
	}

	private replace(records: Records | null) {
		if (!records) return
		for (const id of Object.keys(this.all)) delete this.all[id]
		Object.assign(this.all, restoreAll(records))
		this.onChange?.()
	}

	/**
	 * A battle in the browser begins. It is opened only once the last one's report is in: opening closes any battle
	 * still open as a loss, and a slow or retried report would then be refused.
	 */
	start(vehicle: string, mode: string) {
		this.open = this.reporting.then(() => api.start(vehicle, mode))
	}

	/** The battle has ended: report it. */
	finish(player: Tank, match: Match, medals: readonly Medal[], shooting: ShotTotals): Promise<void> {
		// Taken now: the facts are the battle's as it ended, and the next battle may begin before the hosting answers
		const opened = this.open
		this.open = null
		const facts = battleFacts(player, match, shooting, medals)
		this.reporting = this.report(opened, facts).catch(() => undefined)
		return this.reporting
	}

	private async report(opened: Promise<string | null> | null, facts: BattleFacts) {
		const battle = await opened
		if (!battle) return
		const records = await api.end(battle, facts)
		// No totals came back (a lost answer to a report that did arrive, a refusal): they are asked for as they stand
		if (records) this.replace(records)
		else void this.load(1)
	}
}
