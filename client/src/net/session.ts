import * as THREE from 'three'
import type { Shells } from '@game/combat/shells'
import { AMMO, CREW_ROLES, HULL_ROCK, MATCH, TANKS, weatherSight, type AmmoId } from '@game/config'
import { wrapAngle } from '@game/core/math'
import type { CaptureZone } from '@game/match/capture'
import type { RespawnTicket } from '@game/match/reserves'
import type { Match } from '@game/match/match'
import { setNetScore } from '@game/match/score'
import { COLOR } from '../app/messages'
import { t } from '../i18n'
import { tankName, vehicleName } from '../i18n/names'
import { crushUnder } from '@game/tank/collisions'
import { rockAngle } from '@game/tank/hullRock'
import { Tank, type WorldRefs } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import type { Link } from './link'
import { Predictor } from './predict'
import {
	F,
	INTERP_DELAY,
	TICK_RATE,
	type NetEvent,
	type OwnSnap,
	type RoomSnap,
	type ServerMsg,
	type SignalEvent,
	type Snapshot,
} from '@game/protocol'
import type { Signal, SignalAim } from '@game/ai/comms'

type Result = Extract<ServerMsg, { t: 'result' }>
type Kit = 'repair' | 'medkit' | 'extinguisher'

/** What the session moves and reports to, besides its own vehicles. */
export interface SessionDeps {
	match: Match
	shells: Shells
	world: WorldRefs
	log: (text: string, color?: string) => void
	/** A vehicle has left the battle and another stands in its seat: out of the scene and into it. */
	swap: (old: Tank, fresh: Tank) => void
	/** The player's vehicle is back in the battle (every mode but a skirmish). */
	back: (player: Tank) => void
	/** A team signal of the player's side. */
	signal: (ev: SignalEvent) => void
}

const now = () => performance.now() / 1000
/** s beyond the ping a shot fired here waits for the server's: one that never comes was refused (it is forgotten). */
const SHOT_WAIT = 0.5

/**
 * Snapshots kept unplayed (about a second of battle). A tab nobody looks at draws no frames while the server goes
 * on sending: beyond this the oldest are dropped, and only what changes the battle's state is kept of their events.
 */
const BACKLOG = TICK_RATE
/** Events that are only seen and heard for a moment: a shot, a hit, an impact. The others change who is where. */
const passing = (ev: NetEvent) =>
	ev.e === 'fire' || ev.e === 'hit' || ev.e === 'splash' || (ev.e === 'impact' && !ev.fell)

/**
 * An online battle in the browser. The server simulates it; here its snapshots are laid onto ordinary `Tank` objects
 * (so the camera, the HUD and the effects work as in a local battle), its events are played through the same hooks a
 * local battle uses, and the player's controls are sent back.
 */
export class OnlineSession {
	/** The battle's vehicles by seat number, as the server counts them. */
	readonly tanks: Tank[]
	readonly player: Tank
	/** The battle has ended by its rules: the server's result. */
	result: Result | null = null
	/** The connection was lost. */
	lost = false
	/** What the player's vehicle is getting at a supply station (`Resupply`). */
	resupply: OwnSnap['resupply'] = null
	/** The room before the battle, while people gather in it (null once the battle has begun). */
	room: RoomSnap | null
	/** The player's seat. */
	readonly you: number
	/** Snapshots to blend between, oldest first, each with the moment (browser clock) it stands for. */
	private readonly snaps: { snap: Snapshot; at: number }[] = []
	/** Received and not yet acted on. */
	private fresh: Snapshot[] = []
	/** Browser clock minus the server's battle clock, by the quickest snapshot so far. */
	private offset = Infinity
	/** Drives the player's own vehicle ahead of the server and sends its controls. */
	private readonly predictor: Predictor
	/** When the player's shots fired here at once (`fire`) went off, oldest first, until the server's come back. */
	private readonly shots: number[] = []
	/** The ghost shells' numbers: below zero, apart from the server's. */
	private ghostId = -1
	/** The enemy sees the player's vehicle (the sixth sense lamp). */
	private seen = false
	/** Seat → the server time its vehicle was replaced at: older snapshots show another vehicle elsewhere. */
	private readonly replaced = new Map<number, number>()

