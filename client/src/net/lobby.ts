import type { Garage } from '../hud/garage'
import { t } from '../i18n'
import { api } from './api'
import { connect, fetchStatus, hostPort, serverAddress, type Link } from './link'
import { ONLINE, PROTOCOL, type ServerStatus } from '@game/protocol'

/**
 * The garage's side of the ranked server: asks for its state while the garage is open (the garage shows it), and
 * asks for a seat when the player starts a battle there or joins the one running.
 */
export class Lobby {
	/** `host:port` of the server (null: the game plays local battles only): the hosting names it. */
	private address: string | null = null
	/** How long the server takes to answer, ms (smoothed); null while it does not. */
	private ping: number | null = null
	/** The server's last known state (null: none, or out of reach). */
	private status: ServerStatus | null = null
	connecting = false
	/** The battle on the server has ended while the garage was open (a result owed to this player may be in). */
	onFree: (() => void) | null = null
	/** Questions about the state left unanswered in a row. */
	private missed = 0
	/** Questions to the hosting about where the server is left unanswered in a row. */
	private unfound = 0

	/** `inGarage`: the garage is on screen (nothing is asked during a battle). */
	constructor(
		private readonly garage: Garage,
		private readonly inGarage: () => boolean,
	) {
		void this.find()
	}

	/** The hosting says where the server is; the `?server=` test parameter and the build's `VITE_SERVER` go before it. */
	private async find() {
		// Only a garage on screen needs to know: a battle, or a tab nobody looks at, asks nothing
		// What the hosting says is held to the same form: a host and a port, nothing else (none: '')
		const hosted = async () => {
			const said = await api.server()
			return said === null ? null : (hostPort(said) ?? '')
		}
		const named = this.idle() ? null : (serverAddress() ?? (await hosted()))
		if (named) {
			this.address = named
			return void this.watch(named)
		}
		// No answer (the hosting was slow, or the page was busy building the world): asked again soon, a few times.
		// A hosting that names no server, or stays silent, is asked rarely: every open page would knock on it for good
		if (named === null && !this.idle()) this.unfound++
		const soon = named === null && this.unfound < ONLINE.findTries
		// Nothing to wait for any more: the garage stops showing a check under way
		if (!soon && !this.idle()) this.garage.setServer(null)
		setTimeout(() => void this.find(), (soon ? ONLINE.findEvery : ONLINE.findIdle) * 1000)
	}

	/** Nobody is looking at the garage. */
	private idle(): boolean {
		return !this.inGarage() || document.hidden
	}

	/** What the garage's network button does now: start a battle on the free server, or join the one running. */
	get action(): 'create' | 'join' {
		return this.status?.state === 'battle' ? 'join' : 'create'
	}

	private async watch(address: string) {
		if (!this.idle() && !this.connecting) {
			const got = await fetchStatus(address)
			const status = got?.status ?? null
			const mismatch = got && 'mismatch' in got ? got.mismatch : null
			// One missed answer (a busy moment) does not take the button away: two in a row do (a server of another
			// version, at once)
			this.missed = status ? 0 : this.missed + 1
			if (this.status?.state === 'battle' && status?.state === 'idle') this.onFree?.()
			if (status || mismatch || this.missed > 1) this.status = status
			if (got?.status)
				this.ping = this.ping === null ? got.ms : this.ping + (got.ms - this.ping) * ONLINE.pingBlend
			if (!this.status) this.ping = null
			if (!this.connecting) this.garage.setServer(this.status, this.ping, mismatch)
		}
		setTimeout(() => void this.watch(address), ONLINE.statusEvery * 1000)
	}

	/** Start a battle on the server or come into the one running; null (and a note in the garage) if it says no. */
	async enter(): Promise<Link | null> {
		if (!this.address || this.connecting) return null
		const kind = this.action
		this.connecting = true
		const { tankId: tank, choice, tuning } = this.garage
		this.garage.serverNote(t('garage.server.connecting'))
		try {
			// Who the player is, by the hosting's word: the server records the battle for them
			// The vehicle's build and its level go with it: the server plays it so and levels the bots around it
			const [build, level] = [tuning.build(tank), tuning.battleLevel(tank)]
			const ask = { protocol: PROTOCOL, tank, build, level, ticket: await api.ticket() }
			return await connect(
				this.address,
				kind === 'create' ? { t: 'create', choice, ...ask } : { t: 'join', ...ask },
			)
		} catch (err) {
			// The state stays as last known (the button shows it still); the next question brings the new one
			this.garage.serverNote(err instanceof Error ? err.message : t('garage.server.noAnswer'), true)
			return null
		} finally {
			this.connecting = false
		}
	}
}
