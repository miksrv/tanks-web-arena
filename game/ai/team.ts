import { BOT_AI, SIGNALS, WORLD, WORLD_HALF } from '../config'
import { capturableBy, inZone, type CaptureZone } from '../match/capture'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'
import { MODE_AI, type LanePlan, type Stance, type TeamPlan } from './modes'
import { scatterNear, slopeAt } from './positions'
import { friendSpots } from './steering'
import { inReach } from './targeting'
import type { BotMode, Pt } from './types'
import { weightOf } from './weight'
import { pickOne as pick } from '../core/math'

/** A call to the artillery: the enemy marked (or, with none, the spot it watches), until when. */
interface ArtyCall {
	tank: Tank | null
	x: number
	z: number
	until: number
}

/** What the team needs to know about one of its bots, and the orders it can give it. */
export interface Member {
	readonly tank: Tank
	readonly mode: BotMode
	/** The enemy its gun is on, if any. */
	readonly target: Tank | null
	/** Go and stop the capture of `zone`. */
	defend(w: WorldRefs, zone: CaptureZone): void
	readonly capturing: boolean
	readonly defending: boolean
	/** On the player's order (it holds for a while whatever the team decides). */
	readonly onOrder: boolean
	/** Fell back hurt this round. */
	readonly fellBack: boolean
	/** Gone back to its base for shells. */
	readonly resupplying: boolean
}

// Prefer free crews to those already fighting. Keep AA on overwatch when another tank is close.
const responseTime = (z: CaptureZone, m: Member) =>
	zoneDist(z, m.tank) / m.tank.def.speed + (m.mode === 'engage' ? 12 : 0) + (m.tank.def.aa ? 8 : 0)
const zoneDist = (z: CaptureZone, t: Tank) => Math.hypot(z.x - t.pos.x, z.z - t.pos.z)

const pushTmp = { x: 0, z: 0 }

interface FrontEntry {
	tank: Tank
	progress: number
}

/**
 * The leading tanks of `list`: those within `straggler` of its furthest one. A tank far behind them (just back from
 * its base, gone astray) is not part of the front: nobody waits for it, and it does not pull the group's centre back.
 */
function head(list: readonly FrontEntry[]): FrontEntry[] {
	let lead = -Infinity
	for (const e of list) lead = Math.max(lead, e.progress)
	return list.filter((e) => e.progress >= lead - BOT_AI.team.straggler)
}

const meanProgress = (list: readonly FrontEntry[]) => list.reduce((s, e) => s + e.progress, 0) / list.length

/**
 * A spot of its own inside the circle `z` for `me`. A point's circle is natural ground with whatever the map has there,
 * so the spot is clear of buildings, rocks and trees, on gentle ground and away from the friends' spots, and behind
 * cover from the enemy's side when there is some (a building, a rock or a crest just toward the enemy base).
 */
export function spotInZone(w: WorldRefs, me: Tank, z: CaptureZone): Pt {
	const t = w.terrain
	const cfg = BOT_AI.zoneSpot
	const foe = t.bases[1 - me.team]
	const friends = friendSpots(w, me)
	let best: Pt | null = null
	let bs = -Infinity
	for (let i = 0; i < cfg.tries; i++) {
		const a = Math.random() * Math.PI * 2
		const d = Math.sqrt(Math.random()) * z.radius * cfg.reach
		const x = z.x + Math.cos(a) * d
		const zz = z.z + Math.sin(a) * d
		if (!t.passable(x, zz) || t.waterDepth(x, zz) > 0 || t.deckAt(x, zz) || slopeAt(t, x, zz) > cfg.maxSlope)
			continue
		if (w.buildings.collideCircle(x, zz, me.radius + 1, pushTmp)) continue
		if (w.props.rockAt(x, zz, me.radius) || w.props.treeAt(x, zz, me.radius)) continue
		// Cover: the line a few metres toward the enemy, at the height of the hull, is blocked
		const l = Math.hypot(foe.x - x, foe.z - zz) || 1
		const ex = x + ((foe.x - x) / l) * cfg.coverReach
		const ez = zz + ((foe.z - zz) / l) * cfg.coverReach
		const y = t.height(x, zz) + cfg.coverHeight
		const ey = t.height(ex, ez) + cfg.coverHeight
		const covered =
			!t.lineOfSight(x, y, zz, ex, ey, ez) ||
			w.buildings.blocksLos(x, y, zz, ex, ey, ez) ||
			w.props.blocksSegment(x, y, zz, ex, ey, ez)
		const crowded = friends.some((f) => Math.hypot(f.x - x, f.z - zz) < BOT_AI.positions.crowdDist)
		const s = (covered ? cfg.coverBonus : 0) - (crowded ? cfg.crowdPenalty : 0) + Math.random() * cfg.jitter
		if (s > bs) {
			bs = s
			best = { x, z: zz }
		}
	}
	return best ?? { x: z.x, z: z.z }
}

