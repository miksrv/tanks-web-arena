import { CAPTURE, SIGNALS } from '../config'
import { distXZ } from '../core/math'
import { capturableBy, inZone, type CaptureZone } from '../match/capture'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'
import type { BotBrain } from './bot'
import type { TeamTactics } from './team'

/**
 * The six team signals of the ring menu (Q), in its order clockwise from the top. What each one means depends on what
 * the sender aims at: see `resolve`.
 */
export const SIGNAL_ORDER = ['attack', 'arty', 'yes', 'defend', 'no', 'help'] as const
export type Signal = (typeof SIGNAL_ORDER)[number]

/** What the sender's reticle was on when the menu opened: a tank (or null) and the point on the ground. */
export interface SignalAim {
	tank: Tank | null
	x: number
	z: number
}

/** The meaning a signal takes for its aim. */
export type SignalKind =
	| 'focus' // attack: everyone onto the enemy under the reticle
	| 'capture' // attack: take the circle under the reticle
	| 'move' // attack: drive to that spot
	| 'arty' // the artillery onto the enemy under the reticle
	| 'artyPoint' // the artillery onto whatever shows up by that spot
	| 'help' // come to me
	| 'helpCapture' // I am taking this circle, come and help
	| 'defend' // back to a base of ours
	| 'yes'
	| 'reply' // «Так точно!» (Affirmative) answering a teammate's request
	| 'no'

/** The ring's short label for a meaning; the client puts it into words (`signals.labels`). */
export type SignalLabel =
	| 'arty'
	| 'focus'
	| 'capture'
	| 'move'
	| 'helpCapture'
	| 'help'
	| 'defendBase'
	| 'holdPoint'
	| 'yes'
	| 'coming'
	| 'no'

/**
 * The feed's line for a signal, without the sender's name; the client puts it into words (`signals.say`), naming the
 * target by `on` and the circle by `zone`.
 */
export type SignalSay =
	| 'artyAt'
	| 'artyOn'
	| 'artyOnStuck'
	| 'focus'
	| 'capture'
	| 'move'
	| 'helpCapture'
	| 'help'
	| 'defendBase'
	| 'holdPoint'
	| 'yes'
	| 'no'
	| 'roger'
	| 'coming'
	| 'rogerFocus'
	| 'rogerCapture'
	| 'rogerMove'
	| 'returning'
	| 'rogerAiming'

/** For the sender: why nothing will come of a signal (`signals.notes`), or ''. */
export type SignalNote = '' | 'noBase' | 'noArty'

/** A signal given: what the side's feed, its marks and its bots make of it. */
export interface Sent {
	/** Its number on its side (an answer names the request by it, online too). */
	id: number
	sig: Signal
	kind: SignalKind
	by: Tank
	/** The line for the feed. */
	say: SignalSay
	/** The tank the mark hangs over (the target, or the sender), or null for a mark on the ground. */
	on: Tank | null
	/** The ground mark: a spot or a circle. */
	at: { x: number; z: number } | null
	zone: CaptureZone | null
	/** Game time it was given (an online browser: when it arrived), for the answers' window. */
	sent: number
	/** Game time the mark goes. */
	until: number
	/** Teammates who answered a request (help): their number shows on its mark. */
	answered: Tank[]
	/** The request this one answers. */
	replyTo: Sent | null
	/** For the sender: why nothing will come of it (no artillery on the side), or ''. */
	note: SignalNote
}

interface Meaning {
	kind: SignalKind
	/** The ring's short label. */
	label: SignalLabel
	say: SignalSay
	on: Tank | null
	at: { x: number; z: number } | null
	zone: CaptureZone | null
	replyTo: Sent | null
}

const opened = (z: CaptureZone) => !z.locked
/** A circle of `team` to defend: one fought over, or a base nobody can take («Рубеж»: an enemy in it closes our returns). */
const ourCircle = (z: CaptureZone, team: 0 | 1) => (opened(z) || z.fixed) && z.owner === team
const zoneAt = (w: WorldRefs, x: number, z: number) => w.zones.find((c) => opened(c) && inZone(c, x, z)) ?? null
const isArty = (t: Tank) => t.def.gun.howitzer

