import * as THREE from 'three'
import { AMMO_LOAD, BOT_AI, BOTS, STATION, type BattleMode } from '../config'
import type { Shells } from '../combat/shells'
import { wrapAngle } from '../core/math'
import { Spotting } from '../match/spotting'
import type { Tank, WorldRefs } from '../tank/tank'
import { Avoidance } from './avoidance'
import { Fighter } from './fight'
import { BotGunner, type HoldFire } from './gunner'
import { gunHasLos } from './lineOfFire'
import { vantage } from './positions'
import { createRoleAi, type Bot, type Frame, type RoleAi } from './roles'
import { overFallenBridge, routeAcross, whereToRestock } from './routes'
import { claimSpot, driveToSpot, faceToward, friendSpots, occupied, reverseTo, steerTo } from './steering'
import { inReach, nearestEnemyDist, pickTarget, stationOpen, stationTarget, stationWanted } from './targeting'
import { inZone, type CaptureZone } from '../match/capture'
import type { Station } from '../match/stations'
import { spotInZone, type TeamTactics } from './team'
import type { BotMode, DriveCommand, Pt } from './types'

const { clamp } = THREE.MathUtils

/**
 * A bot's core: targeting, gunnery, driving, consumables, reacting to hits and the hunt for the last enemy. What a
 * vehicle class does on top of that — where it goes, when it fights, waits or falls back — is its role module
 * (`roles/`: light, medium, heavy, td, spg), asked every frame through `RoleAi`.
 */
export class BotBrain implements Bot {
	readonly skill: number
	/** Its temperament (`BOTS.temper`): −1 cautious, 0 steady, +1 aggressive. */
	readonly bold: number
	mode: BotMode = 'advance'
	target: Tank | null = null
	private spot: Pt | null = null
	fellBack = false
	readonly gunner: BotGunner
	readonly fighter: Fighter
	private readonly role: RoleAi
	private readonly avoidance: Avoidance
	/** This frame's drive command and role frame, reused (every bot, every frame). */
	private readonly cmd: DriveCommand = { throttle: 0, steer: 0 }
	private readonly frame: Frame = {
		w: null as unknown as WorldRefs,
		dt: 0,
		time: 0,
		enemyNear: Infinity,
		hurt: false,
	}
	private team: TeamTactics | null = null
	/** s until the target is picked again; spread at the start so the bots do not all retarget on one frame. */
	private retarget = Math.random() * BOT_AI.core.retarget
	private path: Pt[] = []
	private wp = 0
	/** The tank's hit counter last frame: a change means it was struck (fire ticks do not count). */
	private lastHits: number
	/** Game time before which the bot waits at the base (staggered departure). */
	private departAt = 0
	/** s left of backing away from an unseen attacker, hull toward the blow. */
	private evadeTimer = 0
	private evadeFrom: Pt = { x: 0, z: 0 }
	/** Game time at which the pending repair / extinguishing happens. */
	private repairAt: number | null = null
	private extinguishAt: number | null = null
	private medkitAt: number | null = null
	/** This bot's place among the team's hunters (each searches its own sector). */
	private slot = 0
	private slots = 1
	/** Game time until which the player's order holds, and the clock as of the last update. */
	private orderUntil = -Infinity
	private now = 0
	/** The base circle this bot is on its way to take (or taking), until a fight or a retreat takes over. */
	private captureZone: CaptureZone | null = null
	/** Driving back to the base for shells, or taking them on there. */
	private restocking = false
	/** The base or the circle the bot went to restock at (as `restockAt` gave it). */
	private restockAt: Pt | null = null
	/** The station of a top-up (`BOT_AI.core.topUpBelow`; null: none, or a restock in earnest), s of it left at the station, and no other before this time. */
	private topUp: Station | null = null
	private topUpLeft = 0
	private noTopUpUntil = 0
	/** s at a station waiting for a repair that the enemy's fire keeps from starting. */
	private repairStall = 0
	/** Gave a repair up (`repairStall`): not off to a station for one again before this time. */
	private noRepairUntil = 0
	/** The enemy station being shelled (`stationToShell`), and s until the next look for one. */
	private station: Station | null = null
	private stationCheck = 0
	/** The circle this bot was last sent to defend (counts while the team keeps it among its defenders). */
	private defendZone: CaptureZone | null = null
	/** Game time until which a bot breaking contact backs away, front to its target (`BOT_AI.core.backOut`). */
	private backOutUntil = 0