/**
 * The lanes of the strike groups for a tactic, out of `lanes` (ordered across the axis): one lane with one group, or
 * when the map has a single lane or the team too few tanks to split (`canSplit`).
 */
function chooseLanes(lanes: number[], plan: LanePlan, canSplit: boolean): number[] {
	const flanks = [lanes[0], lanes[lanes.length - 1]]
	const centre = lanes[Math.floor(lanes.length / 2)]
	if (plan.groups === 1 || !canSplit || lanes.length < 2) {
		if (plan.lanes === 'centre') return [centre]
		return [pick(plan.lanes === 'flank' || plan.lanes === 'flanks' ? flanks : lanes)]
	}
	if (plan.lanes === 'flanks') return flanks
	const a = plan.lanes === 'fork' ? pick(flanks) : pick(lanes)
	const b = plan.lanes === 'fork' && centre !== a ? centre : pick(lanes.filter((l) => l !== a))
	return [a, b]
}

/** Lane indices ordered across the axis (one flank, the middle, the other flank). */
function lanesAcross(w: WorldRefs): number[] {
	const { px, pz } = w.terrain.axis
	return w.terrain.lanes
		.map((l, i) => {
			const m = l[Math.floor(l.length / 2)]
			return { i, side: m.x * px + m.z * pz }
		})
		.sort((a, b) => a.side - b.side)
		.map((o) => o.i)
}

/**
 * One side's shared picture: the strike groups (mediums + heavies) and the lanes they take, how far up its lane each
 * group's assault (mediums) and the whole group have got, where each enemy was last seen, and the last enemy standing.
 * What varies by battle comes from the mode (`modes/`): the tactic picked for it (where the groups go), how the side
 * stands (`stance`), and, in a mode with objectives of its own, the plan that deals the bots over them (`plan`).
 */
export class TeamTactics {
	/** Lane (index into `terrain.lanes`) of each strike group. */
	readonly groupLanes: number[]
	/** Group the tank destroyers back up (and its lane). */
	readonly ambushGroup: number
	readonly ambushLane: number
	/** The enemy is down to `fewEnemies` of its strength. */
	fewEnemies = false
	/** Thinned out, or `lateTime` into the battle: no more waiting about, close in. */
	late = false
	/** The only enemy left alive (everyone hunts it), else null. */
	lastEnemy: Tank | null = null
	private readonly groupOf = new Map<Tank, number>()
	/** Per group: progress of each of its tanks still in the push (not falling back). */
	private fronts: FrontEntry[][] = []
	/** How many of the side's bots have their gun on each enemy. */
	private readonly aimed = new Map<Tank, number>()
	private readonly seen = new Map<Tank, { x: number; z: number; t: number }>()
	private timer = 0
	private start: number | null = null
	private enemyStart = 0
	/** Bots sent to break up a capture, until it is reset. */
	readonly defenders = new Set<Tank>()
	/** The enemy the player called everyone onto, and until when. */
	private focus: { tank: Tank; until: number } | null = null
	/**
	 * «Арта, сюда!» (Artillery, here!): the enemies marked for the artillery (or spots it watches), each until when; a
	 * few at once (`SIGNALS.artyCalls`), the newest last.
	 */
	private arty: ArtyCall[] = []
	/** The tactic of this battle (its id in the mode's `tactics.ts`). */
	readonly tactic: string
	/** How the side stands in this battle, by its mode. */
	readonly stance: Stance
	/** The mode's plan for its own objectives (its points or circle); null in a mode without one («Рубеж», a skirmish). */
	readonly plan: TeamPlan | null