/**
 * One side's signals: the players' (from the ring menu) and the bots' own calls, the marks they leave and the bots'
 * answers. Runs wherever the side's bots think (the browser offline, later the ranked server).
 */
export class TeamComms {
	/** The marks standing now, the newest last. */
	marks: Sent[] = []
	/** Game time before which each sender is not heard again. */
	private readonly readyAt = new Map<Tank, number>()
	/** Game time before which no bot of the side calls on its own. */
	private botsQuiet = 0
	/** Circles of ours whose capture by the enemy a bot has called already (once per capture). */
	private readonly called = new Set<CaptureZone>()
	private nextId = 1
	/** Each signal given (the feed, the minimap ping, the sound). */
	onSent: ((s: Sent) => void) | null = null

	constructor(readonly team: 0 | 1) {}

	reset() {
		this.marks = []
		this.readyAt.clear()
		this.botsQuiet = 0
		this.called.clear()
	}

	/** The ring's labels for this aim, by signal (the menu opens on them). */
	labels(by: Tank, aim: SignalAim, w: WorldRefs, time: number): Record<Signal, SignalLabel> {
		const out = {} as Record<Signal, SignalLabel>
		for (const sig of SIGNAL_ORDER) out[sig] = this.resolve(sig, by, aim, w, time).label
		return out
	}

	/** A player's signal (or a bot's call): null when the sender is still on its cooldown. */
	send(
		sig: Signal,
		by: Tank,
		aim: SignalAim,
		w: WorldRefs,
		tac: TeamTactics,
		bots: readonly BotBrain[],
		time: number,
	) {
		if (!by.alive || time < (this.readyAt.get(by) ?? 0)) return null
		this.readyAt.set(by, time + SIGNALS.cooldown)
		const s = this.post(sig, by, this.resolve(sig, by, aim, w, time), time)
		this.react(s, w, tac, bots, time)
		return s
	}

	/** Per step: old marks go, and the side's bots may call on their own. */
	update(w: WorldRefs, tac: TeamTactics, bots: readonly BotBrain[], time: number) {
		this.age(time)
		for (const z of this.called) if (!this.underAttack(w, z)) this.called.delete(z)
		if (time >= this.botsQuiet) this.botCalls(w, tac, bots, time)
	}

	/**
	 * Old marks go, and those over a knocked-out tank (a sender's own mark with it; a target or a spot it marked stays,
	 * as the call does for the bots).
	 */
	age(time: number) {
		if (this.marks.some((m) => m.until <= time || (m.on && !m.on.alive)))
			this.marks = this.marks.filter((m) => m.until > time && (!m.on || m.on.alive))
	}

	/**
	 * A signal of this side given elsewhere (online: on the server): its mark stands here as if given here, and it is
	 * shown, but nothing else comes of it.
	 */
	adopt(s: Sent) {
		this.place(s)
	}

	/** The mark with this number, while it stands. */
	byId(id: number): Sent | null {
		return this.marks.find((m) => m.id === id) ?? null
	}

	/** The newest mark over `t`, or null. */
	markOver(t: Tank): Sent | null {
		for (let i = this.marks.length - 1; i >= 0; i--) if (this.marks[i].on === t) return this.marks[i]
		return null
	}

	// ---------------------------------------------------------------- meaning

	/** What `sig` means from `by` aiming at `aim`. */
	private resolve(sig: Signal, by: Tank, aim: SignalAim, w: WorldRefs, time: number): Meaning {
		const m: Meaning = { kind: 'yes', label: 'yes', say: 'yes', on: null, at: null, zone: null, replyTo: null }
		const foe = aim.tank?.alive && aim.tank.team !== this.team ? aim.tank : null
		const spot = { x: aim.x, z: aim.z }
		switch (sig) {
			case 'attack':
				return this.attackMeaning(m, foe, zoneAt(w, aim.x, aim.z), spot)
			case 'arty':
				if (!foe) return { ...m, kind: 'artyPoint', label: 'arty', say: 'artyAt', at: spot }
				return { ...m, kind: 'arty', label: 'arty', say: foe.tracked > 0 ? 'artyOnStuck' : 'artyOn', on: foe }
			case 'help':
				return this.helpMeaning(m, by, w)
			case 'defend':
				return this.defendMeaning(m, by, zoneAt(w, aim.x, aim.z), w)
			case 'yes':
				return this.yesMeaning(m, by, time)
			case 'no':
				return { ...m, kind: 'no', label: 'no', say: 'no', on: by }
		}
	}

