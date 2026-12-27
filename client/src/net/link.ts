import {
	DEFAULT_PORT,
	ONLINE,
	PROTOCOL,
	type ClientMsg,
	type RefusalCode,
	type ServerMsg,
	type ServerStatus,
	type Mismatch,
} from '@game/protocol'
import { traffic } from '../render/profile'
import { t } from '../i18n'
import { refusalText } from '../i18n/names'

// Finding the ranked server and talking to it. Its address comes from the hosting (`api.server`, docs/online.md);
// the `?server=host:port` URL parameter, or `VITE_SERVER` of the build, names another one.

/** `host:port` of the ranked server, or null when the game has none to ask. */
export function serverAddress(search = location.search): string | null {
	return hostPort(new URLSearchParams(search).get('server') ?? (import.meta.env.VITE_SERVER as string | undefined))
}

/** `host:port` from a host with or without its port (the default one); null for anything else. */
export function hostPort(asked: string | null | undefined): string | null {
	if (!asked || !/^[\w.-]+(:\d+)?$/.test(asked)) return null
	return asked.includes(':') ? asked : `${asked}:${DEFAULT_PORT}`
}

/** A page served over https may only talk to a server with a certificate. */
const secure = () => location.protocol === 'https:'

/**
 * The server's state for the garage and how long the answer took, ms (about the way there and back: the connection
 * is kept between questions); null when it does not answer. A server of another version answers no state, but why.
 */
export async function fetchStatus(
	address: string,
): Promise<{ status: ServerStatus; ms: number } | { status: null; mismatch: Mismatch } | null> {
	try {
		const asked = performance.now()
		const res = await fetch(`${secure() ? 'https' : 'http'}://${address}/status`, {
			signal: AbortSignal.timeout(4000),
			cache: 'no-store',
		})
		const ms = performance.now() - asked
		const status = (await res.json()) as ServerStatus
		if (status.protocol === PROTOCOL) return { status, ms }
		return { status: null, mismatch: status.protocol > PROTOCOL ? 'reload' : 'updating' }
	} catch {
		return null
	}
}

export type Welcome = Extract<ServerMsg, { t: 'welcome' }>

/** An open connection to a battle the server has let the player into. */
export interface Link {
	welcome: Welcome
	send(msg: ClientMsg): void
	close(): void
	/** Everything after the welcome. */
	onMessage: ((msg: ServerMsg) => void) | null
	/** The connection is gone (not after `close`). */
	onLost: (() => void) | null
	/** The way to the server and back, ms (smoothed); null until the first answer. */
	ping: number | null
}

/**
 * Ask the server for a seat: `request` starts a battle or joins the one in progress. Resolves once the server has
 * let the player in; rejects with a text for the player when it has not.
 */
export function connect(address: string, request: Extract<ClientMsg, { t: 'create' | 'join' }>): Promise<Link> {
	return new Promise((resolve, reject) => {
		const ws = new WebSocket(`${secure() ? 'wss' : 'ws'}://${address}`)
		let link: Link | null = null
		let closed = false
		const timer = setTimeout(() => ws.close(), 5000)
		const send = (msg: ClientMsg) => {
			const data = JSON.stringify(msg)
			ws.send(data)
			if (traffic) traffic.sent += traffic.encoder.encode(data).length
		}
		ws.onopen = () => send(request)
		ws.onmessage = (e) => {
			if (traffic) traffic.received += traffic.encoder.encode(e.data as string).length
			let msg: ServerMsg
			try {
				msg = JSON.parse(e.data as string) as ServerMsg
			} catch {
				return // not the server's: nothing to act on
			}
			if (link && msg.t === 'pong') {
				const trip = performance.now() - msg.at
				link.ping = link.ping === null ? trip : link.ping + (trip - link.ping) * ONLINE.pingBlend
				return
			}
			if (link) return link.onMessage?.(msg)
			if (msg.t === 'refused') {
				// A server of an older protocol (updated between its status and this call) sends no code
				const code = msg.code as RefusalCode | undefined
				return reject(new Error(code ? refusalText(code) : refusalText('outdated')))
			}
			if (msg.t !== 'welcome') return
			clearTimeout(timer)
			const pinger = setInterval(() => link?.send({ t: 'ping', at: performance.now() }), ONLINE.pingEvery * 1000)
			ws.addEventListener('close', () => clearInterval(pinger))
			link = {
				welcome: msg,
				send: (m) => ws.readyState === WebSocket.OPEN && send(m),
				close: () => {
					closed = true
					ws.close()
				},
				onMessage: null,
				onLost: null,
				ping: null,
			}
			link.send({ t: 'ping', at: performance.now() })
			resolve(link)
		}
		ws.onclose = () => {
			clearTimeout(timer)
			if (!link) reject(new Error(t('garage.server.noAnswer')))
			else if (!closed) link.onLost?.()
		}
	})
}
