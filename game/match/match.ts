import {
	BOT_NAMES,
	NAME_YOU,
	BOTS,
	BREAKTHROUGH,
	MATCH,
	RETURNS,
	TANKS,
	tanksOf,
	WORLD_HALF,
	type BattleMode,
	type Nation,
	type Role,
	type TankDef,
} from '../config'
import { pickOne, shuffled } from '../core/math'
// [air] import { airMode, refitFor } from '../air/fleet'
import { Tank, type WorldRefs } from '../tank/tank'
import { tuned } from '../tank/tuning'
import type { Terrain } from '../world/terrain'

import { Breakthrough } from './breakthrough'
import { botBuild, botLevel, cleanLevel } from './progress'
import { Capture, inZone, type CaptureZone } from './capture'
import { assaultRear, Reserves } from './reserves'
import { Stations } from './stations'

export type Phase = 'garage' | 'countdown' | 'battle' | 'result'
/**
 * Why the battle ended. A skirmish: 'destroyed' (a side has nobody left) or 'time' (the side with more vehicles
 * left). A mode with reserves: 'reserves' (a side's ran out), 'points' (time ran out: the side with more left),
 * 'destroyed' (a side has nobody in the battle and no place of its own to come back at), and in an assault
 * 'capture' (the base is taken) or 'defended' (time ran out). A breakthrough: 'broken' (the last sector is taken),
 * 'reserves' (the attackers ran out) or 'defended' (time ran out).
 */
export type Outcome = 'destroyed' | 'capture' | 'time' | 'defended' | 'left' | 'reserves' | 'points' | 'broken'

const nationOfTeam: Nation[] = ['ussr', 'germany']

/** Vehicles of a role for one nation rated within the spread of `rating`, or the nearest-rated ones if none is. */
function candidates(nation: Nation, role: Role, rating: number): string[] {
	// An anti-aircraft vehicle is the player's own pick: bots get one only in the slot a battle with aircraft gives it
	const pool = tanksOf(nation).filter((id) => TANKS[id].role === role && !TANKS[id].aa)
	if (!pool.length) return tanksOf(nation).slice(0, 1)
	const off = (id: string) => Math.abs(TANKS[id].rating - rating)
	const near = pool.filter((id) => off(id) <= MATCH.ratingSpread)
	if (near.length) return near
	const best = Math.min(...pool.map(off))
	return pool.filter((id) => off(id) === best)
}

const pushTmp = { x: 0, z: 0 }

/** What stands on a map that a vehicle cannot be put into. */
export type Obstacles = Pick<WorldRefs, 'buildings' | 'props'>

/** Is a vehicle of radius `r` at (x, z) in a building or a rock? (Trees it knocks down.) */
export const walled = (w: Obstacles, x: number, z: number, r: number) =>
	w.buildings.collideCircle(x, z, r, pushTmp) || w.props.rockAt(x, z, r)
const ratingOf = (ids: string[]) => ids.reduce((sum, id) => sum + TANKS[id].rating, 0)

/**
 * Vehicle ids for both teams (the player's own vehicle first on its side). Both sides get the same roles; every bot
 * vehicle is rated near the player's, picked at random, then single swaps bring the two rating sums together.
 */
