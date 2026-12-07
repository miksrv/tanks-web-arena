import { randomUUID } from 'node:crypto'
import { BotBrain } from '@game/ai/bot'
import { TeamTactics } from '@game/ai/team'
import { Shells } from '@game/combat/shells'
import { BOT_NAMES, BREAKTHROUGH, MATCH, SPOTTING, TANKS, WEATHER, setWorldHalf, type TankDef } from '@game/config'
import { zonesFor } from '@game/match/capture'
import { battleFacts } from '@game/match/facts'
import { Match, departDelay } from '@game/match/match'
import { awardMedals } from '@game/match/medals'
import { Spotting } from '@game/match/spotting'
import { choiceSpec, type MapChoice } from '@game/world/choice'
import { buildMap, randomSeed } from '@game/world/map'
import {
	type ClientMsg,
	type MapSeed,
	type NetEvent,
	type SeatInfo,
	type ServerMsg,
	type ServerStatus,
	type Snapshot,
	type TankResult,
} from '@game/protocol'
import { resupply, type Resupply } from '@game/tank/ammo'
import type { ShotTotals } from '@game/tank/crew'
import { Tank, type WorldRefs } from '@game/tank/tank'
import type { Props } from '@game/world/props'
import type { Terrain } from '@game/world/terrain'
import type { BattleInfo, PlayerRow, Ticket } from './api'
import { Room } from './room'
import { BattleSignals } from './signals'
import {
	AIM_LIMIT,
	ammoId,
	fallenTrees,
	finite,
	isAmmo,
	ownSnap,
	ruined,
	structureState,
	treeFell,
	frontSnap,
	r2,
	r3,
	tankSnap,
} from './snap'

/** A person in the battle: their seat, how to reach them and what they last asked of their vehicle. */
interface Seat {
	tank: number
	name: string
	/** Who they are on the hosting (null: a guest, nothing is recorded for them). */
	player: string | null
	send: (msg: ServerMsg) => void
	/** The controls the vehicle is driven on now (the last input acted on). */
	input: Input | null
	/** Inputs come in, not yet acted on: one a step, in order. */
	inputs: Input[]
	/** The battle's clock when the last input came. */
	inputAt: number
	/** `n` of `input` (0: none yet), sent back in the snapshot (`OwnSnap.ack`). */
	ack: number
	/** Commands waiting for the next step. */
	queue: ClientMsg[]
	/** Taking on shells at the base, as of the last step. */
	resupply: Resupply
}

type Input = Extract<ClientMsg, { t: 'input' }>

/**
 * The controls a person's vehicle is driven on this step: one input a step, in the order sent (the browser drives
 * its vehicle on the same ones ahead of us), the last one again while none waits.
 */
function nextInput(seat: Seat): Input | null {
	const next = seat.inputs.shift()
	if (next) {
		seat.input = next
		if (finite(next.n) && next.n > seat.ack) seat.ack = next.n
	}
	return seat.input
}

const unit = (v: unknown) => (finite(v) ? Math.max(-1, Math.min(1, v)) : 0)
/**
 * Inputs waiting at most: a browser sends one a step, the network delivers them in bursts. The vehicle is driven on
 * one a step, so a longer queue would hold its controls back; the oldest beyond it are dropped.
 */
const INPUT_BACKLOG = 4
/** s a person's controls hold without news from them: after that the vehicle stops (a hidden tab, a stalled network). */
const INPUT_HOLD = 0.5

/**
 * One battle, simulated here from start to finish with the game's own systems: the same step as the browser's
 * `Game.simulate`, without anything drawn. People send controls for their vehicles; every other vehicle is a bot.
 */