	constructor(
		readonly tank: Tank,
		battle: BattleMode = 'standard',
	) {
		this.avoidance = new Avoidance(tank)
		this.skill = BOTS.skillMin + Math.random() * (BOTS.skillMax - BOTS.skillMin)
		const roll = Math.random()
		this.bold = roll < BOTS.temper.cautious ? -1 : roll > 1 - BOTS.temper.aggressive ? 1 : 0
		this.lastHits = tank.hits
		this.gunner = new BotGunner(tank, this.skill)
		this.fighter = new Fighter(tank, this.gunner, this.bold)
		this.role = createRoleAi(tank, battle)
	}

	/** Pick the target again on the next step (a call to the artillery). */
	retargetNow() {
		this.retarget = 0
	}

	/** Debug: why the last gunnery pass did not fire. */
	get why(): HoldFire {
		return this.gunner.why
	}

	get tactics(): TeamTactics {
		if (!this.team) throw new Error('BotBrain used before plan()')
		return this.team
	}

	get pathDone() {
		return this.wp >= this.path.length
	}

	get hunting() {
		return !!this.team?.lastEnemy
	}

	/** Sent somewhere by the team (to break up a capture, or by the player's order): stays put there. */
	get defending() {
		return !!this.team?.defenders.has(this.tank) || this.onOrder
	}

	/** Following the player's order, until it runs out. */
	get onOrder() {
		return this.now < this.orderUntil
	}

	/** Taking a base or sent to defend one: it fights from there instead of going off after the enemy. */
	get onObjective() {
		return this.captureZone !== null || (this.defendZone !== null && !!this.team?.defenders.has(this.tank))
	}

	/** On an objective and inside its circle: leaving it (for cover, a better spot, a retreat) throws the capture away. */
	get holdingCircle() {
		const z = this.captureZone ?? (this.onObjective ? this.defendZone : null)
		return !!z && inZone(z, this.tank.pos.x, this.tank.pos.z)
	}

	/**
	 * Called at round start, and again when the tank comes back in a frontline (at its base or on a circle): the role
	 * plans the route from where it stands.
	 */
	plan(w: WorldRefs, tactics: TeamTactics, slot: number, slots: number, departDelay = 0, time = 0) {
		this.team = tactics
		this.slot = slot
		this.slots = slots
		this.departAt = time + departDelay
		this.target = null
		this.captureZone = this.defendZone = null
		this.orderUntil = -Infinity
		this.repairAt = this.extinguishAt = this.medkitAt = null
		this.gunner.resetRound()
		this.evadeTimer = 0
		this.fighter.reset()
		this.avoidance.reset()
		this.restocking = false
		this.backOutUntil = 0
		this.topUp = null
		this.noTopUpUntil = 0
		this.repairStall = 0
		this.noRepairUntil = 0
		this.station = null
		this.stationCheck = 0
		this.fellBack = false
		const p = this.role.plan(w, this)
		this.mode = p.mode
		this.setPath(p.path, p.holdSpot)
		this.lastHits = this.tank.hits
	}