	constructor(
		readonly team: 0 | 1,
		w: WorldRefs,
		bots: readonly Tank[],
	) {
		const brief = MODE_AI[w.terrain.mode].brief(team, w)
		this.tactic = brief.tactic
		this.stance = brief.stance
		this.plan = brief.plan
		const strike = bots.filter((t) => t.def.role === 'medium' || t.def.role === 'heavy')
		this.groupLanes = chooseLanes(lanesAcross(w), brief.lanes, strike.length >= 3)
		// Deal the mediums, then the heavies, so each group gets a share of both
		const n = this.groupLanes.length
		let k = Math.floor(Math.random() * n)
		for (const role of ['medium', 'heavy'] as const) {
			for (const t of strike) if (t.def.role === role) this.groupOf.set(t, k++ % n)
		}
		this.ambushGroup = Math.floor(Math.random() * n)
		this.ambushLane = this.groupLanes[this.ambushGroup]
	}

	/**
	 * A vehicle of the side left the battle and `fresh` stands in its place (a person came in on their own): it takes
	 * the old one's strike group, or is dealt one if the old one had none, so a bot that drives it later has a lane.
	 */
	adopt(old: Tank, fresh: Tank) {
		const g = this.groupOf.get(old)
		this.groupOf.delete(old)
		this.defenders.delete(old)
		if (fresh.def.role !== 'medium' && fresh.def.role !== 'heavy') return
		this.groupOf.set(fresh, g ?? Math.floor(Math.random() * this.groupLanes.length))
	}

	/**
	 * A mode without a plan («Рубеж»): an enemy stands in our base, which nobody can take but which it closes to our
	 * returns. The quickest available bots go back to it (artillery never does), `defenders` of them at least,
	 * and as many as it takes to outweigh the enemies in it (ratings summed, `weightOf`); they are released once it is
	 * clear.
	 */
	private defendBases(w: WorldRefs, members: readonly Member[]) {
		const intruders = (z: CaptureZone) =>
			w.tanks.filter((t) => t.alive && t.team !== this.team && inZone(z, t.pos.x, t.pos.z))
		// A base nobody can take is still threatened by an enemy standing in it: it closes the base to our returns
		const invaded = (z: CaptureZone) => z.fixed && z.owner === this.team && intruders(z).length > 0
		for (const z of w.zones) {
			const threatened = (z.capturing !== null && z.capturing !== this.team && z.points > 0) || invaded(z)
			if (!threatened) continue
			const need = weightOf(intruders(z))
			// A defender that fell back hurt or sits on a broken track is not on its way: it is let go and another one
			// goes (kept, it would stay a defender after the repair, next to its replacement)
			for (const m of members)
				if (this.defenders.has(m.tank) && !onTheWay(m) && !m.onOrder) this.defenders.delete(m.tank)
			const sent = members.filter((m) => this.defenders.has(m.tank) && onTheWay(m)).map((m) => m.tank)
			let count = sent.length
			let weight = weightOf(sent)
			const free = members
				.filter((m) => onTheWay(m) && !this.defenders.has(m.tank) && m.tank.def.role !== 'spg')
				// Break a distant duel if nobody else can reopen the base. Do not redirect player orders.
				.filter((m) => !m.onOrder)
				.sort((a, b) => responseTime(z, a) - responseTime(z, b))
			for (const m of free) {
				if (count >= BOT_AI.team.defenders && weight > need) break
				this.defenders.add(m.tank)
				m.defend(w, z)
				count++
				weight += m.tank.def.rating
			}
		}
		// No capture left: release the defenders, except those the player sent back until their order runs out
		if (w.zones.every((z) => (z.points <= 0 || z.capturing === this.team) && !invaded(z))) {
			const ordered = new Set(members.filter((m) => m.onOrder && m.tank.alive).map((m) => m.tank))
			for (const t of this.defenders) if (!ordered.has(t)) this.defenders.delete(t)
		}
	}