// [no-air] begin
function pickRosters(playerDef: TankDef, playerTeam: 0 | 1): string[][] {
	// [no-air] end
	// [air] function pickRosters(playerDef: TankDef, playerTeam: 0 | 1, mode: BattleMode): string[][] {
	const roles: Role[] = []
	;(Object.keys(MATCH.composition) as Role[]).forEach((r) => {
		for (let i = 0; i < MATCH.composition[r]; i++) roles.push(r)
	})
	const ground = MATCH.teamSize
	while (roles.length < ground) roles.push(Math.random() < 0.5 ? 'medium' : 'heavy')
	const options = ([0, 1] as const).map((team) => {
		const list = roles.slice(0, ground)
		// The player's side: the player's slot is taken out of its role and put first
		const own = team === playerTeam
		// [no-air] begin
		if (own) list.splice(Math.max(0, list.indexOf(playerDef.role)), 1)
		// [no-air] end
		// [air] if (own) list.splice(Math.max(0, list.indexOf(playerDef.aa ? 'medium' : playerDef.role)), 1)
		const slots = list.map((role) => candidates(nationOfTeam[team], role, playerDef.rating))
		// [air] // A battle with aircraft: one medium of each side is its anti-aircraft vehicle (the player's, if it is one)
		// [air] const aa = tanksOf(nationOfTeam[team]).filter((id) => TANKS[id].aa)
		// [air] if (airMode(mode) && aa.length && !(team === playerTeam && playerDef.aa)) {
		// [air] 	slots[Math.max(0, list.indexOf('medium'))] = aa
		// [air] }
		return own ? [[playerDef.id], ...slots] : slots
	})
	const rosters = options.map((slots) => slots.map((ids) => pickOne(ids)))
	for (let pass = 0; pass < MATCH.balancePasses; pass++) {
		const diff = ratingOf(rosters[0]) - ratingOf(rosters[1])
		if (Math.abs(diff) <= MATCH.ratingTolerance) break
		// The single swap (any bot slot, any vehicle allowed there) that brings the sums closest
		let best = Math.abs(diff)
		let swap: [team: number, slot: number, id: string] | null = null
		for (const [team, slots] of options.entries()) {
			for (const [slot, ids] of slots.entries()) {
				for (const id of ids) {
					const change = TANKS[id].rating - TANKS[rosters[team][slot]].rating
					const next = Math.abs(diff + (team === 0 ? change : -change))
					// Equal improvements are picked at random, so the same player vehicle does not always meet the same team
					if (next < best - 1e-6 || (swap && next === best && Math.random() < 0.5)) {
						best = next
						swap = [team, slot, id]
					}
				}
			}
		}
		if (!swap) break
		const [team, slot, id] = swap
		rosters[team][slot] = id
	}
	return rosters
}

/** Team composition and round flow. The player's team gets the player's tank plus bots that fill the composition. */
export class Match {
	phase: Phase = 'garage'
	timer = 0
	roundLeft = MATCH.roundTime
	winner: 0 | 1 | -1 | null = null
	outcome: Outcome = 'destroyed'
	round = 0
	mode: BattleMode = 'standard'
	/** Assault: the side holding the point. */
	defender: 0 | 1 = 0
	capture = new Capture([])
	/** The reserves and returning tanks of a mode with them (every one but the skirmish and the breakthrough). */
	reserves: Reserves | null = null
	/** The supply stations of the battle (`STATION`); null before the first one. */
	stations: Stations | null = null
	/** The breakthrough's front (sector, reserves, returning tanks); null in the other modes. */
	breakthrough: Breakthrough | null = null
	/** A breakthrough's front has moved to the next sector (the bases with it); `added`: s the clock got for it. */
	onSector?: (added: number) => void
	/** A breakthrough's clock ran out with the attack in the last circle: the overtime has begun (no more returns). */
	onOvertime?: () => void
	/** An assault's defence comes back here, behind its point (`assaultRear`). */
	private rear: { x: number; z: number } | null = null
	/** A mode with returns: the tanks whose wait ended in the last `update` (the game puts them back). */
	returning: Tank[] = []

	// [air] /** Vehicles may come back in their side's aircraft (not online yet: the ranked server turns it off). */
	// [air] aircraft = true
	/** Per person's vehicle: most enemies alive while it was the last of its team (the Kolobanov medal). */
	private readonly lastStands = new Map<Tank, number>()

	/** A hard battle (`BOTS.hard`): the bots facing the player are stronger. Rolled when the teams are built. */
	hard = false

	/**
	 * Build both teams. Returns the list with the player first. `level` is the level of the player's vehicle: the
	 * bots' vehicles, on both sides, are levelled around it and tuned at random (`botLevel`, `botBuild`); in a hard
	 * battle the other side's are above it. `hard`: whether it is one (rolled unless given: a test run has none).
	 * `ground`: the map's buildings and rocks, which nobody starts in (the defenders of an assault or a breakthrough
	 * start on a point among its houses).
	 */
	compose(
		playerDef: TankDef,
		terrain: Terrain,
		level = 1,
		hard = Math.random() < BOTS.hard.chance,
		ground?: Obstacles,
	): Tank[] {
		const playerTeam: 0 | 1 = playerDef.nation === 'ussr' ? 0 : 1
		this.enter(terrain)
		this.hard = hard
		const [lo, hi] = BOTS.hard.levels
		const above = () => cleanLevel(level) + lo + Math.floor(Math.random() * (hi - lo + 1))
		// [no-air] begin
		const rosters = pickRosters(playerDef, playerTeam)
		// [no-air] end
		// [air] const rosters = pickRosters(playerDef, playerTeam, terrain.mode)
		const tanks: Tank[] = []
		for (const team of [0, 1] as const) {
			const names = shuffled(BOT_NAMES[nationOfTeam[team]])
			rosters[team].forEach((id, i) => {
				if (team === playerTeam && i === 0)
					tanks.unshift(new Tank(playerDef, team, NAME_YOU, true, terrain.season))
				else {
					const lvl = this.hard && team !== playerTeam ? cleanLevel(above()) : botLevel(level)
					const def = tuned(TANKS[id], botBuild(lvl))
					tanks.push(new Tank(def, team, names[i % names.length], false, terrain.season))
				}
			})
		}
		this.placeTeams(tanks, terrain, ground)
		return tanks
	}