export class Battle {
	readonly id = randomUUID()
	readonly map: MapSeed
	private readonly terrain: Terrain
	private readonly props: Props
	private readonly world: WorldRefs
	private readonly tanks: Tank[]
	private readonly match = new Match()
	private readonly shells = new Shells()
	private readonly spotting = new Spotting()
	private bots: BotBrain[] = []
	private readonly tactics: TeamTactics[]
	private readonly seats = new Map<number, Seat>()
	/** Each vehicle's bot call sign: its name again when a person leaves it. */
	private readonly callSigns: string[]
	private events: NetEvent[] = []
	/** Each side's team signals: the people's from the ring, the bots' own. */
	private readonly signals = new BattleSignals()
	private time = 0
	/**
	 * The room before the battle: people gather on the map and say when they are ready. Null once the battle has
	 * begun (with its countdown).
	 */
	private room: Room | null = new Room()
	/**
	 * People who left knocked out in a mode without returns: there was nothing more for them to do, so their battle
	 * is their side's, counted when it ends.
	 */
	private readonly gone: Seat[] = []
	/** The battle has ended by its rules (the result is sent). */
	over = false
	/** When it was created, Unix s. */
	readonly started = Math.round(Date.now() / 1000)
	/** Each seat's shooting: shots fired, direct hits on enemies, penetrations. */
	private readonly shooting: ShotTotals[]
	/** The map's size (`WORLD_HALF`): the world's while this battle is stepped, whatever was made since. */
	private readonly half: number
	private onDead: typeof Tank.onDestroyed = null
	/** Players whose result of this battle is already theirs (they left it): coming back does not count it again. */
	private readonly counted = new Set<string>()

	/** The first player sets the battle up: their vehicle and their garage's season, mode and weather. */
	constructor(tankId: string, choice: MapChoice) {
		const seed = randomSeed()
		const { terrain, props, buildings, half } = buildMap(seed, choiceSpec(choice), false)
		this.half = half
		this.terrain = terrain
		this.props = props
		props.onFell = (t) => treeFell(this.events, t)
		buildings.onState = (s) => structureState(this.events, s)
		const { mode, season, weather, archetype } = terrain
		this.map = { seed, mode, season, weather, archetype }
		this.tanks = this.match.compose(TANKS[tankId], terrain)
		for (const t of this.tanks) {
			t.viewMult = WEATHER[weather].view
			t.isPlayer = false
		}
		// The first vehicle was composed as "the player": as a bot it needs a call sign nobody on its side has
		const first = this.tanks[0]
		const taken = new Set(this.tanks.map((t) => t.name))
		first.name = BOT_NAMES[first.def.nation].find((n) => !taken.has(n)) ?? 'Бот'
		this.callSigns = this.tanks.map((t) => t.name)
		this.shooting = this.tanks.map(() => ({ shots: 0, hits: 0, pens: 0 }))
		this.world = { terrain, props: this.props, buildings, tanks: this.tanks, zones: [], stations: null }
		this.match.start(terrain, zonesFor(terrain, mode))
		this.world.zones = this.match.capture.zones
		this.world.stations = this.match.stations
		// Every vehicle has a place in its side's plan, so one a person leaves later goes on as a bot of that plan
		const side = (team: 0 | 1) => this.tanks.filter((t) => t.team === team)
		this.tactics = ([0, 1] as const).map((team) => new TeamTactics(team, this.world, side(team)))
		for (const t of this.tanks) this.bots.push(new BotBrain(t, mode))
		for (const b of this.bots) this.brief(b, departDelay(b.tank, terrain))
		// A breakthrough's front has moved on, the bases with it: the bots plan anew
		this.match.onSector = () => {
			for (const tac of this.tactics) tac.extend(BREAKTHROUGH.sectorTime)
			for (const b of this.bots) if (b.tank.alive) this.brief(b)
		}
		this.hookEvents()
	}

	// ---------------------------------------------------------------- people

	get humans(): number {
		return this.seats.size
	}

	/** Somebody who left is still waiting for this battle's result: it must be played to its end. */
	get owed(): boolean {
		return this.gone.length > 0
	}