	update(dt: number, w: WorldRefs, shells: Shells, time: number) {
		const me = this.tank
		if (!me.alive) return
		this.now = time
		this.retarget -= dt
		this.gunner.tick(dt)
		this.fighter.tick(dt)
		this.avoidance.tick(dt)
		this.updateTarget(w, time)
		this.useConsumables(time)
		// By the hit counter, not by hit points: fire damage per frame grows with the frame time
		const hurt = me.hits !== this.lastHits
		this.lastHits = me.hits

		const enemyNear = nearestEnemyDist(w, me, time)
		if (this.mode === 'advance' && this.pathDone) this.mode = this.holdSpot ? 'hold' : 'engage'
		const was = this.mode
		const resupplying = this.resupply(w, dt, enemyNear)
		if (!resupplying) {
			const f = this.frame
			f.w = w
			f.dt = dt
			f.time = time
			f.enemyNear = enemyNear
			f.hurt = hurt
			this.role.think(this, f)
		}
		if (this.mode === 'retreat' && was !== 'retreat') this.backOutUntil = time + BOT_AI.core.backOut
		if (this.mode === 'engage' && !this.target) this.fightOver()
		if (!resupplying) this.shiftWhenBlind(w)
		if (this.mode === 'engage' || this.mode === 'retreat' || this.mode === 'relocate') this.captureZone = null
		// Arrived short of the circle (the spot was blocked): give the plan up, the idle clock picks a new one
		const cz = this.captureZone
		if (cz && this.mode === 'hold' && this.pathDone && !inZone(cz, me.pos.x, me.pos.z)) this.captureZone = null
		if (!resupplying) this.updateHunt(w, time)
		if (hurt) this.reactToHit(w, time)

		this.roundFallenBridge(w)
		const cmd = this.drive(w, time)
		this.evade(dt, cmd)
		const reroute = this.avoidance.update(w, dt, this.path, this.wp, cmd.throttle, this.followsPath)
		// A detour only matters to a bot on its route: one holding or fighting keeps its spot
		if (reroute && this.followsPath) this.setPath(reroute, this.holdSpot)
		this.avoidance.apply(dt, cmd)
		// A short halt for a lined-up shot (the reticle never closes on the move); not while fleeing or backing away
		if (this.gunner.halting && this.mode !== 'retreat' && this.evadeTimer <= 0) cmd.throttle = cmd.steer = 0
		me.throttle = cmd.throttle
		me.steer = cmd.steer

		this.shoot(w, shells, time, dt, enemyNear)
	}

	/** The gun: the opening barrage, the target, else with no enemy tank in sight the enemy's supply station. */
	private shoot(w: WorldRefs, shells: Shells, time: number, dt: number, enemyNear: number) {
		const spot = this.role.barrage?.(this, w, time) ?? (this.target ? null : this.stationToShell(w, dt, enemyNear))
		if (spot) this.gunner.barrage(w, shells, spot, dt)
		else this.gunner.update(w, shells, this.target, dt)
	}

	/** The enemy station to shell (`stationTarget`), looked for anew every `BOT_AI.core.stationRecheck` s. */
	private stationToShell(w: WorldRefs, dt: number, enemyNear: number): Station | null {
		const me = this.tank
		if (!stationWanted(w, me, enemyNear)) {
			this.station = null
			return null
		}
		this.stationCheck -= dt
		if (this.stationCheck <= 0) {
			this.stationCheck = BOT_AI.core.stationRecheck
			this.station = stationTarget(w, me, enemyNear)
		}
		if (this.station && !stationOpen(w, me, this.station)) this.station = null
		return this.station
	}

	/** The target is gone: back to the route, or hold at its end. */
	private fightOver() {
		const me = this.tank
		this.mode = this.pathDone ? 'hold' : 'advance'
		// The fight moved a strike tank: it holds the ground it fought on rather than drive back, rear to the enemy
		const strike = me.def.role === 'medium' || me.def.role === 'heavy'
		const free = this.pathDone && this.holdSpot && !this.onObjective && !this.defending
		if (strike && free) this.holdSpot = { x: me.pos.x, z: me.pos.z }
	}

	// ---------------------------------------------------------------- moves the roles use

	dist(o: Pt | Tank) {
		const p = 'pos' in o ? o.pos : o
		return Math.hypot(p.x - this.tank.pos.x, p.z - this.tank.pos.z)
	}

	setPath(path: Pt[], holdSpot: Pt | null) {
		this.path = path
		this.wp = 0
		this.holdSpot = holdSpot
	}

	/** Drive to `spot` and stop there; a role's move like this replaces any capture plan. */
	goTo(w: WorldRefs, spot: Pt) {
		this.setPath(routeAcross(w.terrain, { x: this.tank.pos.x, z: this.tank.pos.z }, spot), spot)
		this.mode = 'advance'
		this.captureZone = null
	}

	seek(w: WorldRefs, time: number) {
		const tac = this.tactics
		if (this.capture(w)) return
		const prey = tac.lastEnemy ?? tac.freshestSighting(w, time)
		const p = tac.searchPoint(w, prey, this.slot, this.slots, time)
		this.setPath(routeAcross(w.terrain, { x: this.tank.pos.x, z: this.tank.pos.z }, p), null)
		this.mode = 'hunt'
	}

	/**
	 * Take a base instead of looking for the enemy: stay in the circle we are in, or drive into it by the team's odds.
	 * True when that is the plan now.
	 */
	private capture(w: WorldRefs): boolean {
		const me = this.tank
		const z = this.tactics.zoneToTake(w, me)
		if (!z) return false
		if (!inZone(z, me.pos.x, me.pos.z) && Math.random() >= this.tactics.captureChance(w)) return false
		this.occupy(w, z)
		return true
	}