	private attackMeaning(m: Meaning, foe: Tank | null, zone: CaptureZone | null, spot: { x: number; z: number }) {
		if (foe) return { ...m, kind: 'focus' as const, label: 'focus' as const, say: 'focus' as const, on: foe }
		if (zone && capturableBy(zone, this.team))
			return {
				...m,
				kind: 'capture' as const,
				label: 'capture' as const,
				say: 'capture' as const,
				zone,
				at: zone,
			}
		return { ...m, kind: 'move' as const, label: 'move' as const, say: 'move' as const, at: spot }
	}

	private helpMeaning(m: Meaning, by: Tank, w: WorldRefs): Meaning {
		const here = zoneAt(w, by.pos.x, by.pos.z)
		if (here && capturableBy(here, this.team))
			return { ...m, kind: 'helpCapture', label: 'helpCapture', say: 'helpCapture', on: by, zone: here }
		return { ...m, kind: 'help', label: 'help', say: 'help', on: by }
	}

	private defendMeaning(m: Meaning, by: Tank, zone: CaptureZone | null, w: WorldRefs): Meaning {
		const held = zone?.owner === this.team ? zone : null
		const base = held ?? this.baseToDefend(w, by)
		if (!base) return { ...m, kind: 'defend', label: 'defendBase', say: 'defendBase', on: by }
		const label = held ? 'holdPoint' : 'defendBase'
		const say = base.point ? 'holdPoint' : 'defendBase'
		return { ...m, kind: 'defend', label, say, zone: base, at: base }
	}

	private yesMeaning(m: Meaning, by: Tank, time: number): Meaning {
		const req = this.openRequest(by, time)
		if (!req) return { ...m, kind: 'yes', label: 'yes', say: 'yes', on: by }
		const help = req.kind === 'help' || req.kind === 'helpCapture'
		return {
			...m,
			kind: 'reply',
			label: help ? 'coming' : 'yes',
			say: help ? 'coming' : 'roger',
			on: by,
			replyTo: req,
		}
	}

	/** The base a «defend» means: ours the enemy is taking (the nearest), then our own, then any we hold or the neutral one. */
	private baseToDefend(w: WorldRefs, by: Tank): CaptureZone | null {
		const ours = w.zones.filter((z) => ourCircle(z, this.team))
		const taken = ours
			.filter((z) => z.capturing === 1 - this.team)
			.sort((a, b) => distXZ(a, by.pos) - distXZ(b, by.pos))
		return (
			taken[0] ?? ours.find((z) => z.home === this.team) ?? ours[0] ?? w.zones.find((z) => z.owner === -1) ?? null
		)
	}

	/** A teammate's recent request `by` could answer, the newest. */
	private openRequest(by: Tank, time: number): Sent | null {
		for (let i = this.marks.length - 1; i >= 0; i--) {
			const m = this.marks[i]
			if (m.by === by || m.kind === 'yes' || m.kind === 'reply' || m.kind === 'no') continue
			if (time - m.sent <= SIGNALS.replyWindow) return m
		}
		return null
	}

	private post(sig: Signal, by: Tank, m: Meaning, time: number): Sent {
		const until = time + SIGNALS.markTime[sig]
		const s: Sent = { ...m, id: this.nextId++, sig, by, sent: time, until, answered: [], note: '' }
		if (s.replyTo && !s.replyTo.answered.includes(by)) s.replyTo.answered.push(by)
		this.place(s)
		return s
	}

	private place(s: Sent) {
		// One mark per tank: a new one over the same tank (or from the same sender over itself) takes the old one's place
		this.marks = this.marks.filter((o) => !(s.on && o.on === s.on))
		this.marks.push(s)
		this.onSent?.(s)
	}

	/** A bot answers `req` in the feed, with its own mark: «Так точно!» (Affirmative) and the words for it. */
	private reply(bot: Tank, req: Sent, say: SignalSay, time: number) {
		const m: Meaning = { kind: 'reply', label: 'yes', say, on: bot, at: null, zone: null, replyTo: req }
		this.post('yes', bot, m, time)
	}

