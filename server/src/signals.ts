import type { BotBrain } from '@game/ai/bot'
import { SIGNAL_ORDER, TeamComms, type Sent } from '@game/ai/comms'
import type { TeamTactics } from '@game/ai/team'
import { WORLD_HALF } from '@game/config'
import { Spotting } from '@game/match/spotting'
import type { ClientMsg, SignalEvent } from '@game/protocol'
import type { Tank, WorldRefs } from '@game/tank/tank'
import { finite, signalEvent } from './snap'

/** One battle's team signals: both sides' (`TeamComms`), the people's from the ring and the bots' own calls. */
export class BattleSignals {
	private readonly comms = [new TeamComms(0), new TeamComms(1)] as const
	/** Signals given since the last snapshot. */
	private given: Sent[] = []

	/** Wire IDs refer to the full seat list, including replaced vehicles. */
	constructor(private readonly seats: readonly Tank[]) {
		for (const c of this.comms) c.onSent = (s) => this.given.push(s)
	}

	/** Per step of the battle: the marks age, the bots may call. */
	update(w: WorldRefs, tactics: readonly TeamTactics[], bots: readonly (readonly BotBrain[])[], time: number) {
		for (const tac of tactics) this.comms[tac.team].update(w, tac, bots[tac.team], time)
	}

	/** A person's signal from `t`: what they aimed at is taken only if their side sees it. */
	receive(
		t: Tank,
		msg: Extract<ClientMsg, { t: 'signal' }>,
		w: WorldRefs,
		tac: TeamTactics,
		bots: BotBrain[],
		time: number,
	) {
		if (!SIGNAL_ORDER.includes(msg.sig)) return
		const aimed = finite(msg.tank) && msg.tank >= 0 ? this.seats[msg.tank] : undefined
		const tank = aimed?.alive && Spotting.visibleTo(t.team, aimed, time) ? aimed : null
		// A signal's spot is on the map: bots are sent there
		const near = (v: unknown) => finite(v) && Math.abs(v) <= WORLD_HALF
		const at = near(msg.x) && near(msg.z) ? { x: msg.x, z: msg.z } : (tank ?? t).pos
		const mates = bots.filter((b) => b.tank.team === t.team)
		this.comms[t.team].send(msg.sig, t, { tank, x: at.x, z: at.z }, w, tac, mates, time)
	}

	/** The signals given since the last call, as each side is told them (only its own, its bots' answers counted). */
	take(w: WorldRefs, time: number): [SignalEvent[], SignalEvent[]] {
		const out: [SignalEvent[], SignalEvent[]] = [[], []]
		for (const s of this.given) out[s.by.team].push(signalEvent(s, this.seats, w.zones, time))
		this.given = []
		return out
	}
}
