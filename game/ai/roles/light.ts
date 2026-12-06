import { BOT_AI, COAST, WORLD, WORLD_HALF } from '../../config'
import type { CaptureZone } from '../../match/capture'
import { Spotting } from '../../match/spotting'
import type { Tank, WorldRefs } from '../../tank/tank'
import { vantage } from '../positions'
import { offsetOnAxis, pickLane, routeAcross, watchPoint } from '../routes'
import { friendSpots } from '../steering'
import { reachOf } from '../targeting'
import type { TeamTactics } from '../team'
import type { Pt } from '../types'
import { underFire } from '../weight'
import { fallBackWhenHurt, joinFight } from './common'
import type { Bot, Frame, RoleAi, RoundPlan } from './types'

const cfg = BOT_AI.roles.light
const pcfg = cfg.passBy

/** Seen enemies other than `t` within `r` of `p`. */
function othersNear(w: WorldRefs, me: Tank, t: Tank, p: Pt, r: number, time: number): number {
	let n = 0
	for (const o of w.tanks) {
		if (o === t || !o.alive || o.team === me.team || !Spotting.visibleTo(me.team, o, time)) continue
		if (Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < r) n++
	}
	return n
}

/**
 * A scout aims for tracks and, beyond its harassing range, saves its shots for them, unless it hunts the last enemy or
 * is seen already with the enemy on top of it.
 */
const holdsFire = (bot: Bot, f: Frame) =>
	!bot.hunting && !(bot.tank.spottedBy[1 - bot.tank.team] && f.enemyNear < cfg.danger)

const rand = (k: number) => (Math.random() - 0.5) * k

/** What the scout is about: `fresh` = just out of the base in a frontline, nothing chosen yet. */
type Phase = 'scout' | 'fresh' | 'flank' | 'raid' | 'prowl'

/**
 * Light tank — the scout. It never takes a straight fight, but it never stops shooting either: at anything it sees
 * within `snapRange` it fires on the move as fast as the gun loads, at a track when one shows (`gunner.ts`), and
 * keeps driving; farther off it waits for a track. It moves off at once after a hit or an enemy getting close. Most battles it plays dirty (`sneakChance`): round the edge of the map into the enemy
 * rear, for their artillery first, then from one hiding spot to another back there, lighting up whoever passes. The
 * other battles it scouts from lookout to lookout ahead of its team's leading strike group, and goes for the rear
 * only once the enemy is thinned out. In a frontline it is always the sneak, and takes any point nobody guards on the
 * way: a flank one first, another one if the enemy turns up there before it.
 *
 * A lone enemy close by it drives past (`passBy`): along its side at a distance and on beyond, never stopping,
 * shooting at the running gear or wherever its gun goes through as fast as it loads. A target with others near it
 * it leaves alone.
 */
export class LightAi implements RoleAi {
	private pause = 0
	private slipCooldown = 0
	private raidReplan = 0
	private raidRest = 0
	private pointCheck = 0
	private phase: Phase = 'scout'
	/** The side of the map it works round (+1 / −1 across the layout axis). */
	private side = 1
	/** A frontline point it is taking on its own. */
	private point: CaptureZone | null = null
	/** The lone target it is driving past, and s before it may drive past one again. */
	private prey: Tank | null = null
	private preyRest = 0

	/** Raiding the enemy rear: the enemy is thinned out (but not down to the last tank: then everyone hunts). */
	static raiding(tac: TeamTactics) {
		return tac.fewEnemies && !tac.lastEnemy
	}