	/**
	 * Into the circle `z` (a spot of its own in it), or stay where it stands if that is in it already; by way of
	 * `via` when given (a team's way round its flank).
	 */
	occupy(w: WorldRefs, z: CaptureZone, via: Pt | null = null) {
		const me = this.tank
		const t = w.terrain
		const here = inZone(z, me.pos.x, me.pos.z)
		const from = { x: me.pos.x, z: me.pos.z }
		const spot = here ? from : spotInZone(w, me, z)
		const way = via ? [...routeAcross(t, from, via), ...routeAcross(t, via, spot)] : routeAcross(t, from, spot)
		this.setPath(here ? [] : way, spot)
		this.mode = here ? 'hold' : 'advance'
		this.captureZone = z
	}

	dropCapture() {
		this.captureZone = null
	}

	/** Where the bot stops to hold; teammates keep clear of it (see `claimSpot`). */
	get holdSpot(): Pt | null {
		return this.spot
	}
	set holdSpot(p: Pt | null) {
		this.spot = p
		claimSpot(this.tank, p)
	}

	/** On its way to (or standing at) its own base for shells. */
	get resupplying() {
		return this.restocking
	}

	/** On the way to a base circle or in it. */
	get capturing() {
		return this.captureZone !== null
	}

	/** Keep a player's order for `hold` seconds from `time` (roles do not move the bot on meanwhile). */
	holdOrder(time: number, hold: number) {
		this.orderUntil = time + hold
	}

	/**
	 * Back to a base to stop its capture: into the circle — alone there, the defenders knock the capture down; with
	 * the capturers in it, they hold it still.
	 */
	defend(w: WorldRefs, z: CaptureZone) {
		this.goTo(w, spotInZone(w, this.tank, z))
		this.defendZone = z
		if (z.owner === -1) this.captureZone = z // holding a neutral circle is taking it too
	}

	/** The player's order: go to `spot` (ground with a view around it) and hold there for `hold` seconds. */
	order(w: WorldRefs, spot: Pt, time: number, hold: number) {
		const me = this.tank
		const watch = w.terrain.bases[1 - me.team]
		this.goTo(
			w,
			vantage(w, spot, 30, {
				watch: { x: watch.x, y: w.terrain.height(watch.x, watch.z) + 2, z: watch.z },
				avoid: friendSpots(w, me),
			}),
		)
		this.holdOrder(time, hold)
	}

	// ---------------------------------------------------------------- decisions

	/**
	 * Nearly out of shells or badly hurt (not hunting the last enemy, on an objective or an order): off to a supply
	 * station where `whereToRestock` says, then the role plans anew. True while that is what the bot is doing.
	 */
	private resupply(w: WorldRefs, dt: number, enemyNear: number): boolean {
		const me = this.tank
		const busy = this.onObjective || this.defending
		if (this.restocking && this.topUp) return this.toppingUp(w, dt, enemyNear, busy)
		if (this.restocking) {
			// Sent elsewhere on the way (a capture, a base to defend, an order), or the last enemy turned up: that first
			if (busy || (this.hunting && me.ammoShare > 0)) {
				this.restocking = false
				return false
			}
			// Stocked up but under fire at the station, so the repair never starts: back to the fight after a while
			const stalled = me.ammoShare >= BOT_AI.core.resupplyDone && this.repairBlocked(w)
			this.repairStall = stalled ? this.repairStall + dt : 0
			const short =
				(me.ammoShare < BOT_AI.core.resupplyDone || me.hpFrac < BOT_AI.core.resupplyDone) &&
				this.repairStall < BOT_AI.core.repairGiveUp
			if (this.repairStall >= BOT_AI.core.repairGiveUp) this.noRepairUntil = this.now + BOT_AI.core.repairRetry
			const rear = this.restockAt && short ? whereToRestock(w, me) : null
			if (rear) {
				// The circle it was heading for has changed hands: shells are somewhere else now
				if (rear !== this.restockAt) this.restockTo(w, rear)
				return true
			}
			this.restocking = false
			const p = this.role.plan(w, this)
			this.mode = p.mode
			this.setPath(p.path, p.holdSpot)
			return false
		}
		// A bold bot fights on at a health that sends a cautious one off for a repair
		const repairBelow = BOT_AI.core.repairBelow * (1 - BOTS.temper.hurt * this.bold)
		const low = me.ammoShare < AMMO_LOAD.lowShare || (me.hpFrac < repairBelow && this.now >= this.noRepairUntil)
		if (this.hunting || busy) return false
		if (!low) return this.startTopUp(w, enemyNear)
		const rear = whereToRestock(w, me)
		if (!rear) return false
		this.restocking = true
		this.topUp = null
		this.repairStall = 0
		this.restockTo(w, rear)
		this.backOutUntil = this.now + BOT_AI.core.backOut
		return true
	}