	/**
	 * The battle will be on `terrain`. A breakthrough starts in its first sector: the bases are moved there before the
	 * teams are placed.
	 */
	enter(terrain: Terrain) {
		this.breakthrough = terrain.mode === 'breakthrough' ? new Breakthrough(terrain) : null
	}

	/**
	 * Spawn in two rows at each base, facing the map's corner farthest from it: the way the camera looks on its flight
	 * before the battle (`CAMERA.intro`), so it comes down behind the tank with no turn.
	 */
	private placeTeams(tanks: Tank[], terrain: Terrain, ground?: Obstacles) {
		for (const team of [0, 1] as const) {
			const base = this.startOf(team, terrain)
			const cx = base.x > 0 ? -WORLD_HALF : WORLD_HALF
			const cz = base.z > 0 ? -WORLD_HALF : WORLD_HALF
			// The defenders of a breakthrough or an assault stand on their point: they face the attackers' start
			const foe = base !== terrain.bases[team] ? terrain.bases[1 - team] : null
			const yaw = foe ? Math.atan2(foe.x - base.x, foe.z - base.z) : Math.atan2(cx - base.x, cz - base.z)
			const rx = Math.cos(yaw)
			const rz = -Math.sin(yaw) // right of the facing direction
			// Places in the formation are dealt at random each battle (the player's too), artillery in the back row
			const { cols, colGap, rowGap } = MATCH.spawn
			const list = shuffled(tanks.filter((t) => t.team === team))
			list.sort((a, b) => (a.def.role === 'spg' ? 1 : 0) - (b.def.role === 'spg' ? 1 : 0))
			const taken: { x: number; z: number }[] = []
			list.forEach((t, i) => {
				const col = (i % cols) - (cols - 1) / 2
				const row = Math.floor(i / cols)
				const x = base.x + rx * col * colGap - Math.sin(yaw) * row * rowGap
				const z = base.z + rz * col * colGap - Math.cos(yaw) * row * rowGap
				// A blocked place in the rows: anywhere free near the base, clear of the tanks already placed
				const r = t.radius + 1
				const blocked = ground && ((px: number, pz: number) => walled(ground, px, pz, r))
				const free = terrain.passable(x, z) && !blocked?.(x, z)
				const spot = free ? { x, z } : terrain.findSpot(base.x, base.z, 35, taken, 10, blocked)
				taken.push(spot)
				t.spawn(spot.x, spot.z, yaw, terrain)
			})
		}
	}

	start(terrain: Terrain, zones: CaptureZone[]) {
		const { mode, defender } = terrain
		this.phase = 'countdown'
		this.timer = MATCH.countdown
		this.roundLeft = mode === 'breakthrough' ? BREAKTHROUGH.roundTime : MATCH.roundTime
		this.winner = null
		this.outcome = 'destroyed'
		this.mode = mode
		this.defender = defender
		this.capture = new Capture(zones, mode === 'frontline' || mode === 'breakthrough' || mode === 'encounter')
		this.reserves = mode === 'skirmish' || mode === 'breakthrough' ? null : new Reserves(mode, defender)
		this.stations = new Stations(terrain, zones, this.breakthrough)
		this.returning = []
		this.lastStands.clear()
		this.rear = mode === 'assault' ? assaultRear(terrain) : null
		this.round++
	}