	plan(w: WorldRefs, bot: Bot): RoundPlan {
		this.pause = this.slipCooldown = this.raidReplan = this.raidRest = this.pointCheck = 0
		this.point = this.prey = null
		this.preyRest = 0
		const me = bot.tank
		const t = w.terrain
		// Round either side; on a coast map, the landward one
		const edge = this.edge()
		this.side = Math.random() < 0.5 ? 1 : -1
		if (t.seaward(t.axis.px * edge * this.side, t.axis.pz * edge * this.side) > COAST.start - 60)
			this.side = -this.side
		if (bot.tactics.plan) {
			// The first `think` picks a point to take, or the way round
			this.phase = 'fresh'
			return { mode: 'hold', path: [], holdSpot: { x: me.pos.x, z: me.pos.z } }
		}
		if (Math.random() < cfg.sneakChance) {
			this.phase = 'flank'
			return { mode: 'advance', path: this.wayRound(w, bot), holdSpot: null }
		}
		this.phase = 'scout'
		// First lookout: high ground just past the middle of a lane
		const lane = pickLane(w, me.team, null)
		const mid = lane[Math.floor(lane.length * 0.5)]
		const ahead = lane[Math.floor(lane.length * 0.75)]
		const goal = { x: mid.x + rand(120), z: mid.z + rand(120) }
		const holdSpot = vantage(w, goal, 70, { bushes: true, watch: watchPoint(t, ahead) })
		return { mode: 'advance', path: [lane[1], ...routeAcross(t, lane[1], holdSpot)], holdSpot }
	}

	/** The enemy artillery whenever it is in sight and in reach. */
	preferTarget(bot: Bot, w: WorldRefs, time: number): Tank | null {
		const arty = bot.tactics.enemyArtillery(w)
		const ok = arty && Spotting.visibleTo(bot.tank.team, arty, time) && bot.dist(arty) <= reachOf(bot.tank)
		return ok ? arty : null
	}

	think(bot: Bot, f: Frame) {
		const { w, dt } = f
		const tac = bot.tactics
		const me = bot.tank
		this.slipCooldown -= dt
		this.raidReplan -= dt
		this.raidRest -= dt
		this.pointCheck -= dt
		this.preyRest -= dt
		// Its own point is taken, or a fight took it off it
		if (this.point && (this.point.owner === me.team || !bot.capturing)) {
			// Taken: it looks for the next one at once
			if (this.point.owner === me.team) this.pointCheck = 0
			this.point = null
			bot.dropCapture()
			this.sideFromHere(bot, w)
		}
		const thinned = LightAi.raiding(tac)
		// Taking or defending a base, or on the player's order, it is no scout for now: it stays put and shoots freely
		const sent = (bot.onObjective && !this.point) || bot.defending
		this.fireDiscipline(bot, f, thinned, sent)
		if (this.passBy(bot, f, sent)) return
		if (bot.mode === 'retreat' || bot.mode === 'hunt' || bot.mode === 'engage' || sent) return
		if (this.takePoints(bot, f)) return
		// Fallen back hurt: it stays where it found cover (it still slips away from fire), no raid, no new lookout
		if (!bot.fellBack && this.goRound(bot, f, thinned)) return
		// Its own shots do not send it off: it fires all the time, and keeps going where it was going
		const threat = (f.hurt || f.enemyNear < cfg.danger) && this.slipCooldown <= 0
		if (threat) {
			const from = bot.target ?? (me.lastHitBy?.alive ? me.lastHitBy : null)
			if (from) this.slipAway(bot, w, from.pos)
			return
		}
		this.wander(bot, w, dt)
	}

	/**
	 * Drive past a lone target in reach: a route along its side, `side` m off it, and on `beyond` m past it, firing
	 * all the way. It gives that up when others turn up near it or the scout gets hurt. True while driving past.
	 */
	private passBy(bot: Bot, f: Frame, sent: boolean): boolean {
		const { w, time } = f
		const me = bot.tank
		const t = bot.target
		const lone = (o: Tank) =>
			bot.hunting ||
			(othersNear(w, me, o, o.pos, pcfg.crowd, time) === 0 &&
				othersNear(w, me, o, me.pos, pcfg.crowd, time) === 0)
		if (this.prey) {
			const prey = this.prey
			const over = !prey.alive || sent || !!this.point || bot.mode === 'retreat' || bot.pathDone
			if (!over && me.hpFrac >= pcfg.leaveHp && lone(prey)) return true
			this.prey = null
			this.preyRest = pcfg.cooldown
			// Driven past it: on to the next lookout; trouble on the way: off out of its reach
			if (!over && prey.alive) this.slipAway(bot, w, prey.pos)
			return false
		}
		if (!t || sent || this.point || this.preyRest > 0) return false
		if (bot.mode !== 'advance' && bot.mode !== 'hold') return false
		if (bot.dist(t) > pcfg.start || me.hpFrac < pcfg.hp || !lone(t)) return false
		this.prey = t
		bot.dropCapture()
		bot.setPath(this.wayPast(w, me, t), null)
		bot.mode = 'advance'
		return true
	}