	// ---------------------------------------------------------------- the bots' answers

	private react(s: Sent, w: WorldRefs, tac: TeamTactics, bots: readonly BotBrain[], time: number) {
		const human = s.by.isPlayer
		/** The nearest bots that can go (not artillery, not the sender), by distance to `p`. */
		// A bot's call reaches only the bots nearby that are not in a fight; a person's, the nearest whatever they do
		const near = (p: { x: number; z: number }, n: number) =>
			bots
				.filter((b) => b.tank.alive && b.tank !== s.by && !isArty(b.tank))
				.filter((b) => human || (b.mode !== 'engage' && b.dist(p) < SIGNALS.bots.helpRange))
				.sort((a, b) => a.dist(p) - b.dist(p))
				.slice(0, n)
		const answer = (list: BotBrain[], say: SignalSay) => {
			if (list.length && human) this.reply(list[0].tank, s, say, time)
		}
		const hold = SIGNALS.orderHold
		switch (s.kind) {
			case 'focus': {
				const t = s.on
				if (!t) break
				tac.focusOn(t, time + SIGNALS.focusTime)
				answer(near(t.pos, 1), 'rogerFocus')
				break
			}
			case 'capture':
			case 'helpCapture': {
				const z = s.zone
				if (!z) break
				const list = near(z, s.kind === 'capture' ? 3 : human ? 2 : 1)
				for (const b of list) {
					b.occupy(w, z)
					b.holdOrder(time, hold)
					s.answered.push(b.tank)
				}
				answer(list, s.kind === 'capture' ? 'rogerCapture' : 'coming')
				break
			}
			case 'move': {
				const at = s.at
				if (!at) break
				const list = near(at, 3)
				for (const b of list) b.order(w, at, time, hold)
				answer(list, 'rogerMove')
				break
			}
			case 'arty':
			case 'artyPoint':
				this.callArtillery(s, w, tac, bots, time)
				break
			case 'help': {
				const list = near(s.by.pos, human ? 2 : 1)
				for (const b of list) {
					b.order(w, { x: s.by.pos.x, z: s.by.pos.z }, time, hold)
					s.answered.push(b.tank)
				}
				answer(list, 'coming')
				break
			}
			case 'defend': {
				// A bot's call only tells the side: its tactics already send the defenders
				const z = s.zone
				if (!z && human) s.note = 'noBase'
				if (!z || !human) break
				const list = near(z, 2)
				for (const b of list) {
					tac.defenders.add(b.tank)
					b.defend(w, z)
					b.holdOrder(time, hold)
				}
				answer(list, 'returning')
				break
			}
			default:
		}
	}

	/** «Арта, сюда!»: the side's guns put the mark first; its sender hears if there are none. */
	private callArtillery(s: Sent, w: WorldRefs, tac: TeamTactics, bots: readonly BotBrain[], time: number) {
		const at = s.on ? { x: s.on.pos.x, z: s.on.pos.z } : (s.at ?? s.by.pos)
		tac.artyOn(s.on, at, s.until)
		// The guns' damage to the marked tank, while the call holds, is the sender's support
		if (s.on) s.on.support.mark(s.by, s.until - time)
		const guns = bots.filter((b) => b.tank.alive && isArty(b.tank) && b.tank !== s.by)
		for (const b of guns) b.retargetNow()
		const anyGun = w.tanks.some((t) => t.alive && t.team === this.team && isArty(t) && t !== s.by)
		if (!anyGun) s.note = 'noArty'
		else if (guns.length && s.by.isPlayer) this.reply(guns[0].tank, s, 'rogerAiming', time)
	}

	// ---------------------------------------------------------------- the bots' own calls

