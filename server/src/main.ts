import { createServer } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import { OFFLINE_MODES, offered } from '@game/config'
import { cleanBuild, cleanLevel } from '@game/match/progress'
import { readChoice } from '@game/world/choice'
import {
	DEFAULT_PORT,
	PROTOCOL,
	TICK_RATE,
	type ClientMsg,
	type RefusalCode,
	type ServerMsg,
	type ServerStatus,
} from '@game/protocol'
import { Battle } from './battle'
import { playerOf, report, apiOn, flushWithin } from './api'

// The ranked server: one battle at a time, simulated here; browsers send controls and get snapshots.
// `GET /status` tells a garage whether a battle is on. Requirements: docs/online.md.

const PORT = Number(process.env.PORT) || DEFAULT_PORT
const STEP = 1 / TICK_RATE
const profile = process.env.TANKS_PROFILE === '1'
const timings: number[] = []
let bytes = 0
/** s a new connection has to ask for a seat before it is closed. */
const HELLO_TIME = 10
/** s between two checks that every connection is still there; one that has not answered the last check is closed. */
const PING_EVERY = 15
/** ms of every tick spent on a battle the bots play out with nobody in it. */
const FAST_SLICE = 8
/** Connections at once: far more than a battle's people and the garages asking around it. */
const MAX_SOCKETS = 200
/** Messages a connection may send in a second: a browser sends its controls every step and little else. */
const MAX_MESSAGES = TICK_RATE * 4
/**
 * Messages that may come at once: what a browser sent while its network was gone arrives in one burst when it is back,
 * and a silent connection is kept for two checks (`PING_EVERY`).
 */
const MAX_BURST = TICK_RATE * PING_EVERY * 2 + MAX_MESSAGES
/** Bytes that may wait to be sent to one connection: beyond this it is not reading, and is closed. */
const MAX_BUFFERED = 1 << 20
/** s a stopping server gives the hosting to take the results it still holds. */
const STOP_TIME = 10

let battle: Battle | null = null
/** The connections of the people in `battle`. */
const players = new Set<WebSocket>()
/** Connections that answered the last check. */
const awake = new WeakSet<WebSocket>()

const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts)

function status(): ServerStatus {
	return battle
		? { protocol: PROTOCOL, state: 'battle', battle: battle.status() }
		: { protocol: PROTOCOL, state: 'idle' }
}

const http = createServer((req, res) => {
	// Any page may ask: the answer says nothing private
	res.setHeader('Access-Control-Allow-Origin', '*')
	res.setHeader('Cache-Control', 'no-store')
	if (req.url?.split('?')[0] === '/status') {
		res.setHeader('Content-Type', 'application/json')
		res.end(JSON.stringify(status()))
	} else {
		res.statusCode = 404
		res.end()
	}
})

// Not compressed: a snapshot is about a kilobyte, and deflating one for every person on every step would be paid for
// on the thread that steps the battle
const wss = new WebSocketServer({ server: http, maxPayload: 4096, perMessageDeflate: false })

/** The battle is over, by its rules or by a fault: the server is free and its people's connections are closed. */
function endBattle() {
	battle?.release()
	battle = null
	for (const ws of players) ws.close()
	players.clear()
}

wss.on('connection', (ws: WebSocket, req) => {
	const who = req.socket.remoteAddress
	if (wss.clients.size > MAX_SOCKETS) return ws.terminate()
	awake.add(ws)
	ws.on('pong', () => awake.add(ws))
	// A connection is for playing: one that asks for no seat is not kept
	const hello = setTimeout(() => ws.close(), HELLO_TIME * 1000)
	/** The battle and the seat this connection plays in, once it has one. */
	let mine: { battle: Battle; seat: number } | null = null
	const send = (msg: ServerMsg) => {
		if (ws.readyState !== ws.OPEN) return
		// A link that takes nothing in: its snapshots would pile up here for the whole battle. Closed, a bot drives on
		if (ws.bufferedAmount > MAX_BUFFERED) return ws.terminate()
		const data = JSON.stringify(msg)
		if (profile) bytes += Buffer.byteLength(data)
		ws.send(data)
	}
	const refuse = (code: RefusalCode) => {
		send({ t: 'refused', code })
		ws.close()
	}

	const receive = (data: Buffer) => {
		let msg: ClientMsg
		try {
			msg = JSON.parse(data.toString('utf8')) as ClientMsg
		} catch {
			return ws.close()
		}
		// Anything may come from a browser: only an object with a kind is a message
		if (typeof msg !== 'object' || msg === null || typeof msg.t !== 'string') return ws.close()
		// The way there and back, measured by the browser at any time
		if (msg.t === 'ping') return send({ t: 'pong', at: Number(msg.at) || 0 })
		if (mine) {
			if (mine.battle === battle) mine.battle.receive(mine.seat, msg)
			return
		}
		if (msg.t !== 'create' && msg.t !== 'join') return
		if (stopping) return ws.close()
		if (msg.protocol !== PROTOCOL) return refuse('outdated')
		if (typeof msg.tank !== 'string' || !offered(msg.tank)) return refuse('unknownVehicle')
		// The vehicle's tuning is the browser's word (the builds are not the API's yet): cut to what a level allows
		const level = cleanLevel(msg.level)
		const build = cleanBuild(msg.build, level - 1)
		if (msg.t === 'create') {
			if (battle) return refuse('battleRunning')
			const choice = readChoice(msg.choice)
			// A mode without returns is the browser's own: here someone would wait out the battle knocked out
			if (choice.mode !== 'random' && OFFLINE_MODES.includes(choice.mode)) choice.mode = 'random'
			battle = new Battle(msg.tank, choice, build, level)
			log('battle', battle.id, 'created by', who, JSON.stringify(battle.map))
		} else if (!battle) return refuse('battleOver')
		const seat = battle.join(msg.tank, build, send, playerOf(msg.ticket), msg.t === 'create')
		if (typeof seat === 'string') return refuse(seat)
		mine = { battle, seat }
		players.add(ws)
		clearTimeout(hello)
		log('seat', seat, 'taken by', who, `(${battle.humans} in the battle)`)
	}

	/** Messages it may still send: every one is parsed on the thread that steps the battle. */
	let allowed = MAX_BURST
	let since = performance.now()
	ws.on('message', (data: Buffer) => {
		const now = performance.now()
		allowed = Math.min(MAX_BURST, allowed + ((now - since) / 1000) * MAX_MESSAGES)
		since = now
		if (--allowed < 0) return ws.terminate()
		try {
			receive(data)
		} catch (err) {
			// A fault of ours must not take the server down with everyone on it: this connection is closed
			log('message failed:', err)
			ws.close()
			if (battle?.humans === 0) endBattle()
		}
	})

	ws.on('close', () => {
		clearTimeout(hello)
		players.delete(ws)
		if (!battle || mine?.battle !== battle) return
		try {
			// Leaving a battle under way is a loss, reported at once
			const row = battle.leave(mine.seat)
			if (row) report(battle.info, [row])
			log('seat', mine.seat, 'left by', who, `(${battle.humans} in the battle)`)
			if (battle.humans > 0) return
			// Nobody left to play it: the battle is stopped and the server is free again. Unless somebody who left is
			// owed its result: then the bots play it out, as fast as the machine goes
			if (battle.owed) log('battle', battle.id, 'played out by the bots: its result is owed')
			else {
				log('battle', battle.id, 'stopped: everyone left')
				endBattle()
			}
		} catch (err) {
			// As a fault in a step: the battle cannot go on, the server stays up for the next
			log('battle', battle.id, 'failed as seat', mine.seat, 'left:', err)
			endBattle()
		}
	})
	ws.on('error', () => ws.close())
})