	/** Nothing to hurry for (no enemy in sight) and a station of its side near: off to top up (`topUpBelow`). */
	private startTopUp(w: WorldRefs, enemyNear: number): boolean {
		const me = this.tank
		const cfg = BOT_AI.core
		if (enemyNear !== Infinity || this.now < this.noTopUpUntil) return false
		if (me.ammoShare >= cfg.topUpBelow && me.hpFrac >= cfg.topUpBelow) return false
		const s = w.stations?.nearest(me.team, me.pos)
		if (!s || Math.hypot(s.x - me.pos.x, s.z - me.pos.z) > cfg.topUpReach) return false
		this.restocking = true
		this.topUp = s
		this.topUpLeft = cfg.topUpStay
		this.noTopUpUntil = this.now + cfg.topUpRetry
		this.restockTo(w, s)
		return true
	}

	/** On a top-up: on to the station, then up to `topUpStay` s there, unless an enemy shows or the bot is needed. */
	private toppingUp(w: WorldRefs, dt: number, enemyNear: number, busy: boolean): boolean {
		const me = this.tank
		const st = w.stations
		if (st?.serving(me)) this.topUpLeft -= dt
		const full = me.ammoShare >= 1 && me.hpFrac >= 1
		const gone = !st || !this.topUp || !st.working(this.topUp) || st.owner(this.topUp) !== me.team
		if (enemyNear === Infinity && !busy && !this.hunting && !full && !gone && this.topUpLeft > 0) return true
		this.restocking = false
		this.topUp = null
		const p = this.role.plan(w, this)
		this.mode = p.mode
		this.setPath(p.path, p.holdSpot)
		return false
	}

	/** At a station of its side, but taking damage too often for the repair to begin (`STATION.repairCalm`). */
	private repairBlocked(w: WorldRefs): boolean {
		const st = w.stations
		return !!st && !!st.serving(this.tank) && st.calmOf(this.tank) < STATION.repairCalm
	}

	private restockTo(w: WorldRefs, rear: Pt) {
		this.restockAt = rear
		this.goTo(w, w.terrain.findSpot(rear.x, rear.z, BOT_AI.core.resupplySpot))
	}

	/** A human-like moment to notice the broken track or the fire before reaching for the kit. */
	private consumableDelay([min, max]: readonly [number, number]) {
		return (min + Math.random() * (max - min)) * (1.3 - this.skill)
	}

	private useConsumables(time: number) {
		const me = this.tank
		if ((me.tracked > 0 || me.engineDamaged > 0) && me.repairKit) {
			this.repairAt ??= time + this.consumableDelay(BOTS.repairDelay)
			if (time >= this.repairAt) me.useRepairKit()
		} else this.repairAt = null
		if (me.burning > 0 && me.extinguisher) {
			this.extinguishAt ??= time + this.consumableDelay(BOTS.extinguishDelay)
			if (time >= this.extinguishAt) me.useExtinguisher()
		} else this.extinguishAt = null
		if (me.crew.any && me.crew.medkit) {
			this.medkitAt ??= time + this.consumableDelay(BOTS.medkitDelay)
			if (time >= this.medkitAt) me.crew.treat()
		} else this.medkitAt = null
	}

	/** Re-pick the target periodically, and at once when it dies or drops out of sight. */
	private updateTarget(w: WorldRefs, time: number) {
		const me = this.tank
		const t = this.target
		const lost = t && (!t.alive || !Spotting.visibleTo(me.team, t, time))
		if (this.retarget > 0 && !lost) return
		const focus = this.tactics.focused(time)
		// The artillery takes the target called out to it, if it can reach it
		const arty = me.def.gun.howitzer ? this.tactics.artyTarget(w, me, time) : null
		this.target = arty ?? this.role.preferTarget?.(this, w, time) ?? pickTarget(w, me, t, time, focus, this.mates)
		this.retarget = BOT_AI.core.retarget
		if (this.target !== t) this.fighter.retarget()
	}