	/** Mode, base capture and outcome for the debug log. */
	debugText(): string {
		const caps = this.capture.zones.map((z) => `${z.owner}:${Math.round(z.points)}/${z.capturing}`)
		const score = this.score
		const sector = this.breakthrough ? ` sector=${this.breakthrough.sector}` : ''
		const reserves = score ? ` reserves=${score.reserves.map(Math.round).join('/')}${sector}` : ''
		return `mode=${this.mode} capture=${caps.join(',')}${reserves} outcome=${this.outcome}`
	}

	/** Most enemies alive while `t`, a person's vehicle, was the last of its team. */
	lastStand(t: Tank): number {
		return this.lastStands.get(t) ?? 0
	}

	/** An online battle in the browser: the server's count of `t`'s last stand. */
	setLastStand(t: Tank, enemies: number) {
		this.lastStands.set(t, enemies)
	}

	/** `team` is down to one vehicle: a person's is making its last stand. */
	private standAlone(tanks: readonly Tank[], team: 0 | 1) {
		const last = tanks.find((t) => t.team === team && t.alive)
		if (!last?.isPlayer) return
		const enemies = tanks.filter((t) => t.team !== team && t.alive).length
		this.lastStands.set(last, Math.max(this.lastStand(last), enemies))
	}

	/** The player leaves the battle: their side loses it there and then. Returns false outside a battle. */
	forfeit(team: 0 | 1): boolean {
		if (this.phase !== 'battle') return false
		this.finish((1 - team) as 0 | 1, 'left')
		return true
	}

	private finish(winner: 0 | 1 | -1, outcome: Outcome) {
		this.winner = winner
		this.outcome = outcome
		this.phase = 'result'
		this.timer = MATCH.resultTime
	}

	/** Does this battle bring knocked-out tanks back? */
	get returns(): boolean {
		return this.reserves !== null || this.breakthrough !== null
	}

	/**
	 * A mode with returns: `t` is back at its base, its start or a point of its side, on a free spot (clear of the
	 * tanks, and of the buildings and rocks a point's natural ground may hold), facing the enemy, and for a moment
	 * nothing hurts it. False while its side has no place open (the game asks again next frame).
	 */
	respawn(t: Tank, tanks: readonly Tank[], w: WorldRefs): boolean {
		const terrain = w.terrain
		const base = this.returnBase(terrain, t.team)
		const enemy = terrain.bases[1 - t.team]
		// [no-air] begin
		const taken = tanks.filter((o) => o !== t && o.alive).map((o) => ({ x: o.pos.x, z: o.pos.z }))
		// [no-air] end
		// [air] const taken = tanks.filter((o) => o !== t && o.alive && !o.def.air).map((o) => ({ x: o.pos.x, z: o.pos.z }))
		let zone: ReturnType<Reserves['spawnZone']> = null
		let own: { x: number; z: number } = base
		if (this.reserves) zone = this.reserves.spawnZone(t, base, this.capture.zones, w.tanks)
		// A breakthrough: the attackers at their base (not while it is closed), the defenders behind the sector's point
		else if (this.breakthrough) {
			const place = this.breakthrough.spawnPlace(t, this.capture.zones, w.tanks)
			zone = place?.zone
			if (place && !place.zone) own = place
		}
		if (zone === undefined) return false
		this.reserves?.returned(t)
		this.breakthrough?.returned(t)
		// [no-air] begin
		const at = zone ?? own
		// [no-air] end
		// [air] // Into its side's aircraft, if it asked for it and it is free (it takes off over the base), or its own again
		// [air] if (this.aircraft) refitFor(t, tanks, this.mode)
		// [air] const at = t.def.air ? base : (zone ?? base)
		const reach = at === own ? MATCH.spawn.colGap * 3 : RETURNS.spawnRadius
		const r = t.radius + 1
		const blocked = (x: number, z: number) =>
			w.buildings.collideCircle(x, z, r, pushTmp) || w.props.rockAt(x, z, r) || w.props.treeAt(x, z, r)
		const spot = terrain.findSpot(at.x, at.z, reach, taken, MATCH.spawn.colGap, blocked)
		t.spawn(spot.x, spot.z, Math.atan2(enemy.x - spot.x, enemy.z - spot.z), terrain)
		t.shield = RETURNS.shield
		return true
	}

	/** Where `team` comes back when it comes back at its base: the base, or the place behind the point of an assault's defence. */
	private returnBase(terrain: Terrain, team: 0 | 1) {
		return (team === this.defender ? this.rear : null) ?? terrain.bases[team]
	}