	/**
	 * A person comes into the battle on the vehicle they picked. The first one drives the vehicle the battle was
	 * composed around; anyone later takes the place of a bot of their side (one of their class if there is one, the
	 * nearest to the base): the bot's vehicle leaves the battle and theirs stands at the base. Returns the seat, or
	 * the reason there is none.
	 */
	join(tankId: string, send: Seat['send'], who: Ticket | null, creator = false): number | string {
		this.enter()
		// One seat a player: a second tab would play both sides, and only one of its results could be kept
		if (who && [...this.seats.values()].some((s) => s.player === who.player)) return 'Вы уже в этом бою'
		const def = TANKS[tankId]
		const team = def.nation === 'ussr' ? 0 : 1
		let i = 0
		if (!creator) {
			const bots = this.tanks.filter((t) => t.team === team && !t.isPlayer)
			// In a mode with returns a bot waiting for its own return will do when none is in the battle
			const inBattle = bots.filter((t) => t.alive)
			const free = inBattle.length || !this.match.score ? inBattle : bots
			if (!bots.length) return 'На этой стороне уже играют семь человек'
			if (!free.length) return 'На этой стороне не осталось машин'
			const base = this.terrain.bases[team]
			const rank = (t: Tank) =>
				(t.def.role === def.role ? 0 : 1e6) + Math.hypot(t.pos.x - base.x, t.pos.z - base.z)
			i = this.tanks.indexOf(free.sort((a, b) => rank(a) - rank(b))[0])
			this.replace(i, def)
		}
		const tank = this.tanks[i]
		let n = 1 // A guest is «Игрок N» (Player N): the lowest number nobody in this battle has now
		while ([...this.seats.values()].some((s) => s.name === `Игрок ${n}`)) n++
		const name = who?.name ?? `Игрок ${n}`
		// Back after leaving: the loss is recorded and stays, this time they play as a guest does
		const player = who && !this.counted.has(who.player) ? who.player : null
		const seat: Seat = {
			tank: i,
			name,
			player,
			send,
			input: null,
			inputs: [],
			inputAt: 0,
			ack: 0,
			queue: [],
			resupply: null,
		}
		this.seats.set(i, seat)
		this.bots = this.bots.filter((b) => this.tanks.includes(b.tank) && b.tank !== tank)
		tank.isPlayer = true
		tank.name = name
		this.events.push({ e: 'seat', tank: i, name, human: true, def: def.id })
		try {
			// The trees down and the buildings hit so far come with it: the world it sees is the server's
			const snap = this.snapshot(seat, [...fallenTrees(this.props), ...ruined(this.world.buildings)])
			send({ t: 'welcome', you: i, map: this.map, seats: this.seatList(), snap })
		} catch (err) {
			// The seat must not outlive a join that failed: nobody would ever free it
			this.leave(i)
			throw err
		}
		return i
	}

	/** The bot's vehicle in seat `i` leaves the battle; a new vehicle `def` stands at its side's base in its place. */
	private replace(i: number, def: TankDef) {
		const old = this.tanks[i]
		const { terrain } = this
		const fresh = new Tank(def, old.team, old.name, false, terrain.season)
		fresh.viewMult = old.viewMult
		const base = terrain.bases[old.team]
		const enemy = terrain.bases[1 - old.team]
		const taken = this.tanks.filter((t) => t !== old && t.alive).map((t) => ({ x: t.pos.x, z: t.pos.z }))
		const { colGap } = MATCH.spawn
		const spot = terrain.findSpot(base.x, base.z, colGap * 3, taken, colGap)
		fresh.spawn(spot.x, spot.z, Math.atan2(enemy.x - spot.x, enemy.z - spot.z), terrain)
		// Gone, not knocked out: nothing may go on aiming at it, and nobody is credited with it
		old.alive = false
		old.dispose()
		this.tanks[i] = fresh
		this.shooting[i] = { shots: 0, hits: 0, pens: 0 }
		this.tactics[old.team].adopt(old, fresh)
	}

	/**
	 * A person is gone: a bot takes the vehicle on from where it stands. Leaving a battle under way is a loss:
	 * returns their result as it stands (null for a guest, and before the battle has begun).
	 */
	leave(seatNo: number): PlayerRow | null {
		const seat = this.seats.get(seatNo)
		if (!seat) return null
		this.enter()
		const tank = this.tanks[seatNo]
		let row: PlayerRow | null = null
		if (this.match.phase === 'battle' && !this.over) {
			// Knocked out with no way back: leaving loses nothing, the battle is counted with their side's result
			// (a guest has no result to wait for)
			if (tank.alive || this.match.score) row = this.row(seat, true)
			else if (seat.player) this.gone.push(seat)
			if (seat.player) this.counted.add(seat.player)
		}
		this.seats.delete(seatNo)
		this.room?.leave(seatNo)
		tank.isPlayer = false
		tank.name = this.callSigns[seatNo]
		tank.lookYaw = null
		tank.lookNarrow = 1
		const bot = new BotBrain(tank, this.map.mode)
		this.bots.push(bot)
		this.brief(bot)
		this.events.push({ e: 'seat', tank: seatNo, name: tank.name, human: false, def: tank.def.id })
		return row
	}