	/** Past `t` on the side we are already on (across its line from us), and on beyond it. */
	private wayPast(w: WorldRefs, me: Tank, t: Tank): Pt[] {
		const dx = t.pos.x - me.pos.x
		const dz = t.pos.z - me.pos.z
		const l = Math.hypot(dx, dz) || 1
		const ux = dx / l
		const uz = dz / l
		// Its side toward the way we face, so the scout need not turn across its nose
		const side = me.fx * -uz + me.fz * ux >= 0 ? 1 : -1
		const at = (along: number, off: number): Pt =>
			w.terrain.findSpot(t.pos.x + ux * along - uz * off * side, t.pos.z + uz * along + ux * off * side, 15)
		const by = at(0, pcfg.side)
		const out = at(pcfg.beyond, pcfg.side * 1.5)
		const from = { x: me.pos.x, z: me.pos.z }
		return [...routeAcross(w.terrain, from, by), ...routeAcross(w.terrain, by, out)]
	}

	/** When it shoots and when it fights: harassing fire while it is the scout; a straight fight only for artillery. */
	private fireDiscipline(bot: Bot, f: Frame, thinned: boolean, sent: boolean) {
		const arty = bot.target?.def.role === 'spg'
		const stealth = !thinned && !sent && !this.point && !arty && !this.prey && holdsFire(bot, f)
		bot.gunner.trackHunter = stealth
		// Whatever it is doing, it shoots on the move and does not wait for the reticle, at the running gear or
		// where its shell goes through
		bot.gunner.snapShots = true
		bot.gunner.weakSpots = true
		// In a frontline a lost tank is back in a moment: nobody creeps off hurt
		if (!bot.tactics.plan) fallBackWhenHurt(bot, f)
		// It fights only once the enemy is thinned out, or to get at the enemy artillery
		if (bot.target && (thinned || arty)) joinFight(bot, cfg.contactRange, true)
		// The end of a route is no reason for a straight fight either
		const fights = thinned || arty || sent || bot.hunting || !!this.prey
		if (bot.mode === 'engage' && !fights) bot.mode = bot.pathDone ? 'hold' : 'advance'
	}

	/**
	 * A frontline: a point nobody guards is the scout's to take. On the way there, or in its circle, it gives the
	 * point up as soon as the enemy is in it or within shot of it (`underFire`), and looks for another one or goes on
	 * round to the enemy rear. True while a point is its business.
	 */
	private takePoints(bot: Bot, f: Frame): boolean {
		const front = bot.tactics.plan
		if (!front) return false
		if (this.point) {
			if (!underFire(f.w, bot.tank.team, this.point, f.time)) return true
			this.point = null
			this.pointCheck = 0
			bot.dropCapture()
		}
		if (this.pointCheck > 0) return false
		this.pointCheck = cfg.pointCheck
		const z = front.freePoint(f.w, bot.tank, f.time)
		if (!z) return false
		this.point = z
		bot.occupy(f.w, z)
		return true
	}

	/**
	 * The way round and what follows it: round the edge, onto their artillery, then lurking in their rear (and back
	 * onto the artillery when it shows up again). With the enemy thinned out, any scout raids. True while it is on
	 * such a move; false when it is free to wander (or slip away from a threat).
	 */
	private goRound(bot: Bot, f: Frame, thinned: boolean): boolean {
		const { w } = f
		const tac = bot.tactics
		if (thinned) {
			if (!this.raid(bot, f)) bot.seek(w, f.time)
			return true
		}
		if (this.phase === 'scout') return false
		if (this.phase === 'fresh') this.startRound(bot, w)
		if (this.phase === 'flank') {
			if (!bot.pathDone) return true
			// A point taken on the way ended the route short: on round from here
			if (this.along(w, bot) < 0.7) {
				this.startRound(bot, w)
				return true
			}
			this.phase = 'raid'
		}
		if (this.phase === 'prowl' && this.raidRest <= 0 && tac.enemyArtillery(w)) this.phase = 'raid'
		if (this.phase === 'raid') {
			if (this.raid(bot, f)) return true
			this.raidRest = cfg.raidRest
			this.phase = 'prowl'
			this.pause = 0
		}
		return false
	}

