import {
	BOT_NAMES,
	FRONTLINE,
	MATCH,
	TANKS,
	tanksOf,
	type BattleMode,
	type Nation,
	type Role,
	type TankDef,
} from '../config'
import { shuffled } from '../core/math'
import { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'

import { Capture, type CaptureZone } from './capture'
import { Frontline } from './frontline'

export type Phase = 'garage' | 'countdown' | 'battle' | 'result'
/**
 * Why the battle ended. A frontline ends with 'reserves' (a side's reserves ran out) or 'points' (time ran out: the
 * side with more reserves left).
 */
export type Outcome = 'destroyed' | 'capture' | 'time' | 'defended' | 'left' | 'reserves' | 'points'

const nationOfTeam: Nation[] = ['ussr', 'germany']

/** Vehicles of a role for one nation rated within the spread of `rating`, or the nearest-rated ones if none is. */
function candidates(nation: Nation, role: Role, rating: number): string[] {
	const pool = tanksOf(nation).filter((id) => TANKS[id].role === role)
	if (!pool.length) return tanksOf(nation).slice(0, 1)
	const off = (id: string) => Math.abs(TANKS[id].rating - rating)
	const near = pool.filter((id) => off(id) <= MATCH.ratingSpread)
	if (near.length) return near
	const best = Math.min(...pool.map(off))
	return pool.filter((id) => off(id) === best)
}

const ratingOf = (ids: string[]) => ids.reduce((sum, id) => sum + TANKS[id].rating, 0)

/**
 * Vehicle ids for both teams (the player's own vehicle first on its side). Both sides get the same roles; every bot
 * vehicle is rated near the player's, picked at random, then single swaps bring the two rating sums together.
 */
export function pickRosters(playerDef: TankDef, playerTeam: 0 | 1): string[][] {
	const roles: Role[] = []
	;(Object.keys(MATCH.composition) as Role[]).forEach((r) => {
		for (let i = 0; i < MATCH.composition[r]; i++) roles.push(r)
	})
	while (roles.length < MATCH.teamSize) roles.push(Math.random() < 0.5 ? 'medium' : 'heavy')
	const pick = (ids: string[]) => ids[Math.floor(Math.random() * ids.length)]
	const options = ([0, 1] as const).map((team) => {
		const list = roles.slice(0, MATCH.teamSize)
		// The player's side: the player's slot is taken out of its role and put first
		if (team === playerTeam) list.splice(Math.max(0, list.indexOf(playerDef.role)), 1)
		const slots = list.map((role) => candidates(nationOfTeam[team], role, playerDef.rating))
		return team === playerTeam ? [[playerDef.id], ...slots] : slots
	})
	const rosters = options.map((slots) => slots.map(pick))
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

/**
 * Seconds a bot waits at the base at the start: rows leave one after another (the front row first) so the formation
 * does not jam at the gate; the row is read from where the tank actually stands behind the base centre.
 */
export function departDelay(t: Tank, terrain: Terrain): number {
	const base = terrain.bases[t.team]
	const enemy = terrain.bases[1 - t.team]
	const l = Math.hypot(enemy.x - base.x, enemy.z - base.z) || 1
	const behind = -((t.pos.x - base.x) * (enemy.x - base.x) + (t.pos.z - base.z) * (enemy.z - base.z)) / l
	const row = Math.max(0, Math.round(behind / MATCH.spawn.rowGap))
	return row * MATCH.departRow + Math.random() * MATCH.departJitter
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
	/** Assault: the side holding its base. */
	defender: 0 | 1 = 0
	capture = new Capture([])
	/** The frontline's reserves and returning tanks; null in the other modes. */
	frontline: Frontline | null = null
	/** Frontline: the tanks whose wait ended in the last `update` (the game puts them back at their base). */
	returning: Tank[] = []
	/** Most enemies alive while the player was the last of their team (the Kolobanov medal). */
	lastStand = 0

	/** Build both teams. Returns the list with the player first. */
	compose(playerDef: TankDef, terrain: Terrain): Tank[] {
		const playerTeam: 0 | 1 = playerDef.nation === 'ussr' ? 0 : 1
		const rosters = pickRosters(playerDef, playerTeam)
		const tanks: Tank[] = []
		for (const team of [0, 1] as const) {
			const names = shuffled(BOT_NAMES[nationOfTeam[team]])
			rosters[team].forEach((id, i) => {
				if (team === playerTeam && i === 0) tanks.unshift(new Tank(playerDef, team, 'Вы', true, terrain.season))
				else tanks.push(new Tank(TANKS[id], team, names[i % names.length], false, terrain.season))
			})
		}
		this.placeTeams(tanks, terrain)
		return tanks
	}

	/** Spawn in two rows at each base, facing the enemy base. */
	private placeTeams(tanks: Tank[], terrain: Terrain) {
		for (const team of [0, 1] as const) {
			const base = terrain.bases[team]
			const enemy = terrain.bases[1 - team]
			const yaw = Math.atan2(enemy.x - base.x, enemy.z - base.z)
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
				const spot = terrain.passable(x, z) ? { x, z } : terrain.findSpot(base.x, base.z, 35, taken)
				taken.push(spot)
				t.spawn(spot.x, spot.z, yaw, terrain)
			})
		}
	}

	start(mode: BattleMode, defender: 0 | 1, zones: CaptureZone[]) {
		this.phase = 'countdown'
		this.timer = MATCH.countdown
		this.roundLeft = MATCH.roundTime
		this.winner = null
		this.outcome = 'destroyed'
		this.mode = mode
		this.defender = defender
		this.capture = new Capture(zones, mode === 'frontline')
		this.frontline = mode === 'frontline' ? new Frontline() : null
		this.returning = []
		this.lastStand = 0
		this.round++
	}

	/** Mode, base capture and outcome for the debug log. */
	debugText(): string {
		const caps = this.capture.zones.map((z) => `${z.owner}:${Math.round(z.points)}/${z.capturing}`)
		const reserves = this.frontline ? ` reserves=${this.frontline.reserves.map(Math.round).join('/')}` : ''
		return `mode=${this.mode} capture=${caps.join(',')}${reserves} outcome=${this.outcome}`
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

	/**
	 * A frontline: `t` is back at its base, on a free spot of the formation, facing the enemy, and for a moment
	 * nothing hurts it.
	 */
	respawn(t: Tank, tanks: readonly Tank[], terrain: Terrain) {
		const base = terrain.bases[t.team]
		const enemy = terrain.bases[1 - t.team]
		const taken = tanks.filter((o) => o !== t && o.alive).map((o) => ({ x: o.pos.x, z: o.pos.z }))
		const spot = terrain.findSpot(base.x, base.z, MATCH.spawn.colGap * 3, taken, MATCH.spawn.colGap)
		t.spawn(spot.x, spot.z, Math.atan2(enemy.x - base.x, enemy.z - base.z), terrain)
		t.shield = FRONTLINE.shield
	}

	/** A frontline's battle: no side is ever destroyed; the reserves and the clock decide. */
	private updateFrontline(dt: number, tanks: Tank[], front: Frontline) {
		this.capture.update(dt, tanks)
		this.returning = front.update(dt, tanks, this.capture)
		const [a, b] = front.reserves
		if (a <= 0 || b <= 0) this.finish(a === b ? -1 : a <= 0 ? 1 : 0, 'reserves')
		else if (this.roundLeft <= 0) {
			// Whole points decide: a fraction of one is no lead
			const [ra, rb] = [Math.ceil(a), Math.ceil(b)]
			this.finish(ra === rb ? -1 : ra > rb ? 0 : 1, 'points')
		}
	}

	/** Advance the round clock; returns true when the phase changed this frame. */
	update(dt: number, tanks: Tank[]): boolean {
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
			if (this.frontline) {
				this.updateFrontline(dt, tanks, this.frontline)
				return this.phase !== 'battle'
			}
			const alive = [0, 1].map((team) => tanks.filter((t) => t.team === team && t.alive).length)
			const player = tanks[0]
			if (player.alive && alive[player.team] === 1)
				this.lastStand = Math.max(this.lastStand, alive[1 - player.team])
			const captured = this.capture.update(dt, tanks)
			if (alive[0] === 0 || alive[1] === 0) {
				// Both sides gone in the same instant (a ram, two fires) is a draw
				this.finish(alive[0] === alive[1] ? -1 : alive[0] === 0 ? 1 : 0, 'destroyed')
			} else if (captured !== null) this.finish(captured, 'capture')
			else if (this.roundLeft <= 0) {
				// Time: the defence holds in an assault; otherwise the side with more tanks left takes it
				if (this.mode === 'assault') this.finish(this.defender, 'defended')
				else this.finish(alive[0] === alive[1] ? -1 : alive[0] > alive[1] ? 0 : 1, 'time')
			}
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