	/** What a person asked of their vehicle; acted on in the next step. */
	receive(seatNo: number, msg: ClientMsg) {
		const seat = this.seats.get(seatNo)
		if (!seat) return
		if (msg.t === 'input') {
			seat.inputs.push(msg)
			if (seat.inputs.length > INPUT_BACKLOG) seat.inputs.shift()
			seat.inputAt = this.time
		} else if (msg.t === 'ready') this.room?.setReady(seatNo)
		else if (seat.queue.length < 16) seat.queue.push(msg)
	}

	private seatList(): SeatInfo[] {
		return this.tanks.map((t) => ({ def: t.def.id, team: t.team, name: t.name, human: t.isPlayer }))
	}

	status(): NonNullable<ServerStatus['battle']> {
		const returns = !!this.match.score
		const count = (team: 0 | 1, human: boolean) =>
			this.tanks.filter((t) => t.team === team && t.isPlayer === human && (human || t.alive || returns)).length
		return {
			mode: this.map.mode,
			season: this.map.season,
			weather: this.map.weather,
			phase: this.match.phase,
			waiting: !!this.room,
			roundLeft: Math.max(0, Math.round(this.match.roundLeft)),
			humans: [count(0, true), count(1, true)],
			free: [count(0, false), count(1, false)],
		}
	}

	// ---------------------------------------------------------------- simulation

	/** A bot plans its battle from where it stands. */
	private brief(b: BotBrain, wait = 0) {
		const mates = this.bots.filter((o) => o.tank.team === b.tank.team)
		b.plan(this.world, this.tactics[b.tank.team], mates.indexOf(b), mates.length, wait, this.time)
	}

	/** Everything the browsers draw and count comes from these hooks. */
	private hookEvents() {
		const no = (t: Tank | null) => (t ? this.tanks.indexOf(t) : -1)
		const { shells } = this
		shells.onFire = (owner, p) => {
			const id = shells.list[shells.list.length - 1].id
			const shooter = this.shooting[no(owner)] as ShotTotals | undefined
			if (shooter) shooter.shots++
			this.events.push({
				e: 'fire',
				id,
				by: no(owner),
				o: [r2(p.origin.x), r2(p.origin.y), r2(p.origin.z)],
				d: [p.dir.x, p.dir.y, p.dir.z],
				speed: p.speed,
				ammo: ammoId(p.ammo),
				pen: p.pen,
				dmg: p.dmg,
				caliber: p.caliber,
				splash: p.splash,
				howitzer: p.howitzer,
				rocket: p.rocket,
				shock: p.shock,
			})
		}
		shells.onTankHit = (target, by, hit, spec) => {
			const shooter = this.shooting[no(by)] as ShotTotals | undefined
			if (shooter && by.team !== target.team) {
				shooter.hits++
				if (hit.penetrated) shooter.pens++
			}
			this.events.push({ e: 'hit', target: no(target), by: no(by), hit: { ...hit }, ammo: ammoId(spec.ammo) })
		}
		shells.onImpact = (imp, by, id) =>
			this.events.push({
				e: 'impact',
				id,
				by: no(by),
				x: r2(imp.x),
				y: r2(imp.y),
				z: r2(imp.z),
				he: imp.he,
				splash: imp.splash,
				shock: imp.shock,
				fell: r2(imp.fell),
				solid: imp.solid,
				wall: imp.wall,
			})
		shells.onSplash = (target, by, hit) => this.events.push({ e: 'splash', target: no(target), by: no(by), ...hit })
		this.onDead = (t, by) => this.events.push({ e: 'dead', tank: no(t), by: no(by), detonated: t.detonated })
	}