	/** A point taken on one flank: the way round goes on along that flank's edge (never out to sea). */
	private sideFromHere(bot: Bot, w: WorldRefs) {
		const t = w.terrain
		const across = bot.tank.pos.x * t.axis.px + bot.tank.pos.z * t.axis.pz
		if (Math.abs(across) < cfg.flank / 2) return
		const side = Math.sign(across)
		const edge = this.edge()
		if (t.seaward(t.axis.px * edge * side, t.axis.pz * edge * side) <= COAST.start - 60) this.side = side
	}

	/** How far across the map from the edge of the playable ground the way round runs. */
	private edge(): number {
		return WORLD_HALF - WORLD.mountainBand - cfg.edgeMargin
	}

	/** Share of the way from our base to theirs the scout has covered. */
	private along(w: WorldRefs, bot: Bot): number {
		const me = bot.tank
		const own = w.terrain.bases[me.team]
		const enemy = w.terrain.bases[1 - me.team]
		const lx = enemy.x - own.x
		const lz = enemy.z - own.z
		return ((me.pos.x - own.x) * lx + (me.pos.z - own.z) * lz) / (lx * lx + lz * lz || 1)
	}

	private startRound(bot: Bot, w: WorldRefs) {
		bot.dropCapture()
		bot.setPath(this.wayRound(w, bot), null)
		bot.mode = 'advance'
		this.phase = 'flank'
	}

	/** Along the edge of the map on `side`, past the fighting in the middle, to a spot beside the enemy base. */
	private wayRound(w: WorldRefs, bot: Bot): Pt[] {
		const t = w.terrain
		const me = bot.tank
		const own = t.bases[me.team]
		const enemy = t.bases[1 - me.team]
		const { px, pz } = t.axis
		const across = this.side * this.edge()
		const here = this.along(w, bot)
		const onEdge = (k: number): Pt => {
			const x = own.x + (enemy.x - own.x) * k
			const z = own.z + (enemy.z - own.z) * k
			const off = across - (x * px + z * pz)
			return t.findSpot(x + px * off, z + pz * off, 40)
		}
		const rear = t.findSpot(enemy.x + px * this.side * 70, enemy.z + pz * this.side * 70, 30)
		const stops = [...[0.3, 0.8].filter((k) => k > here + 0.1).map(onEdge), rear]
		const path: Pt[] = []
		let from: Pt = { x: me.pos.x, z: me.pos.z }
		for (const p of stops) {
			path.push(...routeAcross(t, from, p))
			from = p
		}
		return path
	}

	/** At a lookout (or holding): after a pause, on to the next one. */
	private wander(bot: Bot, w: WorldRefs, dt: number) {
		if (bot.fellBack || (!bot.pathDone && bot.mode !== 'hold')) return
		this.pause -= dt
		if (this.pause > 0) return
		this.pause = cfg.pause[0] + Math.random() * (cfg.pause[1] - cfg.pause[0])
		this.nextLookout(bot, w)
	}

	/** Off 40–60 m further away from `from` and to one side, onto ground that still sees it. */
	private slipAway(bot: Bot, w: WorldRefs, from: Pt) {
		const me = bot.tank
		this.slipCooldown = cfg.slipCooldown
		this.pause = 0
		const dx = me.pos.x - from.x
		const dz = me.pos.z - from.z
		const l = Math.hypot(dx, dz) || 1
		const back = 40 + Math.random() * 20
		const side = (Math.random() < 0.5 ? 1 : -1) * (20 + Math.random() * 25)
		const around = {
			x: me.pos.x + (dx / l) * back - (dz / l) * side,
			z: me.pos.z + (dz / l) * back + (dx / l) * side,
		}
		bot.goTo(
			w,
			vantage(w, around, 30, { bushes: true, watch: watchPoint(w.terrain, from), avoid: friendSpots(w, me) }),
		)
	}

