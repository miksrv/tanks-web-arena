import { createHmac, timingSafeEqual } from 'node:crypto'
import type { BattleFacts } from '@game/match/facts'

// The ranked server's link to the game's API (`api/`): it checks the tickets players bring (who they are) and
// reports battle results, signed with the secret the two share. Set by the environment: API_URL (e.g.
// https://tanks.miksoft.pro/api/) and API_SECRET (the API's `game.secret`). Without them nothing is checked or sent.

const URL = (process.env.API_URL ?? '').replace(/\/*$/, '/')
const SECRET = process.env.API_SECRET ?? ''
/** s between two tries to deliver the results the hosting has not taken yet. */
const RETRY = 30
/** Results kept for a hosting that does not answer: beyond this the oldest are dropped. */
const MAX_PENDING = 500

const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts)

export const apiOn = URL !== '/' && SECRET !== ''

const sign = (text: string) => createHmac('sha256', SECRET).update(text).digest('hex')

/** The player a ticket from the hosting names (`player.expires.signature`), or null: a guest, nothing is recorded. */
export function playerOf(ticket: unknown): string | null {
	if (!apiOn || typeof ticket !== 'string') return null
	const [player, expires, signature] = ticket.split('.')
	if (!player || !expires || !signature || Number(expires) < Date.now() / 1000) return null
	const want = Buffer.from(sign(`${player}.${expires}`))
	const got = Buffer.from(signature)
	return got.length === want.length && timingSafeEqual(got, want) ? player : null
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

async function deliver(item: (typeof pending)[number]): Promise<boolean> {
	// Signed afresh on every try: the hosting refuses a request with an old time
	const body = JSON.stringify({ at: Math.round(Date.now() / 1000), ...item })
	try {
		const res = await fetch(`${URL}v1/results`, {
			method: 'POST',
			body,
			headers: { 'X-Signature': sign(body), 'Content-Type': 'application/json' },
			signal: AbortSignal.timeout(8000),
		})
		// A refusal will not turn into a yes later: only an unreachable or failing hosting is tried again. It is
		// worth a line in the log: a wrong secret or a clock five minutes off loses every result this way
		if (res.status >= 400 && res.status < 500) {
			const why = (await res.text().catch(() => '')).slice(0, 200)
			log('result of battle', item.battle, `refused by the hosting (${res.status}): dropped.`, why)
		}
		return res.status < 500
	} catch {
		return false
	}
}

let flushing = false
async function flush() {
	if (flushing) return
	flushing = true
	// The one being delivered is taken by its place: `report` may drop the oldest meanwhile
	for (let item = pending.at(0); item && (await deliver(item)); item = pending.at(0)) {
		const i = pending.indexOf(item)
		if (i >= 0) pending.splice(i, 1)
	}
	if (pending.length) log(pending.length, 'result(s) wait for the hosting')
	flushing = false
}

/** Report people's results of a battle to the hosting (now, and again later while it does not answer). */
export function report(info: BattleInfo, rows: PlayerRow[]) {
	if (!apiOn || !rows.length) return
	pending.push({ ...info, rows })
	if (pending.length > MAX_PENDING) pending.shift()
	void flush()
}

if (apiOn) setInterval(() => void flush(), RETRY * 1000)