/** One step of the battle; a battle that has ended by its rules is reported and the server is free again. */
function step() {
	if (!battle) return
	const start = profile ? performance.now() : 0
	battle.step(STEP)
	if (profile) {
		timings.push(performance.now() - start)
		if (timings.length === TICK_RATE * 5 || battle.over) {
			timings.sort((a, b) => a - b)
			log('profile', {
				ticks: timings.length,
				humans: battle.humans,
				p95ms: timings[Math.ceil(0.95 * timings.length) - 1],
				maxMs: timings.at(-1),
				overBudget: timings.filter((t) => t > STEP * 1000).length,
				bytesPerTick: Math.round(bytes / timings.length),
				heapMiB: Math.round(process.memoryUsage().heapUsed / 1048576),
			})
			timings.length = bytes = 0
		}
	}
	if (!battle.over) return
	// Statistics come only from here: the server's own count, signed on its way to the hosting
	const rows = battle.rows()
	report(battle.info, rows)
	log('battle', battle.id, 'ended:', JSON.stringify(battle.result().outcome), `${rows.length} result(s) to report`)
	endBattle()
}

/** Fixed steps against the wall clock; a stall is not made up for by a burst of more than a few steps. */
let last = performance.now()
let owed = 0
setInterval(
	() => {
		const now = performance.now()
		owed = Math.min(owed + (now - last) / 1000, STEP * 5)
		last = now
		// A battle nobody is in any more (see the connection's `close`) is not played against the clock
		const until = battle?.humans === 0 ? now + FAST_SLICE : 0
		while (owed >= STEP || (battle?.humans === 0 && performance.now() < until)) {
			owed = Math.max(0, owed - STEP)
			try {
				step()
			} catch (err) {
				// A battle that cannot go on is stopped (nothing is recorded for it): the server stays up for the next
				log('battle', battle?.id, 'failed:', err)
				endBattle()
			}
		}
	},
	1000 / TICK_RATE / 2,
)

// A connection that went silent (a lost network, a sleeping machine) never says goodbye: without this its person
// would stay in the battle for good
setInterval(() => {
	for (const ws of wss.clients) {
		if (!awake.has(ws)) {
			ws.terminate()
			continue
		}
		awake.delete(ws)
		ws.ping()
	}
}, PING_EVERY * 1000)

// Stopped from outside (a deploy, the machine going down): no new connections, and the results not yet taken by the
// hosting are tried again for `STOP_TIME` before the process ends (they live only in memory)
let stopping = false
function exitDelivered(code: number) {
	setTimeout(() => process.exit(code), STOP_TIME * 1000).unref()
	void flushWithin(STOP_TIME).finally(() => process.exit(code))
}
function stop(signal: string) {
	if (stopping) return
	stopping = true
	log(signal, 'received: stopping', battle ? `(battle ${battle.id} is dropped)` : '')
	endBattle()
	wss.close()
	http.close()
	exitDelivered(0)
}
process.on('SIGTERM', () => stop('SIGTERM'))
process.on('SIGINT', () => stop('SIGINT'))
// Nothing is expected here (every way into a battle is guarded); if it happens, the reason is in the log, and the
// results still held get the same last tries as on a stop, before the process ends and Docker starts it again
process.on('uncaughtException', (err) => {
	log('uncaught:', err)
	if (stopping) return
	stopping = true
	exitDelivered(1)
})

http.listen(PORT, () =>
	log(
		`ranked server on :${PORT}, protocol ${PROTOCOL}, ${TICK_RATE} steps/s, results ${apiOn ? 'reported' : 'not reported'}`,
	),
)