	constructor(
		private readonly link: Link,
		terrain: Terrain,
	) {
		const { welcome } = link
		this.tanks = welcome.seats.map(
			(s, i) => new Tank(TANKS[s.def], s.team, s.name, i === welcome.you, terrain.season),
		)
		this.player = this.tanks[welcome.you]
		this.predictor = new Predictor(this.player)
		this.you = welcome.you
		this.room = welcome.snap.room
		this.tanks.forEach((t, i) => {
			const s = welcome.snap.tanks[i]
			const base = terrain.bases[t.team]
			// An enemy nobody sees yet waits out of sight at its base until the server shows it
			if (s) t.spawn(s[0], s[1], s[2], terrain)
			else t.spawn(base.x, base.z, 0, terrain)
			Object.assign(t, weatherSight(terrain.season, terrain.weather))
			t.human = welcome.seats[i].human
			t.level = welcome.seats[i].level
			if (s && !(s[8] & F.alive)) wreck(t, false)
		})
		this.fresh.push(welcome.snap)
		link.onMessage = (msg) => {
			if (msg.t === 'snap') this.receive(msg)
			else if (msg.t === 'result') this.result = msg
		}
		link.onLost = () => (this.lost = true)
	}

	close() {
		this.link.close()
	}

	/** The way to the server and back, ms; null until it is known. */
	get ping(): number | null {
		return this.link.ping
	}

	private receive(snap: Snapshot) {
		this.fresh.push(snap)
		if (this.fresh.length <= BACKLOG) return
		// The oldest is never drawn: what it changed for good (a wreck, a seat, a felled wood) goes on to the next
		const old = this.fresh.shift()
		const kept = old?.ev.filter((ev) => !passing(ev))
		if (kept?.length) this.fresh[0] = { ...this.fresh[0], ev: [...kept, ...this.fresh[0].ev] }
	}

	// ---------------------------------------------------------------- the player's controls

	/**
	 * The trigger: the server fires the gun. A gun that fires one shell (not a rocket salvo) goes off here at once
	 * as well, while the vehicle is driven ahead of the server: the flash, the sound, the reload and a tracer that
	 * ends at what it meets. What it hit is the server's to say; its shell for this shot comes back quiet and unseen.
	 */
	fire(shells: Shells) {
		// The battle's clock of what is drawn: the server judges the shell against the vehicles as the player sees them
		this.link.send({ t: 'fire', view: Math.round((now() - INTERP_DELAY - this.offset) * 1000) / 1000 })
		const p = this.player
		if (!this.predictor.active || p.def.gun.salvo) return
		const shot = p.fire()
		if (!shot) return
		shells.fire(p, shot, this.ghostId--, { ghost: true })
		this.shots.push(now())
	}
	/** In the room before the battle: the player is ready. */
	ready() {
		this.link.send({ t: 'ready' })
	}
	ammo(id: AmmoId) {
		this.link.send({ t: 'ammo', id })
	}
	kit(kit: Kit) {
		this.link.send({ t: 'kit', kit })
	}
	/** A team signal from the ring, with what the reticle was on when it opened. */
	signal(sig: Signal, aim: SignalAim) {
		const tank = aim.tank ? this.tanks.indexOf(aim.tank) : -1
		this.link.send({ t: 'signal', sig, tank, x: Math.round(aim.x * 10) / 10, z: Math.round(aim.z * 10) / 10 })
	}

	/**
	 * The waiting player's ticket as the controls use it: a pick of where to come back goes to the server as well,
	 * which is the one that puts the vehicle there.
	 */
	ticket(t: RespawnTicket, zones: readonly CaptureZone[]): RespawnTicket {
		const choose = (i: number) => {
			t.choose(i)
			const o = t.options.at(i)
			if (o?.open) this.link.send({ t: 'spawn', zone: o.zone ? zones.indexOf(o.zone) : -1 })
		}
		return { ...t, choose }
	}

	/** The player's controls of step `n` (`Predictor`). */
	private sendInput(n: number) {
		const p = this.player
		const { x, y, z } = p.aimTarget
		this.link.send({
			t: 'input',
			n,
			th: p.throttle,
			st: p.steer,
			aim: [x, y, z],
			sight: p.sightStep,
		})
	}

	// ---------------------------------------------------------------- the server's battle onto the scene