	/**
	 * At most one call per step, and the side's bots fall quiet for a while after it. In order: the artillery onto an
	 * enemy that will sit on a broken track a long while (its repair kit is spent), the defence of a base of ours the
	 * enemy has started on, help for a lone capturer or for a bot badly hurt under fire.
	 */
	private botCalls(w: WorldRefs, tac: TeamTactics, bots: readonly BotBrain[], time: number) {
		const ready = bots.filter((b) => b.tank.alive && time >= (this.readyAt.get(b.tank) ?? 0))
		if (!ready.length) return
		const c = this.artyCall(w, tac, ready, time) ?? this.defendCall(w, ready) ?? this.helpCall(w, ready, time)
		if (!c) return
		const { cooldown, helpCooldown } = SIGNALS.bots
		this.readyAt.set(c.bot.tank, time + (c.sig === 'help' ? helpCooldown : cooldown))
		this.botsQuiet = time + SIGNALS.bots.gap
		const s = this.post(c.sig, c.bot.tank, this.resolve(c.sig, c.bot.tank, c.aim, w, time), time)
		// A sitting duck is worth the guns' time only while it sits: the call ends with the repair
		if (s.kind === 'arty' && s.on) s.until = Math.min(s.until, time + s.on.tracked)
		this.react(s, w, tac, bots, time)
	}

	/**
	 * A bot's target sits on a broken track with no repair kit left: the artillery, if the side has one (a few such
	 * calls at once, one per target).
	 */
	private artyCall(w: WorldRefs, tac: TeamTactics, ready: readonly BotBrain[], time: number): BotCall | null {
		const calls = tac.artyCalls(time)
		if (calls.length >= SIGNALS.artyCalls) return null
		if (!w.tanks.some((t) => t.alive && t.team === this.team && isArty(t))) return null
		for (const bot of ready) {
			const t = bot.target
			if (!t?.alive || isArty(bot.tank) || t.repairKit || t.tracked < SIGNALS.bots.artyTracked) continue
			if (calls.some((a) => a.tank === t)) continue
			if (Spotting.visibleTo(this.team, t, time)) return { bot, sig: 'arty', aim: aimAt(t) }
		}
		return null
	}

	/** A circle of ours being taken, or (a base nobody can take) with an enemy standing in it: it closes our returns. */
	private underAttack(w: WorldRefs, z: CaptureZone): boolean {
		if (z.capturing === 1 - this.team && z.points > 0) return true
		return z.fixed && w.tanks.some((t) => t.alive && t.team !== this.team && inZone(z, t.pos.x, t.pos.z))
	}

	/** The enemy has started on a circle of ours: the nearest bot calls it, once per capture. */
	private defendCall(w: WorldRefs, ready: readonly BotBrain[]): BotCall | null {
		for (const z of w.zones) {
			if (!ourCircle(z, this.team) || this.called.has(z)) continue
			if (!this.underAttack(w, z)) continue
			this.called.add(z)
			const bot = ready.slice().sort((a, c) => a.dist(z) - c.dist(z))[0]
			return { bot, sig: 'defend', aim: { tank: null, x: z.x, z: z.z } }
		}
		return null
	}

	/** A lone capturer well into the capture, or a bot badly hurt with an enemy in sight nearby. */
	private helpCall(w: WorldRefs, ready: readonly BotBrain[], time: number): BotCall | null {
		const cfg = SIGNALS.bots
		const mate = (me: Tank, t: Tank) => t !== me && t.alive && t.team === this.team
		for (const bot of ready) {
			const me = bot.tank
			if (this.markOver(me) || isArty(me)) continue
			const z = bot.capturing ? zoneAt(w, me.pos.x, me.pos.z) : null
			const lone =
				z?.capturing === this.team &&
				z.points >= cfg.helpCapture * CAPTURE.points &&
				!w.tanks.some((t) => mate(me, t) && inZone(z, t.pos.x, t.pos.z))
			const pressed =
				me.hpFrac < cfg.helpHp &&
				w.tanks.some(
					(t) =>
						t.alive &&
						t.team !== this.team &&
						distXZ(t.pos, me.pos) < cfg.helpNear &&
						Spotting.visibleTo(this.team, t, time),
				)
			if (lone || pressed) return { bot, sig: 'help', aim: aimAt(me) }
		}
		return null
	}
}

/** A bot's own call: who, which signal, and at what. */
interface BotCall {
	bot: BotBrain
	sig: Signal
	aim: SignalAim
}

const aimAt = (t: Tank): SignalAim => ({ tank: t, x: t.pos.x, z: t.pos.z })