	/**
	 * The next lookout: 70–140 m ahead of the leading friendly group, off to either side, with a view forward. Lurking
	 * in the enemy rear: a hiding spot on its own side of their half, with a view of their base.
	 */
	private nextLookout(bot: Bot, w: WorldRefs) {
		const me = bot.tank
		if (this.phase === 'prowl') {
			const t = w.terrain
			const foe = t.bases[1 - me.team]
			const back = cfg.prowl[0] + Math.random() * (cfg.prowl[1] - cfg.prowl[0])
			let o = offsetOnAxis(t, me.team, foe.x, foe.z, -back, this.side * (60 + Math.random() * 160))
			// Not out to sea on a coast map
			if (t.seaward(o.x, o.z) > COAST.start - 60) o = offsetOnAxis(t, me.team, foe.x, foe.z, -back, 0)
			bot.goTo(w, vantage(w, o, 45, { bushes: true, watch: watchPoint(t, foe), avoid: friendSpots(w, me) }))
			return
		}
		const lead = bot.tactics.leadCentre() ?? { x: me.pos.x, z: me.pos.z }
		const o = offsetOnAxis(w.terrain, me.team, lead.x, lead.z, 70 + Math.random() * 70, rand(240))
		const enemy = w.terrain.bases[1 - me.team]
		bot.goTo(w, vantage(w, o, 40, { bushes: true, watch: watchPoint(w.terrain, enemy), avoid: friendSpots(w, me) }))
	}

	/**
	 * Into the enemy rear for their artillery: round a flank to where it was last seen, or to their base. False when
	 * there is nothing to go for: no artillery left, or it is gone from where it was last seen.
	 */
	private raid(bot: Bot, f: Frame): boolean {
		if (this.raidReplan > 0 && !bot.pathDone) return true
		this.raidReplan = cfg.raidReplan
		const { w, time } = f
		const tac = bot.tactics
		const me = bot.tank
		const from = { x: me.pos.x, z: me.pos.z }
		const arty = tac.enemyArtillery(w)
		if (!arty) return false
		const goal = tac.lastSighting(arty) ?? w.terrain.bases[1 - me.team]
		const dx = goal.x - from.x
		const dz = goal.z - from.z
		const l = Math.hypot(dx, dz) || 1
		// At the place it was last seen and it is gone: look for it rather than plan the same arrived route again
		if (l < cfg.raidArrived && !Spotting.visibleTo(me.team, arty, time)) return false
		bot.dropCapture()
		bot.mode = 'advance'
		if (l < 200) {
			bot.setPath(routeAcross(w.terrain, from, goal), null)
			return true
		}
		const half = WORLD_HALF - 40
		const bendAt = (side: number) => ({
			x: Math.max(-half, Math.min(half, from.x + dx * 0.6 - (dz / l) * cfg.flank * side)),
			z: Math.max(-half, Math.min(half, from.z + dz * 0.6 + (dx / l) * cfg.flank * side)),
		})
		let side = this.flankSide(bot, w, goal)
		// The outer flank of a coast map may be the sea: go round the landward side instead
		const out = bendAt(side)
		if (w.terrain.seaward(out.x, out.z) > COAST.start - 60) side = -side
		const b = bendAt(side)
		const bend = w.terrain.findSpot(b.x, b.z, 40)
		bot.setPath([...routeAcross(w.terrain, from, bend), ...routeAcross(w.terrain, bend, goal)], null)
		return true
	}

	/** Swing round the outer side (the fighting is in the middle of the map). */
	private flankSide(bot: Bot, w: WorldRefs, goal: Pt): number {
		const { px, pz } = w.terrain.axis
		const across = goal.x * px + goal.z * pz
		const dx = goal.x - bot.tank.pos.x
		const dz = goal.z - bot.tank.pos.z
		// The perpendicular (−dz, dx) · (px, pz) tells which way "side = +1" points across the axis
		const k = -dz * px + dx * pz
		return Math.sign(k) === Math.sign(across) || across === 0 ? 1 : -1
	}
}