	/** The player's "attack that one": everyone who can see it prefers it for a while. */
	focusOn(t: Tank, until: number) {
		this.focus = { tank: t, until }
	}

	/**
	 * «Арта, сюда!»: the artillery puts `t` first (or, with no tank, the enemy that shows up nearest the spot). A new
	 * call on the same tank takes the old one's place; beyond `SIGNALS.artyCalls` the oldest goes.
	 */
	artyOn(t: Tank | null, at: { x: number; z: number }, until: number) {
		this.arty = this.arty.filter((a) => !t || a.tank !== t)
		this.arty.push({ tank: t, x: at.x, z: at.z, until })
		if (this.arty.length > SIGNALS.artyCalls) this.arty.shift()
	}

	/** The calls to the artillery that hold (their target, if they had one, still lives). */
	artyCalls(time: number): readonly ArtyCall[] {
		if (this.arty.some((a) => time >= a.until || (a.tank && !a.tank.alive)))
			this.arty = this.arty.filter((a) => time < a.until && (!a.tank || a.tank.alive))
		return this.arty
	}

	/**
	 * The called-out target of the gun `me`: of the calls that hold, the newest whose target is seen now and in its
	 * reach (the marked tank, or the visible enemy nearest the spot).
	 */
	artyTarget(w: WorldRefs, me: Tank, time: number): Tank | null {
		const calls = this.artyCalls(time)
		for (let i = calls.length - 1; i >= 0; i--) {
			const t = this.calledForArty(w, calls[i], time)
			if (t && inReach(me, Math.hypot(t.pos.x - me.pos.x, t.pos.z - me.pos.z))) return t
		}
		return null
	}

	private calledForArty(w: WorldRefs, a: ArtyCall, time: number): Tank | null {
		if (a.tank) return Spotting.visibleTo(this.team, a.tank, time) ? a.tank : null
		let best: Tank | null = null
		let bd: number = SIGNALS.artyNear
		for (const t of w.tanks) {
			if (t.team === this.team || !t.alive || !Spotting.visibleTo(this.team, t, time)) continue
			const d = Math.hypot(t.pos.x - a.x, t.pos.z - a.z)
			if (d < bd) {
				bd = d
				best = t
			}
		}
		return best
	}

	/** The called-out target, while the call holds and it lives. */
	focused(time: number): Tank | null {
		const f = this.focus
		return f && f.tank.alive && time < f.until ? f.tank : null
	}

	/** The nearest base `me` could take, or null (artillery never captures). */
	zoneToTake(w: WorldRefs, me: Tank): CaptureZone | null {
		if (me.def.gun.howitzer) return null
		let best: CaptureZone | null = null
		for (const z of w.zones) {
			if (!capturableBy(z, this.team)) continue
			if (!best || zoneDist(z, me) < zoneDist(best, me)) best = z
		}
		return best
	}

	/** Chance that an idle bot goes for the base rather than for the enemy. */
	captureChance(w: WorldRefs): number {
		const mode = w.terrain.mode
		return Math.max(BOT_AI.team.captureChance[mode], this.late ? BOT_AI.team.captureChanceLate[mode] : 0)
	}

	/** Lane for `t`: its group's (the first group's for anyone outside the strike groups). */
	laneOf(t: Tank): number {
		return this.groupLanes[this.groupOf.get(t) ?? 0]
	}

	/** Metres from our base toward the enemy base along the layout axis. */
	progress(w: WorldRefs, x: number, z: number): number {
		const own = w.terrain.bases[this.team]
		const { dx, dz } = w.terrain.axis
		const f = this.team === 0 ? 1 : -1
		return ((x - own.x) * dx + (z - own.z) * dz) * f
	}