	/** The world is this battle's from here on: its map's size, and the vehicles' losses told to it. */
	private enter() {
		setWorldHalf(this.half)
		Tank.onDestroyed = this.onDead
	}

	/** The battle is done with: nothing of the simulation holds on to it (its map, its vehicles). */
	release() {
		if (Tank.onDestroyed === this.onDead) Tank.onDestroyed = null
	}

	/** One step of the battle, then a snapshot to every person in it. */
	step(dt: number) {
		if (this.over) return
		this.enter()
		const { match, tanks, world, shells } = this
		// While people gather, the battle's clock (its countdown first) stands
		if (!this.room) match.update(dt, tanks, this.terrain)
		else if (this.room.wait(dt, [...this.seats.keys()])) this.room = null
		// A mode with returns: the vehicles whose wait is over are back
		if (match.phase === 'battle') for (const t of match.returning) this.putBack(t)
		for (const seat of this.seats.values()) this.control(seat)
		if (match.phase === 'battle') {
			const bots = ([0, 1] as const).map((team) => this.bots.filter((b) => b.tank.team === team))
			for (const tac of this.tactics) tac.update(world, bots[tac.team], this.time, dt)
			for (const b of this.bots) b.update(dt, world, shells, this.time)
			this.signals.update(world, this.tactics, bots, this.time)
		}
		for (const t of tanks) t.update(dt, world)
		if (match.phase === 'battle') {
			tanks.forEach((t, i) => {
				const at = resupply(t, dt, world.stations)
				const seat = this.seats.get(i)
				if (seat) seat.resupply = at
			})
		}
		for (const t of tanks) {
			const s = t.salvoTick(dt)
			if (s) shells.fire(t, s)
		}
		shells.update(dt, world)
		this.spotting.update(dt, world, this.time)
		this.props.update(dt)
		this.time += dt
		const events = this.events
		this.events = []
		// Each side hears only its own signals
		const told = this.signals.take(world, this.time).map((own) => [...events, ...own])
		const frame = this.frame()
		for (const seat of this.seats.values()) seat.send(this.snapshot(seat, told[this.tanks[seat.tank].team], frame))
		if (match.phase === 'result') this.finish()
	}

	/** `t` returns to the battle at its base or on a point of its side; a bot plans its battle anew from there. */
	private putBack(t: Tank) {
		if (!this.match.respawn(t, this.tanks, this.world)) return
		const bot = this.bots.find((b) => b.tank === t)
		if (bot) this.brief(bot)
		this.events.push({ e: 'back', tank: this.tanks.indexOf(t) })
	}

	/** A mode with returns: the waiting player's pick of where to come back, if that place is one of theirs and open. */
	private pickSpawn(t: Tank, zoneNo: unknown) {
		const ticket = this.match.respawnTicket(t, this.tanks, this.terrain)
		if (!ticket) return
		const zone = (finite(zoneNo) && this.match.capture.zones[zoneNo]) || null
		const i = ticket.options.findIndex((o) => o.zone === zone)
		if (i >= 0) ticket.choose(i)
	}

	/** A person's controls onto their vehicle. Nothing a browser sends is trusted beyond "what the player wants". */
	private control(seat: Seat) {
		const t = this.tanks[seat.tank]
		const battle = this.match.phase === 'battle'
		const input = nextInput(seat)
		if (input && t.alive) {
			// Controls are a wish of this moment: with no word from the person the vehicle is not driven on
			const held = battle && this.time - seat.inputAt <= INPUT_HOLD
			t.throttle = held ? unit(input.th) : 0
			t.steer = held ? unit(input.st) : 0
			const aim: unknown = input.aim
			if (Array.isArray(aim) && aim.length === 3 && aim.every((v) => finite(v) && Math.abs(v) < AIM_LIMIT))
				t.aimTarget.set(aim[0] as number, aim[1] as number, aim[2] as number)
			t.lookYaw = finite(input.look) ? input.look : null
			t.lookNarrow = input.narrow === SPOTTING.sniperSector ? SPOTTING.sniperSector : 1
		}
		for (const msg of seat.queue.splice(0)) {
			if (msg.t === 'spawn') this.pickSpawn(t, msg.zone)
			else if (!t.alive) continue
			else if (msg.t === 'fire' && battle) {
				const shot = t.fire()
				if (shot) this.shells.fire(t, shot)
			} else if (msg.t === 'ammo' && isAmmo(msg.id)) t.setAmmo(msg.id)
			else if (msg.t === 'signal' && battle)
				this.signals.receive(t, msg, this.world, this.tactics[t.team], this.bots, this.time)
			else if (msg.t === 'kit') {
				if (msg.kit === 'repair') t.useRepairKit()
				else if (msg.kit === 'medkit') t.crew.treat()
				else if (msg.kit === 'extinguisher') t.useExtinguisher()
			}
		}
	}

