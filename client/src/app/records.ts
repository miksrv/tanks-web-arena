import { TANKS } from '@game/config'
import { api, OFFLINE } from '../net/api'
import { asReport, battleId, dropOffline, keepOffline, waiting } from './offlineBattles'
import { ONLINE } from '@game/protocol'
import type { ShotTotals } from '@game/tank/crew'
import type { Tank } from '@game/tank/tank'
import { battleFacts, type BattleFacts } from '@game/match/facts'
import type { Match } from '@game/match/match'
import type { CareerTotals, Medal } from '@game/match/medals'

/** The player's career totals on one vehicle. */
export interface TankRecord {
	battles: number
	wins: number
	draws: number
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
	/** Medal id (`MedalId`; a record kept before the ids: its Russian name) → times awarded. */
	medals: Record<string, number>
	/** `Date.now()` of the last battle. */
	lastPlayed: number
}

/** Vehicle id → its record; a vehicle that has not fought has no entry. */
export type Records = Record<string, TankRecord>

/** The totals the medals of a career count (`careerMedals`), over these records. */
export function careerTotals(list: readonly TankRecord[]): CareerTotals {
	const sum = (key: keyof CareerTotals) => list.reduce((s, r) => s + r[key], 0)
	return {
		battles: sum('battles'),
		wins: sum('wins'),
		kills: sum('kills'),
		damage: sum('damage'),
		blocked: sum('blocked'),
		pens: sum('pens'),
	}
}

function fresh(): TankRecord {
	return {
		battles: 0,
		wins: 0,
		draws: 0,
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
export function restoreAll(raw: Records): Records {
	const out: Records = {}
	for (const [id, r] of Object.entries(raw)) {
		const rec = id in TANKS ? restore(r) : null // a vehicle since removed from the game is dropped
		if (rec) out[id] = rec
	}
	return out
}

/** The battle being fought, as far as it is known before it ends. */
interface Opened {
	/** The id the API opened it with; null: not recorded (refused); OFFLINE (never an id): the API did not answer. */
	battle: Promise<string | null>
	vehicle: string
	mode: string
	/** `Date.now()`. */
	startedAt: number
}

/**
 * The player's battle history per vehicle. It lives on the hosting, in the API's database (`api/`), not in the
 * browser: a battle is opened there when it begins and reported when it ends, and the totals come back from there.
 * A battle fought with the API out of reach waits in the browser (`offlineBattles.ts`) and is reported once it
 * answers again: at start, when the network comes back, before the next battle.
 */
export class TankRecords {
	/** Shared with the garage and the statistics page: refilled in place. */
	readonly all: Records = {}
	/** The records were loaded or changed. */
	onChange: (() => void) | null = null
	/** The battle being fought (null: none, or not recorded). */
	private open: Opened | null = null
	/** The last battle's report on its way (it never rejects). */
	private reporting: Promise<void> = Promise.resolve()
	/** The battles fought offline on their way to the API (it never rejects). */
	private sending: Promise<void> | null = null

	constructor() {
		void this.load()
		void this.sendOffline()
		window.addEventListener('online', () => void this.sendOffline())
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
		// The battles fought offline go first: they claim the time before this one
		const battle = this.reporting.then(() => this.sendOffline()).then(() => api.start(vehicle, mode))
		this.open = { battle, vehicle, mode, startedAt: Date.now() }
	}

	/** The battle has ended: report it. */
	finish(player: Tank, match: Match, medals: readonly Medal[], shooting: ShotTotals): Promise<void> {
		// Taken now: the facts are the battle's as it ended, and the next battle may begin before the hosting answers
		const opened = this.open
		this.open = null
		const facts = battleFacts(player, match, shooting, medals)
		const endedAt = Date.now()
		this.reporting = (opened ? this.report(opened, facts, endedAt) : Promise.resolve()).catch(() => undefined)
		return this.reporting
	}

	private async report(opened: Opened, facts: BattleFacts, endedAt: number) {
		const battle = await opened.battle
		if (battle === null) return
		const records = battle === OFFLINE ? OFFLINE : await api.end(battle, facts)
		if (records === OFFLINE) {
			// Fought offline, or its report did not get through: it waits to be reported with the others
			const opener = battle === OFFLINE ? { id: battleId(), battle: '' } : { id: '', battle }
			const { vehicle, mode, startedAt } = opened
			keepOffline({ ...opener, vehicle, mode, startedAt, endedAt, facts })
			return
		}
		// No totals came back (a lost answer to a report that did arrive, a refusal): they are asked for as they stand
		if (records) this.replace(records)
		else void this.load(1)
	}

	/** Report the battles fought offline, if any wait; one report at a time. */
	private sendOffline(): Promise<void> {
		this.sending ??= this.sendWaiting()
			.catch(() => undefined)
			.finally(() => (this.sending = null))
		return this.sending
	}

	private async sendWaiting() {
		// Reported as the player this browser is now: one who signed in since takes them along, as the API moves a
		// guest's battles to the account; the API keeps only those that fit that player's time
		const list = waiting()
		if (!list.length) return
		const now = Date.now()
		const records = await api.offline(list.map((b) => asReport(b, now)))
		if (records === OFFLINE) return // the hosting is still out of reach: they wait
		dropOffline(list)
		if (records) this.replace(records)
	}
}