	/** Teammates with their gun on `o` already (the bot's own not counted): fire is concentrated. */
	private readonly mates = (o: Tank) => this.tactics.aimedAt(o, o === this.target)

	/**
	 * One enemy left: everyone combs its last known area (or its half of the map), each bot on its own sector; roles
	 * also send bots looking (`seek`). A hunter that finds its prey fights it (artillery stops and shoots).
	 */
	private updateHunt(w: WorldRefs, time: number) {
		const me = this.tank
		if (this.mode === 'hunt' && this.target) {
			if (me.def.gun.howitzer) {
				this.holdSpot = { x: me.pos.x, z: me.pos.z }
				this.mode = 'hold'
			} else this.mode = 'engage'
			return
		}
		// Taking a base wins the battle as surely as finding the last enemy: a capturer keeps at it
		if (this.target || this.mode === 'relocate' || this.captureZone) return
		if ((this.hunting && this.mode !== 'hunt') || (this.mode === 'hunt' && this.pathDone)) this.seek(w, time)
	}

	/** Holding a spot, target known but hidden from our gun for a while: shift toward it, onto ground that sees it. */
	private shiftWhenBlind(w: WorldRefs) {
		const me = this.tank
		const t = this.target
		if (this.mode !== 'hold' || !t || !this.holdSpot || me.def.gun.howitzer || this.holdingCircle) return
		if (this.fighter.blind <= BOT_AI.core.holdBlindShift) return
		const dx = t.pos.x - me.pos.x
		const dz = t.pos.z - me.pos.z
		const l = Math.hypot(dx, dz) || 1
		const around = { x: me.pos.x + (dx / l) * 25, z: me.pos.z + (dz / l) * 25 }
		this.holdSpot = vantage(w, around, 20, {
			watch: { x: t.pos.x, y: t.pos.y + 1.5, z: t.pos.z },
			bushes: me.def.role === 'td' || me.def.role === 'light',
			avoid: friendSpots(w, me),
		})
		this.gunner.noLosTimer = this.gunner.elevTimer = 0
	}

	/** An attacker we can see and reach becomes the target; an unseen one makes us back off facing the blow. */
	private reactToHit(w: WorldRefs, time: number) {
		const me = this.tank
		const by = me.lastHitBy
		if (!by?.alive || by.team === me.team) return
		const seen = Spotting.visibleTo(me.team, by, time)
		if (seen && inReach(me, this.dist(by)) && this.target !== by && (!this.target || gunHasLos(w, me, by))) {
			this.target = by
			this.retarget = BOT_AI.core.retargetAfterHit
			this.fighter.retarget()
		} else if (!seen && !me.def.gun.howitzer && this.evadeTimer <= 0) {
			if (this.mode === 'retreat' || this.mode === 'relocate') return
			// Backing out of the circle would throw the capture (or its defence) away
			if (this.holdingCircle) return
			this.evadeTimer = BOT_AI.core.evadeTime
			this.evadeFrom = { x: by.pos.x, z: by.pos.z }
			// The spot is known to the enemy: once backed out, hold another one off to the side, not the same one again
			if (this.mode === 'hold' && this.holdSpot && !this.defending && !this.onObjective) this.shiftAside(w, by)
		}
	}

	/** A new spot to hold `hitShift` m to a random side of the line from `from`, a little further back. */
	private shiftAside(w: WorldRefs, from: Tank) {
		const me = this.tank
		const old = this.holdSpot
		const dx = me.pos.x - from.pos.x
		const dz = me.pos.z - from.pos.z
		const l = Math.hypot(dx, dz) || 1
		const side = (Math.random() < 0.5 ? 1 : -1) * BOT_AI.core.hitShift
		const around = {
			x: me.pos.x + (-dz / l) * side + (dx / l) * 10,
			z: me.pos.z + (dx / l) * side + (dz / l) * 10,
		}
		const avoid = friendSpots(w, me)
		if (old) avoid.push(old)
		this.holdSpot = vantage(w, around, 15, {
			watch: { x: from.pos.x, y: from.pos.y + 1.5, z: from.pos.z },
			bushes: me.def.role === 'td' || me.def.role === 'light',
			avoid,
		})
	}