	/** One frame: what has arrived is acted on, every vehicle is put where the server has it, the controls go out. */
	update(dt: number, time: number, d: SessionDeps) {
		for (const snap of this.fresh) {
			const local = now()
			this.offset = Math.min(this.offset + 0.0002, local - snap.time)
			this.snaps.push({ snap, at: snap.time + this.offset })
			for (const ev of snap.ev) this.play(ev, d, snap.time)
		}
		const latest = this.fresh.at(-1)
		this.fresh = []
		if (latest) {
			this.state(latest, d.match)
			const mine = latest.tanks[this.you]
			if (mine) this.predictor.reconcile(mine, latest.me.ack, d.world)
		}
		this.blend(time)
		// The player's own vehicle answers the controls at once, ahead of the server
		const drive = d.match.phase === 'battle' && !this.room && this.player.alive
		this.predictor.frame(dt, d.world, drive, (n) => this.sendInput(n))
		for (const t of this.tanks) {
			t.puppet(dt, d.world.terrain)
			if (t.alive && t.view.group.visible) crushUnder(t, d.world)
		}
	}

	/** The server's result onto the vehicles and the match: the result screen and the medals read them. */
	finish(match: Match, result: Result) {
		this.tanks.forEach((t, i) => {
			const r = result.tanks[i]
			t.kills = r.kills
			t.damageDealt = r.damageDealt
			t.damageTaken = r.damageTaken
			t.deaths = r.deaths
			t.spots = r.spots
			match.setLastStand(t, r.lastStand)
			Object.assign(t.stats, r.stats)
			// Every number behind the score is here now: it is counted from them like offline
			setNetScore(t, null)
		})
		match.winner = result.winner
		match.outcome = result.outcome
		match.phase = 'result'
		match.timer = MATCH.resultTime
	}

	/** Values that do not blend: taken from the newest snapshot as they are. */
	private state(snap: Snapshot, match: Match) {
		this.room = snap.room
		if (snap.phase === 'countdown' || snap.phase === 'battle') match.phase = snap.phase
		match.timer = snap.timer
		// A sector taken adds time: what the clock got, for the call (up to a snapshot's step off)
		const added = Math.max(0, Math.round(snap.roundLeft - match.roundLeft))
		match.roundLeft = snap.roundLeft
		this.front(snap, match, added)
		match.capture.zones.forEach((z, i) => {
			const s = snap.zones[i]
			if (!s) return
			z.points = s[0]
			z.owner = s[1] as 0 | 1 | -1
			z.capturing = s[2] < 0 ? null : (s[2] as 0 | 1)
			z.contested = s[3]
		})
		match.stations?.sync(snap.stations)
		this.tanks.forEach((t, i) => {
			const s = snap.tanks[i]
			if (!s) return
			const flags = s[8]
			t.hp = s[7]
			t.kills = s[9]
			t.damageDealt = s[10]
			setNetScore(t, s[11])
			if (t.alive && !(flags & F.alive)) wreck(t, false)
			if (t !== this.player) {
				t.burning = flags & F.burning ? 1 : 0
				t.tracked = flags & F.tracked ? 1 : 0
			}
			t.shield = flags & F.shield ? 1 : 0
		})
		this.own(snap.me, match)
	}

	/** The reserves, and a breakthrough's front: moved on to the sector the server fights over. */
	private front(snap: Snapshot, match: Match, added: number) {
		const score = match.reserves ?? match.breakthrough
		if (!snap.front || !score) return
		const [a, b, sector, taken, overtime] = snap.front
		const front = match.breakthrough
		if (front) {
			const moved = front.sector < sector
			while (front.sector < sector) if (!front.advance(match.capture.zones)) break
			front.taken = taken
			if (moved) match.onSector?.(added)
			if (overtime && !front.overtime) {
				front.overtime = true
				match.onOvertime?.()
			}
		}
		score.reserves[0] = a ?? Infinity
		score.reserves[1] = b ?? Infinity
	}

