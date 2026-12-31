import { BotBrain } from './ai/bot'
import { TeamComms } from './ai/comms'
import { rivalEdge } from './ai/rivals'
import { TeamTactics } from './ai/team'
// [air] import { sortFleet } from './air/fleet'
import { Shells } from './combat/shells'
import { weatherSight, type TankDef } from './config'
import { zonesFor } from './match/capture'
import { Match } from './match/match'
import { Spotting } from './match/spotting'
import { resupply, type Resupply } from './tank/ammo'
import type { Tank, WorldRefs } from './tank/tank'
import type { BattleMap } from './world/map'

/** What the simulation needs of a map: its ground and what stands on it. */
export type Field = Pick<BattleMap, 'terrain' | 'props' | 'buildings'>

const TEAMS = [0, 1] as const

/**
 * A battle's simulation: its vehicles, bots, shells and rules, and the order they act in. The browser's battle with
 * bots and the ranked server's (`server/src/battle.ts`) both run on it, so a rule of the step is written once, here.
 * What each adds of its own (the picture and the sound; the seats, the rewind and the snapshots) stays with it, and
 * is told through the hooks. In a network battle the browser keeps the vehicles and the world here but takes no step.
 *
 * A step is `clock`, then the people's controls (the owner's), then `step`; the owner moves `time` on.
 */
export class Simulation {
	readonly shells = new Shells()
	readonly spotting = new Spotting()
	/** Both sides' team signals. */
	readonly comms = [new TeamComms(0), new TeamComms(1)] as const
	/** The battle's own clock, s. */
	time = 0
	/** Every vehicle of the battle, by seat. */
	tanks: Tank[] = []
	world!: WorldRefs
	/** Each side's shared tactical picture. */
	tactics: TeamTactics[] = []
	private brains: BotBrain[] = []
	private sides: BotBrain[][] = [[], []]
	/** What each vehicle is getting at a supply station this step. */
	private readonly supplied = new Map<Tank, Resupply>()

	/** A vehicle has come back to the battle; `bot`: a bot drives it. */
	onBack: ((t: Tank, bot: boolean) => void) | null = null
	/** A vehicle is knocked out, by `by` (null: nobody's doing). */
	onDestroyed: ((t: Tank, by: Tank | null) => void) | null = null
	/** A breakthrough's front has moved on, adding `added` s to the clock. */
	onSector: ((added: number) => void) | null = null
	/** s a vehicle's shots of a salvo are judged in the past (the ranked server's lag compensation). */
	lagOf: ((t: Tank) => number) | null = null

	constructor(readonly match = new Match()) {
		// The bases move with the front: the bots plan anew
		match.onSector = (added) => {
			this.onSector?.(added)
			for (const tac of this.tactics) tac.extend(added)
			for (const b of this.brains) if (b.tank.alive) this.brief(b)
		}
	}

	get bots(): readonly BotBrain[] {
		return this.brains
	}

	/** Each side's bots. */
	get teamBots(): readonly (readonly BotBrain[])[] {
		return this.sides
	}

	// ---------------------------------------------------------------- setting a battle up

	/** Both teams on a new map, round `def` (the first vehicle, a person's); `hard` as in `Match.compose`. */
	compose(def: TankDef, field: Field, level: number, hard?: boolean) {
		const { terrain } = field
		const tanks = this.match.compose(def, terrain, level, hard, field)
		for (const t of tanks) Object.assign(t, weatherSight(terrain.season, terrain.weather))
		this.adopt(tanks, field)
	}

	/** These vehicles on this map are the battle's (the list is kept as it is, not copied). */
	adopt(tanks: Tank[], { terrain, props, buildings }: Field) {
		this.tanks = tanks
		for (const t of tanks) this.watch(t)
		this.supplied.clear()
		// [no-air] begin
		this.world = { terrain, props, buildings, tanks, zones: [], stations: null }
		// [no-air] end
		// [air] this.world = { terrain, props, buildings, tanks: [], air: [], zones: [], stations: null }
		// [air] sortFleet(tanks, this.world)
	}

	/** The loss of `t` is this battle's to tell. */
	private watch(t: Tank) {
		t.onDestroyed = (dead, by) => this.onDestroyed?.(dead, by)
	}

	/** The round begins: the match, its circles and its supply stations. */
	start() {
		const { match, world } = this
		match.start(world.terrain, zonesFor(world.terrain, world.terrain.mode))
		world.zones = match.capture.zones
		world.stations = match.stations
	}