	/**
	 * The clock got `seconds` more (a breakthrough's sector taken): `lateTime` is counted from the start, so the start
	 * moves on with it and the closing in still comes `finalPush` before the end.
	 */
	extend(seconds: number) {
		if (this.start !== null) this.start += seconds
	}

	/** Teammates with their gun on `o`, not counting the asker (`mine`: it is the asker's target too). */
	aimedAt(o: Tank, mine: boolean): number {
		return (this.aimed.get(o) ?? 0) - (mine ? 1 : 0)
	}

	update(w: WorldRefs, members: readonly Member[], time: number, dt: number) {
		this.aimed.clear()
		for (const m of members) {
			if (m.tank.alive && m.target) this.aimed.set(m.target, (this.aimed.get(m.target) ?? 0) + 1)
		}
		for (const o of w.tanks) {
			// A wreck is no lead: where a tank was lost is not where it is when it comes back
			if (!o.alive) this.seen.delete(o)
			if (o.team !== this.team && o.alive && o.spottedBy[this.team]) {
				const s = this.seen.get(o)
				if (!s) this.seen.set(o, { x: o.pos.x, z: o.pos.z, t: time })
				else {
					s.x = o.pos.x
					s.z = o.pos.z
					s.t = time
				}
			}
		}
		if (this.plan) {
			this.updateWithPlan(this.plan, w, members, time, dt)
			return
		}
		this.timer -= dt
		if (this.timer > 0) return
		this.timer = BOT_AI.team.updateInterval
		const enemies = w.tanks.filter((o) => o.team !== this.team && o.alive)
		// Only where nobody comes back (a skirmish) is a lone enemy the last one, and a thinned side thinned for good
		const final = w.terrain.mode === 'skirmish'
		this.lastEnemy = final && enemies.length === 1 ? enemies[0] : null
		if (this.start === null) {
			this.start = time
			this.enemyStart = enemies.length
		}
		this.fewEnemies = final && enemies.length <= Math.ceil(this.enemyStart * BOT_AI.team.fewEnemies)
		this.late = this.fewEnemies || time - this.start > this.stance.lateTime
		this.defendBases(w, members)
		this.updateFronts(w, members)
	}

	/**
	 * A mode with a plan of its own (frontline, encounter, assault, breakthrough): nobody is ever the last enemy and no
	 * side is thinned out for good (tanks come back), so there is no hunt and no scouts' raid; the plan deals the bots
	 * over its objectives, and after the stance's `lateTime` everyone closes in.
	 */
	private updateWithPlan(plan: TeamPlan, w: WorldRefs, members: readonly Member[], time: number, dt: number) {
		this.start ??= time
		this.late = time - this.start > this.stance.lateTime
		// Bots the player sent to a base stay its defenders only while the order holds
		for (const m of members)
			if (this.defenders.has(m.tank) && !(m.onOrder && m.tank.alive)) this.defenders.delete(m.tank)
		plan.update(w, members, time, dt)
		this.timer -= dt
		if (this.timer > 0) return
		this.timer = BOT_AI.team.updateInterval
		this.updateFronts(w, members)
	}

	/**
	 * Where each group's pushing vehicles stand along its lane; crews on a supply run do not set the pace of a column.
	 */
	private updateFronts(w: WorldRefs, members: readonly Member[]) {
		this.fronts = this.groupLanes.map(() => [])
		for (const m of members) {
			const g = this.groupOf.get(m.tank)
			if (g === undefined || !m.tank.alive || m.resupplying) continue
			if (!this.plan && (m.mode === 'retreat' || m.fellBack || m.defending)) continue
			this.fronts[g].push({ tank: m.tank, progress: this.progress(w, m.tank.pos.x, m.tank.pos.z) })
		}
	}

	/** Mean progress of the leading mediums of `me`'s group still pushing (`head`); null with none left. */
	assaultFront(me: Tank): number | null {
		const g = this.groupOf.get(me)
		const a = g === undefined ? [] : (this.fronts[g] ?? []).filter((f) => f.tank.def.role === 'medium')
		return a.length ? meanProgress(head(a)) : null
	}

