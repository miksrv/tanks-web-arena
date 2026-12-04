import { DEFAULT_PORT, PROTOCOL, type ClientMsg, type ServerMsg, type ServerStatus } from '@game/protocol'

// Finding the ranked server and talking to it. Its address comes from the hosting (`api.server`, docs/online.md);
// the `?server=host:port` URL parameter, or `VITE_SERVER` of the build, names another one.

/** `host:port` of the ranked server, or null when the game has none to ask. */
export function serverAddress(search = location.search): string | null {
	const asked = new URLSearchParams(search).get('server') ?? (import.meta.env.VITE_SERVER as string | undefined)
	if (!asked || !/^[\w.-]+(:\d+)?$/.test(asked)) return null
	return asked.includes(':') ? asked : `${asked}:${DEFAULT_PORT}`
}

/** A page served over https may only talk to a server with a certificate. */
const secure = () => location.protocol === 'https:'

/** The server's state for the garage; null when it does not answer (or speaks another version). */
export async function fetchStatus(address: string): Promise<ServerStatus | null> {
	try {
		const res = await fetch(`${secure() ? 'https' : 'http'}://${address}/status`, {
			signal: AbortSignal.timeout(4000),
			cache: 'no-store',
		})
		const status = (await res.json()) as ServerStatus
		return status.protocol === PROTOCOL ? status : null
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
		ws.onopen = () => ws.send(JSON.stringify(request))
		ws.onmessage = (e) => {
			let msg: ServerMsg
			try {
				msg = JSON.parse(e.data as string) as ServerMsg
			} catch {
				return // not the server's: nothing to act on
			}
			if (link) return link.onMessage?.(msg)
			if (msg.t === 'refused') return reject(new Error(msg.text))
			if (msg.t !== 'welcome') return
			clearTimeout(timer)
			link = {
				welcome: msg,
				send: (m) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m)),
				close: () => {
					closed = true
					ws.close()
				},
				onMessage: null,
				onLost: null,
			}
			resolve(link)
		}
		ws.onclose = () => {
			clearTimeout(timer)
			if (!link) reject(new Error('Сервер не отвечает'))
			else if (!closed) link.onLost?.()
		}
	})
}
