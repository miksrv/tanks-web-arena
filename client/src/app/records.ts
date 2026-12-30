import { api, OFFLINE } from '../net/api'
import { asReport, battleId, dropOffline, keepOffline, waiting, type OfflineBattle } from './offlineBattles'
import { ONLINE } from '@game/protocol'
import type { ShotTotals } from '@game/tank/crew'
import type { Tank } from '@game/tank/tank'
import { battleFacts, type BattleFacts } from '@game/match/facts'
import type { Match } from '@game/match/match'
import type { Medal } from '@game/match/medals'
import { restoreAll, type Records } from '../records'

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
	/** The battle whose own report is on its way: it does not go with the ones fought offline meanwhile. */
	private ending: string | null = null
	/** The battles fought offline on their way to the API (it never rejects). */
	private sending: Promise<void> | null = null
	/**
	 * Which player the browser is (counted up on every sign-in and sign-out): an answer asked for as an earlier one
	 * is not shown, or a slow one would put the last player's history back.
	 */
	private who = 0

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
		const asked = this.who
		const records = await api.records()
		if (asked !== this.who) return
		if (records) this.replace(records, asked)
		else if (tries > 1) setTimeout(() => void this.load(tries - 1), ONLINE.recordsRetry * 1000)
	}

	/** Signed in or out: the history to show is another player's. */
	playerChanged() {
		this.who++
		// The last player's numbers go at once, whether or not the hosting answers
		this.replace({}, this.who)
		void this.load()
	}

	private replace(records: Records | null, asked: number) {
		if (!records || asked !== this.who) return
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
	finish(
		player: Tank,
		tanks: readonly Tank[],
		match: Match,
		medals: readonly Medal[],
		shooting: ShotTotals,
	): Promise<void> {
		// Taken now: the facts are the battle's as it ended, and the next battle may begin before the hosting answers
		const opened = this.open
		this.open = null
		const facts = battleFacts(player, tanks, match, shooting, medals)
		const endedAt = Date.now()
		this.reporting = (opened ? this.report(opened, facts, endedAt) : Promise.resolve()).catch(() => undefined)
		return this.reporting
	}

	private async report(opened: Opened, facts: BattleFacts, endedAt: number) {
		const asked = this.who
		const battle = await opened.battle
		if (battle === null) return
		// Kept in the browser first, whatever comes of the report: the page may be closed before the hosting answers.
		// One fought offline, or whose report does not get through, stays there to be reported with the others
		const opener = battle === OFFLINE ? { id: battleId(), battle: '' } : { id: '', battle }
		const { vehicle, mode, startedAt } = opened
		const kept: OfflineBattle = { ...opener, vehicle, mode, startedAt, endedAt, facts }
		keepOffline(kept)
		if (battle === OFFLINE) return
		this.ending = battle
		const records = await api.end(battle, facts).finally(() => (this.ending = null))
		if (records === OFFLINE) return
		dropOffline([kept])
		// No totals came back (a lost answer to a report that did arrive, a refusal): they are asked for as they stand
		if (records) this.replace(records, asked)
		else if (asked === this.who) void this.load(1)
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
		const list = waiting().filter((b) => !b.battle || b.battle !== this.ending)
		if (!list.length) return
		const now = Date.now()
		const asked = this.who
		const records = await api.offline(list.map((b) => asReport(b, now)))
		if (records === OFFLINE) return // the hosting is still out of reach: they wait
		dropOffline(list)
		if (records) this.replace(records, asked)
	}
}