	private own(me: OwnSnap, match: Match) {
		const p = this.player
		const wait = me.wait < 0 ? null : me.wait
		match.reserves?.setWait(p, wait)
		match.breakthrough?.setWait(p, wait)
		// A shot fired here the server has not fired yet: the reload, the bloom and the rack stay as it left them
		const ago = this.shots[0]
		if (ago !== undefined && now() - ago > SHOT_WAIT + (this.ping ?? 0) / 1000) this.shots.length = 0
		if (!this.shots.length) {
			p.reload = me.reload
			p.reloadFull = me.reloadFull
			p.bloom = me.bloom
			Object.assign(p.rack.count, me.count)
		}
		p.ammo = me.ammo
		;[p.tracked, p.gunDamaged, p.engineDamaged, p.ringDamaged, p.rackDamaged, p.burning] = me.mods
		CREW_ROLES.forEach((r, i) => (p.crew.wounded[r] = me.crew[i]))
		;[p.repairKit, p.crew.medkit, p.extinguisher] = me.kits
		p.salvoLeft = me.salvoLeft
		p.spots = me.spots
		this.resupply = me.resupply
		this.seen = me.seen
	}

	/** Positions and angles between the two snapshots around the moment being drawn; who is in sight. */
	private blend(time: number) {
		const at = now() - INTERP_DELAY
		while (this.snaps.length > 2 && this.snaps[1].at <= at) this.snaps.shift()
		const a = this.snaps[0]
		const b = this.snaps[1] ?? a
		if (!a) return
		const k = b === a ? 0 : THREE.MathUtils.clamp((at - a.at) / (b.at - a.at), 0, 1)
		const team = this.player.team
		const enemy = (1 - team) as 0 | 1
		this.tanks.forEach((t, i) => {
			const since = this.replaced.get(i) ?? 0
			const from = a.snap.time < since ? 0 : a.snap.tanks[i]
			const to = b.snap.tanks[i]
			const visible = !!to
			t.spottedBy[team] = visible
			t.lastSeen[team] = visible ? time : -99
			// The moment drawn is before the vehicle came (or came back): it stands where it was put
			if (!to || b.snap.time < since) return
			// The player's own vehicle is driven here ahead of the server (`Predictor`)
			if (t === this.player && this.predictor.active) return
			const s = from || to
			t.pos.x = s[0] + (to[0] - s[0]) * k
			t.pos.z = s[1] + (to[1] - s[1]) * k
			t.yaw = s[2] + wrapAngle(to[2] - s[2]) * k
			t.turretYaw = s[3] + wrapAngle(to[3] - s[3]) * k
			t.gunPitch = s[4] + (to[4] - s[4]) * k
			t.speed = to[5]
			t.yawRate = to[6]
		})
		const p = this.player
		p.spottedBy[enemy] = this.seen
		p.lastSeen[enemy] = this.seen ? time : -99
	}

	/** One thing that happened on the server, through the hooks a local battle fires itself. */
	private play(ev: NetEvent, d: SessionDeps, at: number) {
		const { shells } = d
		const tank = (i: number): Tank | null => this.tanks[i] ?? null
		if (ev.e === 'fire') this.shot(ev, shells)
		else if (ev.e === 'hit') {
			const target = tank(ev.target)
			const by = tank(ev.by)
			if (!target || !by) return
			if (ev.hit.damage > 0) hurt(target)
			const spec = { pen: by.shellPen, dmg: by.shellDmg, caliber: by.def.gun.caliber, ammo: AMMO[ev.ammo] }
			shells.onTankHit?.(target, by, ev.hit, spec)
		} else if (ev.e === 'impact' || ev.e === 'trees') this.shellEnd(ev, d)
		else if (ev.e === 'ruin') {
			const { buildings } = d.world
			for (const [id, state] of ev.s) {
				const s = buildings.byId(id)
				if (s) buildings.setState(s, state, !!ev.quiet)
			}
		} else if (ev.e === 'splash') {
			const target = tank(ev.target)
			const by = tank(ev.by)
			if (!target || !by) return
			if (ev.dmg > 0) hurt(target)
			shells.onSplash?.(target, by, ev)
		} else if (ev.e === 'dead') {
			const t = tank(ev.tank)
			if (!t?.alive) return
			t.detonated = ev.detonated
			wreck(t, true, tank(ev.by))
		} else if (ev.e === 'back') this.back(ev.tank, d, at)
		else if (ev.e === 'signal') d.signal(ev)
		else this.seat(ev, d, at)
	}

