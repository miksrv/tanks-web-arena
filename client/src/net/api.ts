import type { BattleFacts } from '@game/match/facts'
import type { Records } from '../records'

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

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** The API's answer: its status (0: none came), what it sent with a yes, and why it said no. */
interface Answer<T> {
	status: number
	data: T | null
	/** The API's word for a refusal (`name taken`, …); `server` for a fault of the hosting; '' with a yes or with no answer. */
	error: string
}

const NO_ANSWER = { status: 0, data: null, error: '' }

/**
 * No answer came, a fault of the hosting's, or too many calls from this address for now (429): the request may be
 * made again later.
 */
const unanswered = (answer: Answer<unknown>) => answer.status === 0 || answer.status >= 500 || answer.status === 429

/** What a call answers when the hosting is out of reach. */
export const OFFLINE = 'offline'

async function request<T>(method: Method, path: string, body?: object, who?: Identity): Promise<Answer<T>> {
	try {
		const res = await fetch(BASE + path, {
			method,
			body: body ? JSON.stringify(body) : undefined,
			headers: who ? { Authorization: `Bearer ${who.id}.${who.token}` } : undefined,
			signal: AbortSignal.timeout(5000),
			cache: 'no-store',
		})
		const sent = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null
		if (res.ok) return { status: res.status, data: sent, error: '' }
		// A fault of the hosting (or of the dev server's proxy, with the API not running) is not a refusal
		const error = res.status >= 500 ? 'server' : typeof sent?.error === 'string' ? sent.error : 'error'
		return { status: res.status, data: null, error }
	} catch {
		return NO_ANSWER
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

/** Keep `who` as this browser's player (or forget it, with null). */
function keep(who: Identity | null) {
	try {
		if (who) localStorage.setItem(STORE_KEY, JSON.stringify({ id: who.id, token: who.token }))
		else localStorage.removeItem(STORE_KEY)
	} catch {
		/* storage blocked: the player lasts for the session */
	}
}

async function signUp(): Promise<Identity | null> {
	const made = (await request<Identity>('POST', 'players')).data
	if (typeof made?.id !== 'string' || typeof made.token !== 'string') return null
	keep(made)
	return made
}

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
	/** The call again as the player this browser is now; a change meant for one account never lands on another. */
	const again = (next: Identity) =>
		method === 'PATCH' && next.id !== who.id ? answer : request<T>(method, path, body, next)
	// Another tab has signed in or out since: this one follows it, or a new guest would take the account's place
	const now = stored()
	if (identity === asked && now && (now.id !== who.id || now.token !== who.token)) {
		identity = Promise.resolve(now)
		return again(now)
	}
	// The hosting does not know this player (its database was made anew): the browser gets a new one, or it would
	// never have a history again. Calls that were refused together share the one new player
	if (identity === asked && !renewed) {
		renewed = true
		identity = signUp()
	}
	if (identity === asked) return answer
	const fresh = await identity
	return fresh ? again(fresh) : NO_ANSWER
}

/** A registered player's account as the API describes it. */
export interface Account {
	/** The name they sign in with, also their page's address (`/player/<name>`); it never changes. */
	name: string
	/** The name in the game: what others see in a battle and on the page. */
	displayName: string
	email: string
	/** Unix time, s. */
	registeredAt: number
	/** When the name in the game may be changed again, Unix s; 0: now. */
	renameAt: number
}

/** A registered player as anyone sees them on their page. */
export interface PlayerCard {
	name: string
	displayName: string
	/** Unix time, s. */
	registeredAt: number
}

/** What an account call came to: the account, or the API's word for a refusal ('' when it did not answer). */
export type AccountAnswer = { account: Account } | { error: string }

const accountOf = (answer: Answer<{ account: Account | null }>): AccountAnswer =>
	answer.data?.account ? { account: answer.data.account } : { error: answer.error }

export const api = {
	/** `host:port` of the ranked server; '' when the hosting names none, null when it did not answer. */
	server: async () => {
		const address = (await request<{ address: string }>('GET', 'server')).data?.address
		return typeof address === 'string' ? address : null
	},
	records: async () => (await asPlayer<{ records: Records }>('GET', 'records')).data?.records ?? null,
	/** A battle in the browser begins: the id it must be reported with; null when refused, OFFLINE with no answer. */
	start: async (vehicle: string, mode: string) => {
		const answer = await asPlayer<{ battle: string }>('POST', 'battles', { vehicle, mode })
		return unanswered(answer) ? OFFLINE : (answer.data?.battle ?? null)
	},
	/**
	 * Report the battle; the player's records with it added. A hosting that does not answer is asked again: the
	 * battle is fought, and one lost request would lose it. A refusal is final (null); OFFLINE: no answer at all,
	 * the battle waits to be reported with the next offline report.
	 */
	end: async (battle: string, facts: BattleFacts) => {
		for (let i = 1; ; i++) {
			const answer = await asPlayer<{ records: Records }>('PUT', `battles/${battle}`, facts)
			if (!unanswered(answer) || i >= END_TRIES)
				return unanswered(answer) ? OFFLINE : (answer.data?.records ?? null)
			await new Promise((done) => setTimeout(done, END_RETRY * 1000))
		}
	},
	/**
	 * Report battles fought while the hosting was out of reach (`client/src/app/offlineBattles.ts`): the player's
	 * records with those it kept; null when it refused the report (it is not sent again), OFFLINE when it did not
	 * answer or is taking another report of the player's (it is sent later).
	 */
	offline: async (battles: object[]) => {
		const answer = await asPlayer<{ records: Records }>('POST', 'battles/offline', { battles })
		if (unanswered(answer) || answer.status === 409) return OFFLINE
		return answer.data?.records ?? null
	},
	/** Proof of who the player is, for the ranked server ('' when the hosting gives none). */
	ticket: async () => (await asPlayer<{ ticket: string }>('POST', 'tickets')).data?.ticket ?? '',
	/** The player's account: null for a guest, undefined when the API did not answer. */
	account: async () => {
		const answer = await asPlayer<{ account: Account | null }>('GET', 'account')
		return answer.data ? answer.data.account : undefined
	},
	/** The guest of this browser registers: the same player, so its battles stay. */
	register: async (name: string, password: string, email: string) =>
		accountOf(await asPlayer<{ account: Account }>('POST', 'account', { name, password, email })),
	/**
	 * Sign in to an account. The browser's guest goes with the request, so its battles become the account's; from
	 * now on this browser is the account's player.
	 */
	signIn: async (name: string, password: string): Promise<AccountAnswer> => {
		const guest = await (identity ?? Promise.resolve(stored()))
		const answer = await request<Identity & { account: Account }>(
			'POST',
			'sessions',
			{ name, password },
			guest ?? undefined,
		)
		const made = answer.data
		if (!made || typeof made.id !== 'string' || typeof made.token !== 'string') return { error: answer.error }
		keep(made)
		identity = Promise.resolve({ id: made.id, token: made.token })
		return { account: made.account }
	},
	/** This browser signs out of the account and plays as a new guest from the next call. */
	signOut: async () => {
		// As the stored player only: a session already ended elsewhere must not make a new guest just to be refused
		const who = await (identity ?? Promise.resolve(stored()))
		if (who) await request('DELETE', 'sessions', undefined, who)
		keep(null)
		identity = null
	},
	/**
	 * Change the account: a new name in the game (no password; once in a while, else `too soon`), a new email or
	 * password (with the password in use, `current`). All of it, or nothing when one part is refused.
	 */
	updateAccount: async (change: { displayName?: string; current?: string; email?: string; password?: string }) =>
		accountOf(await asPlayer<{ account: Account }>('PATCH', 'account', change)),
	/**
	 * A registered player's page, by the name they sign in with (asked as nobody: it is anyone's to see): their card
	 * and records; null when there is no such player, undefined when the API did not answer.
	 */
	player: async (name: string) => {
		const answer = await request<{ player: PlayerCard; records: Records }>(
			'GET',
			`players/${encodeURIComponent(name)}`,
		)
		// No such player, or a name the API will not even look up: not there. No answer, or asked too often: not now
		if (answer.status >= 400 && answer.status < 500 && answer.status !== 429) return null
		return answer.data ?? undefined
	},
}