	// ---------------------------------------------------------------- driving

	private drive(w: WorldRefs, time: number): DriveCommand {
		const cmd = this.cmd
		cmd.throttle = cmd.steer = 0
		const waiting = this.mode === 'advance' && time < this.departAt && !this.target // the row ahead clears the base
		if (waiting) return cmd
		if (this.role.drive?.(this, w, cmd)) return cmd
		const m = this.mode
		if (this.followsPath) this.followPath(w, cmd)
		else if (m === 'engage' && this.target) {
			const late = this.tactics.late
			const holdBack = !late && (this.role.aheadBy?.(this, w, true) ?? -Infinity) > 0
			// A medium whose target is busy with a teammate works round to its side
			const pack = this.tank.def.role === 'medium' && !holdBack && this.mates(this.target) > 0
			this.fighter.engage(w, cmd, this.target, time, holdBack, late, pack)
		} else if (m === 'hold') this.hold(w, cmd, time)
		return cmd
	}

	/**
	 * The route leads over a bridge that has been brought down: the same way's end by another crossing (a standing
	 * bridge or a ford). Checked only while a bridge is down.
	 */
	private roundFallenBridge(w: WorldRefs) {
		const at = this.pathDone ? -1 : overFallenBridge(w.terrain, this.path, this.wp)
		if (at < 0) return
		const end = this.path[this.path.length - 1]
		// The way ends on the bridge itself: it ends short of it now
		if (overFallenBridge(w.terrain, [end], 0) >= 0) {
			this.setPath(this.path.slice(this.wp, at), this.holdSpot)
			return
		}
		const me = this.tank
		this.setPath(routeAcross(w.terrain, { x: me.pos.x, z: me.pos.z }, end), this.holdSpot)
	}

	/** The modes that drive along `path`. */
	private get followsPath(): boolean {
		const m = this.mode
		return m === 'advance' || m === 'retreat' || m === 'relocate' || m === 'hunt'
	}

	private followPath(w: WorldRefs, cmd: DriveCommand) {
		const me = this.tank
		const p = this.path[Math.min(this.wp, this.path.length - 1)]
		if (!p) return
		const d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z)
		if (d < BOT_AI.core.waypointRadius || (d < BOT_AI.core.waypointRadius * 2.5 && occupied(w, me, p))) this.wp++
		else if (this.backingOut && !this.blockedBehind(w)) reverseTo(me, cmd, p)
		else steerTo(me, cmd, p, 1)
	}

	/** Something behind a bot backing out of contact: it gives the backing up and turns round. */
	private blockedBehind(w: WorldRefs): boolean {
		if (!this.avoidance.blockedBehind(w)) return false
		this.backOutUntil = 0
		return true
	}

	/** Breaking contact with its target near: backing away, front to it, before it turns round (scouts just run). */
	private get backingOut(): boolean {
		const t = this.target
		if (this.now >= this.backOutUntil || !t || this.tank.def.role === 'light') return false
		return this.dist(t) < BOT_AI.core.backOutRange
	}

	private hold(w: WorldRefs, cmd: DriveCommand, time: number) {
		const me = this.tank
		// In a base circle it shoots from where it stands: ducking out of it would give the capture up
		if (this.target && !this.holdingCircle && this.fighter.duck(w, cmd, this.target, time)) return
		if (driveToSpot(w, me, cmd, this.holdSpot, 8, 0.7)) return
		// Turn the hull so the gun arc (or, on a turreted tank, the front armour) covers the target, the spot where it
		// went out of sight a moment ago, or the enemy base
		faceToward(me, cmd, this.target?.pos ?? this.gunner.lost.spot ?? w.terrain.bases[1 - me.team])
	}

	/** Backing away from an unseen attacker, hull toward it (heavies just turn to face it: the armour is the answer). */
	private evade(dt: number, cmd: DriveCommand) {
		if (this.evadeTimer <= 0) return
		const me = this.tank
		this.evadeTimer -= dt
		const want = wrapAngle(Math.atan2(this.evadeFrom.x - me.pos.x, this.evadeFrom.z - me.pos.z) - me.yaw)
		cmd.throttle = me.def.role === 'heavy' ? 0 : -0.8
		cmd.steer = clamp(want * 2, -1, 1) * (me.speed < -0.5 ? -1 : 1)
	}
}
