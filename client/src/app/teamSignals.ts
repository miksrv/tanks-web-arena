import { SIGNAL_ORDER, TeamComms, type Sent, type Signal, type SignalAim } from '@game/ai/comms'
import type { BotBrain } from '@game/ai/bot'
import type { TeamTactics } from '@game/ai/team'
import type { Audio } from '../fx/audio'
import type { Hud } from '../hud'
import type { Tank, WorldRefs } from '@game/tank/tank'
import type { Capture, CaptureZone } from '@game/match/capture'
import type { SignalEvent } from '@game/protocol'
import { escape } from '../hud/dom'
import { t } from '../i18n'
import { signalLabel, signalNote, signalText, tankName } from '../i18n/names'
import { COLOR, takenText, threatText } from './messages'

/** The player's side: who sends the signal and who answers it. */
export interface Squad {
	player: Tank
	world: WorldRefs
	tactics: TeamTactics
	bots: readonly BotBrain[]
}

/** The minimap ping's colour by what a signal is about. */
function pingColor(s: Sent): string {
	if (s.kind === 'focus' || s.kind === 'arty' || s.kind === 'artyPoint') return COLOR.bad
	if (s.sig === 'defend') return COLOR.good
	if (s.sig === 'attack') return COLOR.warn
	return COLOR.info
}

/**
 * Team signals in the browser's battle with bots: both sides' signals (`TeamComms`: the rules, the bots' answers and
 * their own calls), and what the player sees of their own side's: the feed, the minimap ping, a click on the radio, the
 * marks over tanks and on the ground (`hud.signalMarks`). Also the warning when the enemy starts to take a base.
 */
export class TeamSignals {
	private readonly comms = [new TeamComms(0), new TeamComms(1)] as const
	/** Who was taking each base circle last frame. */
	private capturing: (0 | 1 | null)[] = []
	private player: Tank | null = null

	constructor(
		private readonly hud: Hud,
		private readonly audio: Audio,
	) {}

	/** The player's vehicle now (another object once they are back in the battle). */
	follow(player: Tank) {
		this.player = player
	}

	/**
	 * A new battle: the player is told when they knock points off a capture, and (`callTaken`) when a circle changes
	 * hands (a breakthrough calls its sectors out itself, with the time they add).
	 */
	reset(capture: Capture, player: Tank, callTaken = true) {
		this.player = player
		this.capturing = []
		for (const c of this.comms) {
			c.reset()
			c.onSent = c.team === player.team ? (s) => this.show(s) : null
		}
		this.hud.signalMarks.comms = this.comms[player.team]
		capture.onReset = (_z, by, pts) => {
			if (by === this.player) this.hud.log(t('battle.captureReset', { points: Math.round(pts) }), COLOR.good)
		}
		// A frontline: every point that changes hands is called out
		capture.onTaken = (z, by) => {
			const text = takenText(z, by, player.team)
			if (!callTaken) return
			this.hud.announce(`<b>${text}</b>`)
			this.hud.log(text, by === player.team ? COLOR.good : COLOR.bad)
			this.hud.ping(z.x, z.z, by === 0 ? COLOR.bad : COLOR.info)
		}
	}

	/** The ring's labels for what the player aims at. */
	labels(aim: SignalAim, player: Tank, world: WorldRefs, time: number): Record<Signal, string> {
		const codes = this.comms[player.team].labels(player, aim, world, time)
		return Object.fromEntries(SIGNAL_ORDER.map((sig) => [sig, signalLabel(codes[sig])])) as Record<Signal, string>
	}

	/** The player's signal from the ring. */
	send(sig: Signal, aim: SignalAim, squad: Squad, time: number) {
		const { player: p, world, tactics, bots } = squad
		const s = this.comms[p.team].send(sig, p, aim, world, tactics, bots, time)
		if (s?.note) this.hud.log(signalNote(s.note), COLOR.warn)
	}

	/**
	 * Online: a signal of the player's side, from the server. Its mark stands here as the server's does, with the
	 * clock of this browser (`time`); an answer brings its request's count of answers up to date.
	 */
	receive(ev: SignalEvent, tanks: readonly Tank[], zones: readonly CaptureZone[], time: number) {
		const p = this.player
		const by = tanks[ev.by]
		if (!p || !by) return
		const c = this.comms[p.team]
		const seats = (list: readonly number[]) => list.map((i) => tanks[i]).filter((t) => !!t)
		const replyTo = ev.re >= 0 ? c.byId(ev.re) : null
		if (replyTo) replyTo.answered = seats(ev.reAns)
		const at = ev.at ? { x: ev.at[0], z: ev.at[1] } : null
		c.adopt({
			id: ev.id,
			sig: ev.sig,
			kind: ev.kind,
			by,
			say: ev.say,
			on: tanks[ev.on] ?? null,
			at,
			zone: zones[ev.zone] ?? null,
			sent: time,
			until: time + ev.life,
			answered: seats(ev.ans),
			replyTo,
			note: '',
		})
		if (ev.note && by === p) this.hud.log(signalNote(ev.note), COLOR.warn)
	}

	/** Online, per frame, and between battles: the marks age (nobody gives or answers a signal here). */
	age(time: number) {
		if (this.player) this.comms[this.player.team].age(time)
	}

	/** Per step of the battle: both sides' marks age, their bots may call. */
	update(world: WorldRefs, tactics: readonly TeamTactics[], bots: readonly (readonly BotBrain[])[], time: number) {
		for (const tac of tactics) this.comms[tac.team].update(world, tac, bots[tac.team], time)
	}

	/** A signal of the player's side: a line in the feed, a ping on the minimap, the radio opening. */
	private show(s: Sent) {
		const who = s.by === this.player ? t('game.names.you') : escape(tankName(s.by.name))
		this.hud.announce(`<b>${who}</b>: ${signalText(s)}`)
		const p = s.on ?? null
		const at = p ? p.pos : s.at
		if (at && s.kind !== 'reply' && s.kind !== 'yes' && s.kind !== 'no') this.hud.ping(at.x, at.z, pingColor(s))
		this.audio.radio()
	}

	/** The enemy has started to take our base (or the neutral one): a warning in the log. */
	watchCapture(player: Tank, zones: readonly CaptureZone[]) {
		const team = player.team
		zones.forEach((z, i) => {
			const was = this.capturing[i] ?? null
			this.capturing[i] = z.capturing
			if (z.capturing === null || z.capturing === was || z.capturing === team || z.owner === 1 - team) return
			this.hud.log(threatText(z, team), COLOR.bad)
		})
	}
}