	/**
	 * Bots for the vehicles in `driven`, and a plan for each side. `planned`: the vehicles with a place in their side's
	 * plan (more than the bots' where one may take over a person's later); `faced`: those whose drivers the bots are
	 * matched to (`rivalEdge`).
	 */
	crew(driven: readonly Tank[], planned = driven, faced = this.tanks) {
		const { terrain } = this.world
		this.setBots(driven.map((t) => new BotBrain(t, terrain.mode)))
		rivalEdge(this.brains, faced, this.match.hard)
		this.tactics = TEAMS.map(
			(team) =>
				new TeamTactics(
					team,
					this.world,
					planned.filter((t) => t.team === team),
				),
		)
		for (const b of this.brains) this.brief(b, this.match.departDelay(b.tank, terrain))
	}

	/** No bots and no plans here (a network battle: they are the server's). */
	uncrew() {
		this.setBots([])
		this.tactics = []
	}

	private setBots(bots: BotBrain[]) {
		this.brains = bots
		this.sides = TEAMS.map((team) => bots.filter((b) => b.tank.team === team))
	}

	// ---------------------------------------------------------------- seats changing hands

	/** A person takes the vehicle over from its bot. */
	manned(t: Tank) {
		t.isPlayer = true
		this.setBots(this.brains.filter((b) => b.tank !== t))
		rivalEdge(this.brains, this.tanks, this.match.hard)
	}

	/** A bot takes the vehicle on from where it stands. */
	unmanned(t: Tank) {
		t.isPlayer = false
		const bot = new BotBrain(t, this.world.terrain.mode)
		this.setBots([...this.brains, bot])
		rivalEdge(this.brains, this.tanks, this.match.hard)
		this.brief(bot)
	}

	/** Seat `i` gets the vehicle `fresh`: the one before it, and its bot, leave the battle. */
	replace(i: number, fresh: Tank) {
		const old = this.tanks[i]
		this.tanks[i] = fresh
		this.watch(fresh)
		// [air] sortFleet(this.tanks, this.world)
		this.supplied.delete(old)
		this.setBots(this.brains.filter((b) => b.tank !== old))
		this.tactics[old.team].adopt(old, fresh)
	}

	/** What `t` is getting at a supply station of its side, as of the last step. */
	resupplying(t: Tank): Resupply {
		return this.supplied.get(t) ?? null
	}

	// ---------------------------------------------------------------- a step

	/** The round's clock and rules, and the vehicles whose wait is over back. True when the phase changed. */
	clock(dt: number): boolean {
		const { match, tanks, world } = this
		const changed = match.update(dt, tanks, world.terrain)
		if (match.phase === 'battle') for (const t of match.returning) this.putBack(t)
		return changed
	}

	/** Everyone acts: bots, vehicles, shells, spotting (the result of a round keeps the world moving). */
	step(dt: number) {
		const { tanks, world, shells, time } = this
		const battle = this.match.phase === 'battle'
		if (battle) {
			for (const tac of this.tactics) tac.update(world, this.sides[tac.team], time, dt)
			for (const b of this.brains) b.update(dt, world, shells, time)
			for (const tac of this.tactics) this.comms[tac.team].update(world, tac, this.sides[tac.team], time)
		} else for (const c of this.comms) c.age(time) // the marks still go once the battle is over
		for (const t of tanks) t.update(dt, world)
		this.supplied.clear()
		// Vehicles at a supply station of their side take on shells and are repaired
		if (battle) for (const t of world.tanks) this.supplied.set(t, resupply(t, dt, world.stations))
		for (const t of tanks) {
			const shot = t.salvoTick(dt)
			if (shot) shells.fire(t, shot, undefined, { lag: this.lagOf?.(t) ?? 0 })
		}
		shells.update(dt, world)
		this.spotting.update(dt, world, time)
		world.props.update(dt)
	}

	/** `t` comes back (its base, its start or a point of its side); a bot plans its battle anew from there. */
	private putBack(t: Tank) {
		if (!this.match.respawn(t, this.tanks, this.world)) return
		// [air] sortFleet(this.tanks, this.world)
		const bot = this.brains.find((b) => b.tank === t)
		if (bot) this.brief(bot)
		this.onBack?.(t, !!bot)
	}

	/** A bot plans its battle from where it stands (the start, back at the base, the front has moved). */
	private brief(b: BotBrain, wait = 0) {
		const mates = this.sides[b.tank.team]
		b.plan(this.world, this.tactics[b.tank.team], mates.indexOf(b), mates.length, wait, this.time)
	}
}