	/** What one step's snapshots share, made once for everyone: the battle's state, each side's view of the vehicles. */
	private frame() {
		const { match, time, tanks } = this
		const all = tanks.map(tankSnap)
		const seenBy = (team: 0 | 1) => all.map((s, i) => (Spotting.visibleTo(team, tanks[i], time) ? s : 0))
		return {
			t: 'snap' as const,
			time: r3(time),
			room: this.room?.snap([...this.seats.keys()]) ?? null,
			phase: match.phase,
			timer: r2(match.timer),
			roundLeft: r2(match.roundLeft),
			sides: [seenBy(0), seenBy(1)],
			zones: match.capture.zones.map((z): Snapshot['zones'][number] => [
				r2(z.points),
				z.owner,
				z.capturing ?? -1,
				z.contested,
			]),
			stations: (match.stations?.list ?? []).map((s): Snapshot['stations'][number] => [r2(s.rebuild), s.up]),
			front: frontSnap(match),
		}
	}

	private snapshot(seat: Seat, ev: NetEvent[], frame = this.frame()): Snapshot {
		const me = this.tanks[seat.tank]
		const { sides, ...shared } = frame
		return {
			...shared,
			tanks: sides[me.team],
			me: ownSnap(me, {
				seen: me.alive && Spotting.visibleTo((1 - me.team) as 0 | 1, me, this.time),
				resupply: seat.resupply,
				wait: this.match.respawnTicket(me, this.tanks, this.terrain)?.timer ?? -1,
				ack: seat.ack,
			}),
			ev,
		}
	}

	/** The battle ended by its rules: the result goes to everyone in it. */
	private finish() {
		this.over = true
		const result = this.result()
		for (const seat of this.seats.values()) seat.send(result)
	}

	/** The battle's result as the server counted it: the only numbers statistics may be made from. */
	result(): Extract<ServerMsg, { t: 'result' }> {
		const tanks: TankResult[] = this.tanks.map((t) => ({
			kills: t.kills,
			damageDealt: Math.round(t.damageDealt),
			damageTaken: Math.round(t.damageTaken),
			deaths: t.deaths,
			spots: t.spots,
			lastStand: this.match.lastStand(t),
			stats: { ...t.stats },
		}))
		return { t: 'result', winner: this.match.winner ?? -1, outcome: this.match.outcome, tanks }
	}

	/** The battle as the hosting knows it. */
	get info(): BattleInfo {
		return { battle: this.id, mode: this.map.mode, started: this.started }
	}

	/**
	 * The results of the battle that has ended by its rules, for the hosting: of everyone still in it, and of those
	 * who left it knocked out with no way back.
	 */
	rows(): PlayerRow[] {
		return [...this.seats.values(), ...this.gone].map((s) => this.row(s, false)).filter((r) => r !== null)
	}

	/**
	 * One person's result, the only numbers their statistics are made from. `left`: they are leaving a battle under
	 * way, which is a loss whatever their side goes on to do. Null for a guest.
	 */
	private row(seat: Seat, left: boolean): PlayerRow | null {
		if (!seat.player) return null
		const t = this.tanks[seat.tank]
		const medals = left ? [] : awardMedals(t, this.tanks, this.match)
		const facts = battleFacts(t, this.match, this.shooting[seat.tank], medals, left)
		return { player: seat.player, vehicle: t.def.id, ...facts }
	}
}