	/** The player's wait for the return (null while the tank is in the battle, and in a skirmish). */
	respawnTicket(player: Tank, tanks: readonly Tank[], terrain: Terrain) {
		if (player.alive) return null
		const base = this.returnBase(terrain, player.team)
		const own = this.reserves?.ticket(player, base, this.capture.zones, tanks)
		if (own !== undefined) return own
		return this.breakthrough?.ticket(player, this.capture.zones, tanks) ?? null
	}

	/** The bars by the clock in a mode with reserves: what each side has left and what it started with. */
	get score(): { reserves: readonly [number, number]; full: readonly [number, number] } | null {
		return this.reserves ?? this.breakthrough
	}

	/** Where a side stands before the battle: its base, the defenders of an assault or a breakthrough on their point. */
	startOf(team: 0 | 1, terrain: Terrain): { x: number; z: number } {
		if (terrain.mode === 'assault' && team === terrain.defender) return terrain.neutrals[0] ?? terrain.bases[team]
		return this.breakthrough?.startAt(team) ?? terrain.bases[team]
	}

	/**
	 * Where a vehicle that joins the battle stands: at its side's start before the battle, and once it is under way
	 * where its side comes back (an assault's and a breakthrough's defenders behind their point, not on it among
	 * the attackers).
	 */
	entryOf(team: 0 | 1, terrain: Terrain): { x: number; z: number } {
		if (this.phase !== 'battle') return this.startOf(team, terrain)
		if (this.breakthrough && team !== this.breakthrough.attacker) return this.breakthrough.rearOf()
		return this.breakthrough ? this.startOf(team, terrain) : this.returnBase(terrain, team)
	}

	/**
	 * Seconds a bot waits at its start: rows leave one after another (the front row first) so the formation does not jam
	 * at the gate; the row is read from where the tank, just placed (`placeTeams`), stands behind the formation's front.
	 */
	departDelay(t: Tank, terrain: Terrain): number {
		const at = this.startOf(t.team, terrain)
		const behind = -((t.pos.x - at.x) * Math.sin(t.yaw) + (t.pos.z - at.z) * Math.cos(t.yaw))
		const row = Math.max(0, Math.round(behind / MATCH.spawn.rowGap))
		return row * MATCH.departRow + Math.random() * MATCH.departJitter
	}

	/** A knocked-out tank comes back now: a mode with returns, until a breakthrough's overtime. */
	get returnsNow(): boolean {
		return this.returns && !this.breakthrough?.overtime
	}

	/**
	 * A breakthrough's battle: the sector's circle taken moves the front on and adds `sectorTime` to the clock, never
	 * past `roundTime` (the last one ends the battle); the attackers out of reserves or out of time have lost; a side
	 * with no tank in the battle and its base of the sector closed (an enemy in its circle) has lost. The clock running
	 * out with an attacker in the last sector's circle starts the overtime (`Breakthrough.overtime`): no returns, a side
	 * with no tank left has lost, and the defence wins once no attacker is in the circle and their capture is knocked
	 * down, or the circle has had no attacker for `overtimeGrace`.
	 */
	private updateBreakthrough(dt: number, tanks: Tank[], front: Breakthrough) {
		this.capture.update(dt, tanks)
		this.returning = front.update(dt, tanks)
		const defender = (1 - front.attacker) as 0 | 1
		const zones = this.capture.zones
		const zone = front.zone(zones)
		const attackIn = () =>
			!!zone && tanks.some((t) => t.alive && t.team === front.attacker && inZone(zone, t.pos.x, t.pos.z))
		if (!front.overtime && this.roundLeft <= 0 && front.last && attackIn()) {
			front.overtime = true
			this.onOvertime?.()
		}
		const out = ([0, 1] as const).map(
			(team) =>
				!tanks.some((t) => t.team === team && t.alive) && (front.overtime || front.closed(team, zones, tanks)),
		)
		if (out[0] || out[1]) this.finish(out[0] && out[1] ? -1 : out[0] ? 1 : 0, 'destroyed')
		else if (zone?.owner === front.attacker) {
			if (front.advance(this.capture.zones)) {
				// The next sector comes with time of its own, the clock never past its start (an online client takes
				// the clock from the server)
				const added = Math.max(0, Math.min(BREAKTHROUGH.sectorTime, BREAKTHROUGH.roundTime - this.roundLeft))
				this.roundLeft += added
				this.onSector?.(added)
			} else this.finish(front.attacker, 'broken')
		} else if (front.overtime) {
			// Nobody comes back any more: the reserves count for nothing. The attack must stay in the circle: once
			// its capture is knocked down, or the circle has stood empty of it a moment (the capture would stand
			// still for good), the defence has held
			front.unheld = attackIn() ? 0 : front.unheld + dt
			if (front.unheld > 0 && (zone?.capturing !== front.attacker || front.unheld >= BREAKTHROUGH.overtimeGrace))
				this.finish(defender, 'defended')
		} else if (front.reserves[front.attacker] <= 0) this.finish(defender, 'reserves')
		else if (this.roundLeft <= 0) this.finish(defender, 'defended')
	}