	/** A gun went off on the server: its shell flies here too (the player's own, shown at the click, unseen). */
	private shot(ev: Extract<NetEvent, { e: 'fire' }>, shells: Shells) {
		const by = this.tanks[ev.by] as Tank | undefined
		if (!by) return
		const origin = new THREE.Vector3(...ev.o)
		const dir = new THREE.Vector3(...ev.d)
		const shot = { ...ev, origin, breech: origin.clone(), dir, ammo: AMMO[ev.ammo] }
		// The player's shot already shown at the click: the server's shell only waits for its impact
		if (by === this.player && this.shots.shift() !== undefined) {
			shells.fire(by, shot, ev.id, { quiet: true, hidden: true })
			return
		}
		if (!ev.rocket) {
			by.view.recoil()
			const kick = rockAngle(ev.caliber, by.def.hp) * (ev.shock ? HULL_ROCK.mortarShot : 1)
			by.shove(-dir.x, -dir.z, kick * Math.hypot(dir.x, dir.z))
		}
		shells.fire(by, shot, ev.id)
	}

	/** A shell burst, or brought trees down on its way: the burst's effects, and what it felled. */
	private shellEnd(ev: Extract<NetEvent, { e: 'impact' | 'trees' }>, d: SessionDeps) {
		const { props } = d.world
		if (ev.e === 'trees') return ev.fell.forEach(([i, dx, dz]) => props.fellTree(i, dx, dz))
		const by = this.tanks[ev.by] as Tank | undefined
		d.shells.remove(ev.id)
		if (by) d.shells.onImpact?.(ev, by, ev.id)
		if (ev.fell > 0) props.blast(ev.x, ev.z, ev.fell)
	}

	/** A knocked-out vehicle is back in the battle. */
	private back(no: number, d: SessionDeps, at: number) {
		const t = this.tanks[no] as Tank | undefined
		if (!t) return
		// Where exactly is in the snapshots (for an enemy, once it is seen): until then, its side's base
		const { terrain } = d.world
		const base = terrain.bases[t.team]
		const enemy = terrain.bases[1 - t.team]
		t.spawn(base.x, base.z, Math.atan2(enemy.x - base.x, enemy.z - base.z), terrain)
		this.replaced.set(no, at)
		if (t === this.player) d.back(t)
	}

	/** A seat changed hands. */
	private seat(ev: Extract<NetEvent, { e: 'seat' }>, d: SessionDeps, at: number) {
		let tank = this.tanks[ev.tank] as Tank | undefined
		if (!tank || tank === this.player) return
		if (ev.human) {
			// A person has come on their own vehicle: the bot's is gone, theirs stands where the server puts it (its
			// base; a breakthrough's defender on the sector's point) until the snapshots say exactly
			const { terrain } = d.world
			const fresh = new Tank(TANKS[ev.def], tank.team, ev.name, false, terrain.season)
			Object.assign(fresh, weatherSight(terrain.season, terrain.weather))
			const start = d.match.startOf(tank.team, terrain)
			const enemy = terrain.bases[1 - tank.team]
			fresh.spawn(start.x, start.z, Math.atan2(enemy.x - start.x, enemy.z - start.z), terrain)
			tank.alive = false
			this.tanks[ev.tank] = fresh
			this.replaced.set(ev.tank, at)
			d.swap(tank, fresh)
			tank = fresh
		}
		tank.name = ev.name
		tank.human = ev.human
		tank.level = ev.level
		d.log(
			ev.human
				? t('battle.online.joined', { name: tankName(ev.name), vehicle: vehicleName(tank.def) })
				: t('battle.online.botTookOver', { vehicle: vehicleName(tank.def) }),
			COLOR.warn,
		)
	}
}

/** A hit that hurt: the vehicle's hit counter and its flash, as `Tank.damage` does in a local battle. */
function hurt(t: Tank) {
	t.hits++
	t.view.hitFlash()
}

/** The vehicle is knocked out. `announce`: it has just happened (the blast, the log), not found so on joining. */
function wreck(t: Tank, announce: boolean, by: Tank | null = null) {
	t.alive = false
	t.hp = 0
	t.deaths++
	t.burning = t.tracked = 0
	t.throttle = t.steer = t.speed = 0
	t.view.setWreck(true)
	if (t.detonated) t.view.blowTurret()
	if (announce) Tank.onDestroyed?.(t, by)
}