	/** Mean progress of the leading tanks of the rest of `me`'s group (null when `me` is on its own). */
	groupFrontWithout(me: Tank): number | null {
		const g = this.groupOf.get(me)
		const others = g === undefined ? [] : (this.fronts[g] ?? []).filter((f) => f.tank !== me)
		return others.length ? meanProgress(head(others)) : null
	}

	/** Mean position of group `g`'s leading tanks still in the push; null when none are left. */
	groupCentre(g: number): Pt | null {
		const f = head(this.fronts[g] ?? [])
		if (!f.length) return null
		return {
			x: f.reduce((s, e) => s + e.tank.pos.x, 0) / f.length,
			z: f.reduce((s, e) => s + e.tank.pos.z, 0) / f.length,
		}
	}

	/** Centre of the strike group furthest up the map (where the scouts work ahead of). */
	leadCentre(): Pt | null {
		let best = -1
		let bp = -Infinity
		this.fronts.forEach((f, g) => {
			const p = f.length ? meanProgress(head(f)) : -Infinity
			if (p > bp) {
				bp = p
				best = g
			}
		})
		return best < 0 ? null : this.groupCentre(best)
	}

	/** An enemy self-propelled gun still alive (the one seen most recently first), if any. */
	enemyArtillery(w: WorldRefs): Tank | null {
		const spgs = w.tanks.filter((o) => o.team !== this.team && o.alive && o.def.role === 'spg')
		spgs.sort((a, b) => (this.seen.get(b)?.t ?? -1) - (this.seen.get(a)?.t ?? -1))
		return spgs[0] ?? null
	}

	/** Where the team last saw `o` and when; null if never. */
	lastSighting(o: Tank) {
		return this.seen.get(o) ?? null
	}

	/** The enemy seen most recently (alive), if any sighting is still fresh. */
	freshestSighting(w: WorldRefs, time: number): Tank | null {
		let best: Tank | null = null
		let bt = time - BOT_AI.team.leadFresh
		for (const o of w.tanks) {
			const s = o.alive && o.team !== this.team ? this.seen.get(o) : undefined
			if (s && s.t > bt) {
				bt = s.t
				best = o
			}
		}
		return best
	}

	/**
	 * Next place for a hunter to look for `prey`: around where it was last seen (each bot on its own bearing), or,
	 * with no fresh lead, anywhere on the enemy's half of the map.
	 */
	searchPoint(w: WorldRefs, prey: Tank | null, slot: number, slots: number, time: number): Pt {
		// Search inside the playable ground, never up in the mountains round the edge
		const half = WORLD_HALF - WORLD.mountainBand - 10
		const s = prey && this.lastSighting(prey)
		if (s && time - s.t < BOT_AI.team.leadFresh) {
			const a = (slot / Math.max(1, slots)) * Math.PI * 2 + Math.random() * 0.8
			// Start near the report and widen the search as it ages. Keep one hunter on the last position.
			const age = Math.min(1, (time - s.t) / BOT_AI.team.leadFresh)
			const r = slot === 0 ? 0 : 35 + age * 100 + Math.random() * 35
			return scatterNear(w.terrain, s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, 30, half)
		}
		const enemy = w.terrain.bases[1 - this.team]
		const { px, pz } = w.terrain.axis
		const side = (slot / Math.max(1, slots - 1) - 0.5) * 2 * half * 0.8 + (Math.random() - 0.5) * 120
		const k = Math.random() * 0.7 // from the enemy base back toward the middle
		const x = enemy.x * (1 - k) + px * side
		const z = enemy.z * (1 - k) + pz * side
		return scatterNear(w.terrain, x, z, 60, half)
	}
}

/** A defender still heading for (or holding) the base: alive, not falling back, not on a broken track. */
function onTheWay(m: Member): boolean {
	return m.tank.alive && !m.resupplying && m.mode !== 'retreat' && m.tank.tracked <= 0
}