	/**
	 * A battle with reserves: the reserves and the clock decide (an assault's capture too), and a side with no tank in
	 * the battle and no place of its own left to come back at has lost.
	 */
	private updateReserves(dt: number, tanks: Tank[], terrain: Terrain, front: Reserves) {
		const captured = this.capture.update(dt, tanks)
		this.returning = front.update(dt, tanks, this.capture)
		const [a, b] = front.reserves
		const out = ([0, 1] as const).map(
			(team) =>
				!tanks.some((t) => t.team === team && t.alive) &&
				!front.places(team, terrain.bases[team], this.capture.zones, tanks).length,
		)
		if (out[0] || out[1]) this.finish(out[0] && out[1] ? -1 : out[0] ? 1 : 0, 'destroyed')
		else if (captured !== null) this.finish(captured, 'capture')
		else if (a <= 0 || b <= 0) this.finish(a === b ? -1 : a <= 0 ? 1 : 0, 'reserves')
		else if (this.roundLeft <= 0) {
			if (this.mode === 'assault') return this.finish(this.defender, 'defended')
			// Whole points decide: a fraction of one is no lead
			const [ra, rb] = [Math.ceil(a), Math.ceil(b)]
			this.finish(ra === rb ? -1 : ra > rb ? 0 : 1, 'points')
		}
	}

	/** A skirmish: the last side standing wins; on time, the side with more vehicles left, then more hit points. */
	private updateSkirmish(tanks: Tank[]) {
		const alive = [0, 1].map((team) => tanks.filter((t) => t.team === team && t.alive).length)
		for (const team of [0, 1] as const) if (alive[team] === 1) this.standAlone(tanks, team)
		if (alive[0] === 0 || alive[1] === 0) {
			// Both sides gone in the same instant (a ram, two fires) is a draw
			this.finish(alive[0] === alive[1] ? -1 : alive[0] === 0 ? 1 : 0, 'destroyed')
		} else if (this.roundLeft <= 0) {
			const hp = [0, 1].map((team) => tanks.reduce((s, t) => s + (t.team === team && t.alive ? t.hp : 0), 0))
			const [a, b] = alive[0] === alive[1] ? hp : alive
			this.finish(a === b ? -1 : a > b ? 0 : 1, 'time')
		}
	}

	/** Advance the round clock; returns true when the phase changed this frame. */
	update(dt: number, tanks: Tank[], terrain: Terrain): boolean {
		if (this.phase === 'countdown') {
			this.timer -= dt
			if (this.timer <= 0) {
				this.phase = 'battle'
				return true
			}
			return false
		}
		if (this.phase === 'battle') {
			this.roundLeft -= dt
			// [no-air] begin
			this.stations?.update(dt, tanks)
			if (this.reserves) this.updateReserves(dt, tanks, terrain, this.reserves)
			else if (this.breakthrough) this.updateBreakthrough(dt, tanks, this.breakthrough)
			else this.updateSkirmish(tanks)
			// [no-air] end
			// [air] // An aircraft up takes no circle, gets nothing at a station and closes no place; shot down, it waits for
			// [air] // its return as any vehicle does
			// [air] const field = tanks.filter((t) => !(t.def.air && t.alive))
			// [air] this.stations?.update(dt, field)
			// [air] if (this.reserves) this.updateReserves(dt, field, terrain, this.reserves)
			// [air] else if (this.breakthrough) this.updateBreakthrough(dt, field, this.breakthrough)
			// [air] else this.updateSkirmish(field)
			return this.phase !== 'battle'
		}
		if (this.phase === 'result') {
			this.timer -= dt
			if (this.timer <= 0) {
				this.phase = 'garage'
				return true
			}
		}
		return false
	}
}
