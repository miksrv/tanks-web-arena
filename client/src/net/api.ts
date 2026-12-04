import type { BattleFacts } from '@game/match/facts'
import type { Records } from '../app/records'

// The game's API (`api/`, PHP): who the player is, their battle history, where the ranked server is. Every call
// answers null when the API is out of reach or says no: the game then plays on without a history.

/** Beside the game unless the build names another host (`VITE_API`, e.g. https://api.tanks.miksoft.pro/). */
const BASE = `${(import.meta.env.VITE_API as string | undefined) ?? `${import.meta.env.BASE_URL}api/`}v1/`
const STORE_KEY = 'tanks-web-arena.player'

/** The anonymous player of this browser: made by the API on the first call, kept in `localStorage`. */
interface Identity {
	id: string
	token: string
}

let identity: Promise<Identity | null> | null = null

/** The hosting was asked for a new player in place of one it did not know: once per page, never in a loop. */
let renewed = false

type Method = 'GET' | 'POST' | 'PUT'

/** The API's answer: its status (0: none came) and what it sent with a yes. */
interface Answer<T> {
	status: number
	data: T | null
}

async function request<T>(method: Method, path: string, body?: object, who?: Identity): Promise<Answer<T>> {
	try {
		const res = await fetch(BASE + path, {
			method,
			body: body ? JSON.stringify(body) : undefined,
			headers: who ? { Authorization: `Bearer ${who.id}.${who.token}` } : undefined,
			signal: AbortSignal.timeout(5000),
			cache: 'no-store',
		})
		return { status: res.status, data: res.ok ? ((await res.json()) as T) : null }
	} catch {
		return { status: 0, data: null }
	}
}

function stored(): Identity | null {
	try {
		const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Partial<Identity> | null
		return typeof v?.id === 'string' && typeof v.token === 'string' ? { id: v.id, token: v.token } : null
	} catch {
		return null
	}
}

async function signUp(): Promise<Identity | null> {
	const made = (await request<Identity>('POST', 'players')).data
	if (typeof made?.id !== 'string' || typeof made.token !== 'string') return null
	try {
		localStorage.setItem(STORE_KEY, JSON.stringify(made))
	} catch {
		/* storage blocked: the player lasts for the session */
	}
	return made
}

const NO_ANSWER = { status: 0, data: null }
/** Tries to report a finished battle to a hosting that does not answer, and s between them. */
const END_TRIES = 3
const END_RETRY = 3

/** A call as this browser's player (signed up first if it has none yet). */
async function asPlayer<T>(method: Method, path: string, body?: object): Promise<Answer<T>> {
	identity ??= Promise.resolve(stored()).then((who) => who ?? signUp())
	const asked = identity
	const who = await asked
	if (!who) {
		if (identity === asked) identity = null // the API may be back by the next call
		return NO_ANSWER
	}
	const answer = await request<T>(method, path, body, who)
	if (answer.status !== 401) return answer
	// The hosting does not know this player (its database was made anew): the browser gets a new one, or it would
	// never have a history again. Calls that were refused together share the one new player
	if (identity === asked && !renewed) {
		renewed = true
		identity = signUp()
	}
	if (identity === asked) return answer
	const fresh = await identity
	return fresh ? request<T>(method, path, body, fresh) : NO_ANSWER
}

export const api = {
	/** `host:port` of the ranked server; '' when the hosting names none, null when it did not answer. */
	server: async () => {
		const address = (await request<{ address: string }>('GET', 'server')).data?.address
		return typeof address === 'string' ? address : null
	},
	records: async () => (await asPlayer<{ records: Records }>('GET', 'records')).data?.records ?? null,
	/** A battle in the browser begins; the id it must be reported with. */
	start: async (vehicle: string, mode: string) =>
		(await asPlayer<{ battle: string }>('POST', 'battles', { vehicle, mode })).data?.battle ?? null,
	/**
	 * Report the battle; the player's records with it added. A hosting that does not answer is asked again: the
	 * battle is fought, and one lost request would lose it. A refusal is final.
	 */
	end: async (battle: string, facts: BattleFacts) => {
		for (let i = 1; ; i++) {
			const answer = await asPlayer<{ records: Records }>('PUT', `battles/${battle}`, facts)
			const refused = answer.status >= 400 && answer.status < 500
			if (answer.data || refused || i >= END_TRIES) return answer.data?.records ?? null
			await new Promise((done) => setTimeout(done, END_RETRY * 1000))
		}
	},
	/** Proof of who the player is, for the ranked server ('' when the hosting gives none). */
	ticket: async () => (await asPlayer<{ ticket: string }>('POST', 'tickets')).data?.ticket ?? '',
}
