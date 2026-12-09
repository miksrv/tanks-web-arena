import type { BattleFacts } from '@game/match/facts'
import { ONLINE } from '@game/protocol'

// Battles fought while the hosting was out of reach (no network, the installed game offline), kept in the browser
// until it answers again; then they are reported together (`api.offline`). The API keeps only what fits the time
// that has really passed (docs/online.md, section 2): this list is only the browser's word.

const STORE_KEY = 'tanks-web-arena.offline'
const DAY = 24 * 3600 * 1000

/** One battle waiting to be reported. */
export interface OfflineBattle {
	/** Its own id, made here; for one opened on the API whose report did not get through, '' and `battle` instead. */
	id: string
	/** The id the API opened it with ('' for one never opened). */
	battle: string
	vehicle: string
	mode: string
	/** `Date.now()` as it began and as it ended. */
	startedAt: number
	endedAt: number
	facts: BattleFacts
}

/** An id the API takes (letters and digits): random, made where `crypto.randomUUID` is missing too (plain http). */
export function battleId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16))
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The battles waiting, oldest first; none older than the API takes. */
export function waiting(): OfflineBattle[] {
	try {
		const list = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]') as unknown
		if (!Array.isArray(list)) return []
		const since = Date.now() - ONLINE.offlineDays * DAY
		return (list as OfflineBattle[]).filter(
			(b) => typeof b?.endedAt === 'number' && typeof b.startedAt === 'number' && b.startedAt >= since,
		)
	} catch {
		return []
	}
}

function save(list: OfflineBattle[]) {
	try {
		if (list.length) localStorage.setItem(STORE_KEY, JSON.stringify(list.slice(-ONLINE.offlineMax)))
		else localStorage.removeItem(STORE_KEY)
	} catch {
		/* storage blocked: the battle is lost, as it was before */
	}
}

/** Keep a battle to be reported later; only the newest `ONLINE.offlineMax` are kept. */
export function keepOffline(battle: OfflineBattle) {
	save([...waiting(), battle])
}

/** Those battles were reported (or are not to be): they wait no more. */
export function dropOffline(sent: readonly OfflineBattle[]) {
	const key = (b: OfflineBattle) => `${b.id}|${b.battle}`
	const keys = new Set(sent.map(key))
	save(waiting().filter((b) => !keys.has(key(b))))
}

/** A battle as the API takes it: its times in whole seconds before now (the device's clock may be set wrong). */
export function asReport(b: OfflineBattle, now: number): object {
	const ago = (t: number) => Math.max(0, Math.round((now - t) / 1000))
	const where = b.battle ? { battle: b.battle } : { id: b.id }
	return {
		...b.facts,
		...where,
		vehicle: b.vehicle,
		mode: b.mode,
		startedAgo: ago(b.startedAt),
		endedAgo: ago(b.endedAt),
	}
}
