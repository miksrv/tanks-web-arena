import { createHmac, timingSafeEqual } from 'node:crypto'
import type { BattleFacts } from '@game/match/facts'

// The ranked server's link to the game's API (`api/`): it checks the tickets players bring (who they are) and
// reports battle results, signed with the secret the two share. Set by the environment: API_URL (e.g.
// https://tanks.miksoft.pro/api/) and API_SECRET (the API's `game.secret`). Without them nothing is checked or sent.

const URL = (process.env.API_URL ?? '').replace(/\/*$/, '/')
const SECRET = process.env.API_SECRET ?? ''
/** s between two tries to deliver the results the hosting has not taken yet. */
const RETRY = 30
/** s between two tries when the server is stopping. */
const LAST_RETRY = 1
/** Results kept for a hosting that does not answer: beyond this the oldest are dropped. */
const MAX_PENDING = 500

const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts)

export const apiOn = URL !== '/' && SECRET !== ''

const sign = (text: string) => createHmac('sha256', SECRET).update(text).digest('hex')

/**
 * Who a ticket names: the player's id, the account's name (null for a guest) and the experience of their rank.
 */
export interface Ticket {
	player: string
	name: string | null
	xp: number
}

/**
 * Who a ticket from the hosting names (`player.expires.name.xp.signature`), or null: a guest,
 * nothing is recorded. Only the secret is needed for it: a server that reports nothing still shows the names.
 */
export function playerOf(ticket: unknown): Ticket | null {
	if (SECRET === '' || typeof ticket !== 'string') return null
	const parts = ticket.split('.')
	if (parts.length !== 5) return null
	const signature = parts.pop() ?? ''
	const [player, expires, name, xp] = parts
	if (!player || !/^\d+$/.test(expires) || Number(expires) < Date.now() / 1000) return null
	const want = Buffer.from(sign(parts.join('.')))
	const got = Buffer.from(signature)
	if (got.length !== want.length || !timingSafeEqual(got, want)) return null
	// Signed by the hosting, but drawn in other people's browsers: letters, digits, '_' and '-' only, and short
	return {
		player,
		name: /^[\p{L}\p{N}_-]{1,24}$/u.test(name) ? name : null,
		xp: /^\d{1,12}$/.test(xp) ? Number(xp) : 0,
	}
}

/** One person's battle as the server counted it (a row of the API's `battles`). */
export interface PlayerRow extends BattleFacts {
	player: string
	vehicle: string
}

export interface BattleInfo {
	battle: string
	mode: string
	/** Unix time, s. */
	started: number
}

/** Results the hosting has not confirmed yet (kept in memory: a restart of the server loses them). */
const pending: (BattleInfo & { rows: PlayerRow[] })[] = []
/** The hosting's answers that are not a refusal of the result itself: too busy, too many requests. Tried again. */
const BUSY = [408, 425, 429]

async function deliver(item: (typeof pending)[number]): Promise<boolean> {
	// Signed afresh on every try: the hosting refuses a request with an old time
	const body = JSON.stringify({ at: Math.round(Date.now() / 1000), ...item })
	try {
		const res = await fetch(`${URL}v1/results`, {
			method: 'POST',
			body,
			headers: { 'X-Signature': sign(body), 'Content-Type': 'application/json' },
			// A redirect (http to https, a moved API) would arrive as a GET with no body: an address to put right
			redirect: 'manual',
			signal: AbortSignal.timeout(8000),
		})
		if (res.ok) return true
		const { status } = res
		if (status >= 300 && status < 400) {
			log('result of battle', item.battle, `not delivered: API_URL redirects (${status}), set the final address`)
			return false
		}
		// Not signed right (a wrong secret, a clock five minutes off): kept and tried again, as the hosting stores a
		// battle once whatever is sent again, so the results wait for the setting to be fixed (`MAX_PENDING` at most)
		if (status === 401 || status === 403) {
			log(
				'result of battle',
				item.battle,
				`refused by the hosting (${status}): kept, check API_SECRET and the clock`,
			)
			return false
		}
		if (status >= 500 || BUSY.includes(status)) return false
		// A refusal of what was sent will not turn into a yes later: only an unreachable or failing hosting, or a
		// signature it did not take, is tried again
		const why = (await res.text().catch(() => '')).slice(0, 200)
		log('result of battle', item.battle, `refused by the hosting (${status}): dropped.`, why)
		return true
	} catch {
		return false
	}
}

let flushing: Promise<void> | null = null

/** Deliver what waits, oldest first, until one is not taken. Resolves when this round of tries is over. */
export function flush(): Promise<void> {
	// Cleared in `finally`, never inside the round: with nothing waiting the round ends before `flushing` is even
	// set, and clearing it there left a finished round in place for good, so nothing was ever delivered again
	flushing ??= deliverAll().finally(() => {
		flushing = null
	})
	return flushing
}

async function deliverAll() {
	// The one being delivered is taken by its place: `report` may drop the oldest meanwhile
	for (let item = pending.at(0); item && (await deliver(item)); item = pending.at(0)) {
		const i = pending.indexOf(item)
		if (i >= 0) pending.splice(i, 1)
	}
	if (pending.length) log(pending.length, 'result(s) wait for the hosting')
}

/** Deliver what waits before the process ends: tried again and again until all of it is taken or `seconds` are up. */
export async function flushWithin(seconds: number) {
	const until = performance.now() + seconds * 1000
	await flush()
	while (pending.length && performance.now() < until) {
		await new Promise((done) => setTimeout(done, LAST_RETRY * 1000))
		await flush()
	}
}

/** Report people's results of a battle to the hosting (now, and again later while it does not answer). */
export function report(info: BattleInfo, rows: PlayerRow[]) {
	if (!apiOn || !rows.length) return
	pending.push({ ...info, rows })
	if (pending.length > MAX_PENDING) pending.shift()
	void flush()
}

if (apiOn) setInterval(() => void flush(), RETRY * 1000)
