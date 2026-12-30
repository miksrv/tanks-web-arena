import * as THREE from 'three'
import { AMMO, BOT_AI, BOTS, COMBAT, type AmmoId } from '../config'
import { flightTime, howitzerSolve, solveElevation } from '../combat/ballistics'
import { aimedArmor, penChance } from '../combat/armor'
import { spotPoint, weakSpots, type WeakSpot } from './weakSpots'
import type { Shells } from '../combat/shells'
import { wrapAngle } from '../core/math'
import type { Tank, WorldRefs } from '../tank/tank'
import { friendInLine, gunOrigin, gunSight, turretPoint, type GunSight } from './lineOfFire'
import { artilleryHold, facingArmor, friendNear, inReach, splashClear, trackSide } from './targeting'
import { GroundBurst } from './antiAir'
import type { Pt } from './types'
import { LostTarget } from './watch'

const tmp = new THREE.Vector3()
const muzzle = new THREE.Vector3()

/** Why the last gunnery pass did not fire (debugging aid). */
export type HoldFire =
	| 'no-target'
	| 'arty-range'
	| 'moving'
	| 'friend-near'
	| 'too-close'
	| 'reload'
	| 'bloom'
	| 'reaction'
	| 'los'
	| 'friend'
	| 'hopeless'
	| 'stealth'
	| 'turret'
	| 'laying'
	| 'elev'
	| 'fire'

/** Bot gunnery: lead and aim error by skill, shell choice by the armour it faces, and the checks before a shot. */
export class BotGunner {
	why: HoldFire = 'no-target'
	/** s the current target has been hidden from our own gun. */
	noLosTimer = 0
	/** s the gun has been unable to reach the elevation the target needs (the hull is tilted too far). */
	elevTimer = 0
	/** Where the last shot was taken: the spot to come back to after reloading in cover. */
	fireSpot: Pt | null = null
	/** Shots fired (the driver reacts to each new one). */
	shots = 0
	/** s the gun has held fire on a plate it can hardly go through (the driver looks for a better angle meanwhile). */
	hopelessTimer = 0
	private hopelessFor: Tank | null = null
	/** Scout discipline: shoot only to break a track (or to finish a weak target), otherwise stay hidden. */
	trackHunter = false
	/**
	 * A scout's harassing fire: at a target within `snapRange` it shoots on the move as soon as the gun is loaded,
	 * without stopping, the reticle wide open, at any plate.
	 */
	snapShots = false
	/** m within which `snapShots` holds. */
	snapReach: number = BOT_AI.gunner.snapRange
	/** A scout's aim: the running gear, or the plate it goes through best; no shot at all where it can do nothing. */
	weakSpots = false
	private spot: WeakSpot | null = null
	private spotFor: Tank | null = null
	private spotAge = Infinity
	/** The target's hull is hidden from our gun but its turret is not: lay on the turret. */
	private aimTurret = false
	/** The idle turret's sweep: its clock and this bot's own phase (a platoon does not sweep in step). */
	private scanClock = 0
	private readonly scanPhase = Math.random() * Math.PI * 2
	/** Where the target went out of sight: the gun stays on that spot a while (`watch.ts`). */
	readonly lost = new LostTarget()
	/** The last line-of-fire probe: its target, age (s) and result. */
	private sightFor: Tank | null = null
	private sightAge = Infinity
	private sight: GunSight | null = null
	private aimErr = { x: 0, y: 0, z: 0 }
	private aimErrTimer = 0
	readonly burst: GroundBurst | null
	private reaction = 0
	/** s left of a short halt for a shot, and until the next one may begin. */
	private haltLeft = 0
	private haltGap = 0

	constructor(
		private readonly me: Tank,
		/** 0..1, the bot's (`BotBrain.skill`). */
		public skill: number,
	) {
		this.burst = me.def.aa && me.def.gun.magazine ? new GroundBurst(me.def.gun.magazine.rate) : null
	}

	/** Count down the timers (once per frame, before anything reads them). */
	tick(dt: number) {
		this.burst?.tick(dt)
		this.aimErrTimer -= dt
		this.reaction -= dt
		this.sightAge += dt
		this.haltLeft -= dt
		this.haltGap -= dt
		this.spotAge += dt
		this.lost.tick(dt)
	}

	/** A shot is lined up but the moving hull keeps the reticle open: the driver stops for it. */
	get halting(): boolean {
		return this.haltLeft > 0
	}

	/** Loaded, the target in the line of fire, only the motion in the way: ask for a short halt. */
	private haltForShot(hold: HoldFire, d: number) {
		const cfg = BOT_AI.gunner
		if (hold !== 'bloom' || !this.sight || this.haltGap > 0) return
		if (this.snapShots && d < this.snapReach) return
		if (Math.abs(this.me.speed) < cfg.haltSpeed && Math.abs(this.me.yawRate) < 0.2) return
		this.haltLeft = cfg.haltTime + cfg.haltAim * this.me.def.gun.aimTime * this.me.crew.aim
		this.haltGap = this.haltLeft + cfg.haltGap
	}

	/** The last target's hiding (and, for a direct-fire gun, how low or high it stood) says nothing about the next one. */
	private newTarget(target: Tank) {
		if (target === this.hopelessFor) return
		this.noLosTimer = 0
		if (!this.me.def.gun.howitzer) this.elevTimer = 0
	}

	/** Time held on a hopeless plate of this target, by the last frame's decision (a shot or a new target clears it). */
	private countHopeless(target: Tank, dt: number) {
		if (target !== this.hopelessFor || this.why === 'fire') this.hopelessTimer = 0
		else if (this.why === 'hopeless') this.hopelessTimer += dt
		this.hopelessFor = target
	}

	/**
	 * Nobody to shoot at: the turret sweeps from side to side of the hull's heading, so the crew's view sector covers
	 * more than what is dead ahead (a casemate gun: within its arc).
	 */
	private scan(dt: number) {
		const me = this.me
		const cfg = BOT_AI.gunner.scan
		this.scanClock += dt
		const arc = me.def.shape.turret ? cfg.arc : Math.min(cfg.arc, me.def.gun.arc)
		const yaw = me.yaw + Math.sin((this.scanClock / cfg.period) * Math.PI * 2 + this.scanPhase) * arc
		me.aimTarget.set(me.pos.x + Math.sin(yaw) * cfg.reach, me.pos.y + 1.5, me.pos.z + Math.cos(yaw) * cfg.reach)
	}

	/** Nobody to shoot at: the gun on the spot where the target went out of sight, else sweeping. */
	private idle(dt: number) {
		this.burst?.cancel()
		this.hopelessTimer = 0
		this.reaction = Math.max(this.reaction, BOT_AI.gunner.minReaction)
		this.haltLeft = 0
		this.why = 'no-target'
		this.noLosTimer = 0
		this.elevTimer = 0
		this.aimTurret = false
		const spot = this.lost.spot
		if (spot) this.me.aimTarget.copy(spot)
		else this.scan(dt)
	}

	resetRound() {
		this.burst?.reset()
		this.fireSpot = null
		this.hopelessTimer = 0
		this.hopelessFor = null
		this.elevTimer = 0
		this.aimTurret = false
		this.haltLeft = this.haltGap = 0
		this.lost.clear()
	}

	private aimAt(target: Tank, d: number) {
		const me = this.me
		const track = this.burst && target.tracked <= 0 && facingArmor(me, target) > me.shellPen
		const side = this.trackHunter || track ? trackSide(me, target) : 0
		if (this.weakSpots && !me.def.gun.howitzer) this.findSpot(target, side)
		else this.spot = null
		this.lay(target, d, side)
		return side
	}

	update(w: WorldRefs, shells: Shells, target: Tank | null, dt: number) {
		if (!target) {
			this.idle(dt)
			return
		}
		const me = this.me
		this.burst?.track(target)
		this.lost.see(target)
		const g = me.def.gun
		this.newTarget(target)
		this.countHopeless(target, dt)
		const d = Math.hypot(target.pos.x - me.pos.x, target.pos.z - me.pos.z)
		const side = this.aimAt(target, d)
		if (this.savesShot(target, d, side)) {
			this.why = 'stealth'
			return
		}
		if (!g.howitzer) {
			// The hidden-target timer runs whatever the gun is doing: a bot reloading behind a house moves on too
			this.watchSight(w, target)
			this.noLosTimer = this.sight ? 0 : this.noLosTimer + dt
		}
		if (g.howitzer) {
			const hold = inReach(me, d) ? artilleryHold(w, me, target) : 'arty-range'
			if (hold) {
				this.why = hold
				return
			}
		}
		if (g.mortar) {
			const hold = this.blastHold(w, target, d)
			if (hold) {
				this.why = hold
				return
			}
		}
		const facing = facingArmor(me, target, this.aimTurret)
		if (!g.howitzer) this.chooseAmmo(facing)
		const hold = this.readiness(d) ?? (g.howitzer ? null : this.lineOfFireHold(w, target, d, facing))
		if (hold) {
			this.why = hold
			if (!g.howitzer) this.haltForShot(hold, d)
			return
		}
		// The turret must actually be on target
		const want = wrapAngle(Math.atan2(me.aimTarget.x - me.pos.x, me.aimTarget.z - me.pos.z) - me.worldTurretYaw)
		const loose = this.snapShots && d < this.snapReach ? BOT_AI.gunner.snapLaying : 1
		if (Math.abs(want) > (0.03 + 2 / d) * loose) {
			this.why = 'turret'
			return
		}
		// …and so must the elevation: a howitzer lobbing with the barrel stuck at its stop lands far off
		const laying = this.elevationHold(d, dt, loose)
		if (laying) {
			this.why = laying
			return
		}
		// About to fire: the line of fire must be clear now, not as of the last probe
		if (!g.howitzer && this.sightAge > 0) {
			this.watchSight(w, target, true)
			if (!this.sight) {
				this.why = 'los'
				return
			}
		}
		this.why = 'fire'
		const shot = me.fire()
		if (shot) {
			this.burst?.fired(target, d, me.magLeft)
			shells.fire(me, shot)
			this.fireSpot = { x: me.pos.x, z: me.pos.z }
			this.shots++
			this.haltLeft = 0
		}
	}

	/**
	 * A howitzer's shot at a spot on the ground with nobody seen there (an assault's opening barrage): it fires once
	 * loaded, settled and laid. True on the shot.
	 */
	barrage(w: WorldRefs, shells: Shells, at: Pt, dt: number): boolean {
		const me = this.me
		const d = Math.hypot(at.x - me.pos.x, at.z - me.pos.z)
		this.burst?.cancel()
		// Recheck the impact area while laying a blind barrage. Allies may have advanced since the order.
		if (
			me.def.gun.howitzer &&
			w.tanks.some(
				(f) => f.alive && f.team === me.team && Math.hypot(f.pos.x - at.x, f.pos.z - at.z) < splashClear(me),
			)
		) {
			this.why = 'friend-near'
			return false
		}
		me.aimTarget.set(at.x, w.terrain.height(at.x, at.z), at.z)
		const want = wrapAngle(Math.atan2(at.x - me.pos.x, at.z - me.pos.z) - me.worldTurretYaw)
		const hold = this.readiness(d) ?? (Math.abs(want) > 0.03 + 2 / d ? 'turret' : this.elevationHold(d, dt, 1))
		this.why = hold ?? 'fire'
		const shot = hold ? null : me.fire()
		if (!shot) return false
		shells.fire(me, shot)
		this.fireSpot = { x: me.pos.x, z: me.pos.z }
		this.shots++
		return true
	}

	/**
	 * Scout discipline beyond its harassing range: no shot unless a track shows (`side`) and is still whole, or the
	 * target is weak enough to finish.
	 */
	private savesShot(target: Tank, d: number, side: number): boolean {
		if (!this.trackHunter || (this.snapShots && d < this.snapReach)) return false
		return !(side && target.tracked <= 0) && target.hpFrac > BOT_AI.gunner.scoutFinishHp
	}

	/**
	 * A scout's spot on `t`, looked for again a few times a second: the running gear on the side it shows while the
	 * track is whole (or nearly put back on), otherwise the plate along the line from our gun that its shell goes
	 * through best; low on a turret (the ring) and over the engine count a little extra.
	 */
	private findSpot(t: Tank, side: number) {
		const cfg = BOT_AI.gunner.weak
		if (t === this.spotFor && this.spotAge < cfg.every) return
		this.spotFor = t
		this.spotAge = 0
		const me = this.me
		const s = t.def.shape
		const spots = weakSpots(t)
		const trackUp = side !== 0 && t.tracked <= cfg.retrack
		if (trackUp) spots.push({ along: 0, across: side * s.hullW * 0.45, up: s.trackH * 0.5, worth: 0 })
		gunOrigin(me, muzzle)
		let best: WeakSpot | null = null
		for (const sp of spots) {
			const plate = aimedArmor(me, t, muzzle, spotPoint(t, sp, tmp))
			// The barrel in the way: a shell there does the target no harm
			if (!plate || plate.part === 'gun') continue
			let pen = 0
			if (!plate.ricochet && !plate.blocked) {
				if (!me.ammoDef.he) pen = penChance(me.shellPen, plate.effective)
				else if (me.shellPen >= plate.effective) pen = 1
				else pen = me.shellDmg * COMBAT.heNonPenFactor > plate.effective * COMBAT.heArmorFactor ? 0.4 : 0
			}
			if (plate.part === 'tracks') sp.worth = trackUp ? COMBAT.trackHitChance + pen * 0.3 : pen * 0.5
			else {
				const ring = plate.ring && t.ringDamaged <= 0 ? cfg.ringBonus : 0
				sp.worth = pen * (1 + ring + (plate.engine ? cfg.engineBonus : 0))
			}
			if (!best || sp.worth > best.worth) best = sp
		}
		this.spot = best
	}

	/** Gun not yet at the elevation the shot needs, or unable to get there from this slope. */
	private elevationHold(d: number, dt: number, loose: number): HoldFire | null {
		const me = this.me
		const g = me.def.gun
		const tol = g.howitzer ? BOT_AI.gunner.artyPitchTolerance : (0.004 + 1.5 / d) * loose
		// A howitzer at its stop below a steeper arc fires from there (on a slope, `howitzerSolve` leaves that to the shot)
		const want = g.howitzer ? Math.min(me.pitchWant, g.elevMax) : me.pitchWant
		if (Math.abs(want - me.gunPitch) <= tol) {
			this.elevTimer = 0
			return null
		}
		if (me.pitchWant >= g.elevMin && me.pitchWant <= g.elevMax) return 'laying'
		this.elevTimer += dt // the driver looks for another spot once this builds up
		return 'elev'
	}

	/** Aim at the target centre with a lead and a skill-scaled error that is re-rolled every 1.5 s. */
	private lay(t: Tank, d: number, trackSide: number) {
		const me = this.me
		const g = me.def.gun
		if (this.aimErrTimer <= 0) {
			this.aimErrTimer = BOT_AI.gunner.aimErrorReroll
			const kind = g.howitzer ? 0.4 : me.def.role === 'td' ? BOTS.td.aimError : 1
			const e = BOTS.aimErrorMax * (1 - this.skill) * kind
			this.aimErr = {
				x: (Math.random() - 0.5) * 2 * e,
				y: (Math.random() - 0.5) * e,
				z: (Math.random() - 0.5) * 2 * e,
			}
		}
		const v = g.shellSpeed * me.ammoDef.speedMult
		const tf = g.howitzer ? (howitzerSolve(d, 0, g)?.time ?? 0) : flightTime(d, solveElevation(d, 0, v) ?? 0, v)
		const lead = g.howitzer ? 1 : this.skill * 0.9
		const tx = t.pos.x + t.fx * t.speed * tf * lead
		const tz = t.pos.z + t.fz * t.speed * tf * lead
		if (this.aimTurret && !g.howitzer) {
			// Hull-down target: the turret is all there is to shoot at
			const c = turretPoint(t, tmp)
			const ox = t.speed * tf * lead
			me.aimTarget.set(
				c.x + t.fx * ox + this.aimErr.x,
				c.y + this.aimErr.y * 0.5,
				c.z + t.fz * ox + this.aimErr.z,
			)
			return
		}
		if (this.spot) {
			// A scout's chosen spot, carried along with the target's motion
			spotPoint(t, this.spot, tmp)
			const e = 0.5
			me.aimTarget.set(
				tmp.x + (tx - t.pos.x) + this.aimErr.x * e,
				tmp.y + this.aimErr.y * e * 0.5,
				tmp.z + (tz - t.pos.z) + this.aimErr.z * e,
			)
			return
		}
		// Smart gunners aim at the lower hull / side; greener ones at the middle
		if (trackSide) {
			// The running gear on the side facing us: low, at the outer edge of the hull
			const k = trackSide * t.def.shape.hullW * 0.45
			const y = t.pos.y + t.def.shape.trackH * 0.5
			me.aimTarget.set(tx + t.fz * k + this.aimErr.x, y + this.aimErr.y * 0.3, tz - t.fx * k + this.aimErr.z)
			return
		}
		const aimY = t.pos.y + (this.skill > 0.6 ? t.view.hullTop * 0.7 : t.view.hullTop * 0.9)
		me.aimTarget.set(tx + this.aimErr.x, aimY + this.aimErr.y, tz + this.aimErr.z)
	}

	/** Rocket mortar: the blast must catch neither a friend next to the target nor, point blank, the vehicle itself. */
	private blastHold(w: WorldRefs, t: Tank, d: number): HoldFire | null {
		const me = this.me
		const r = me.def.gun.splash ?? 0
		if (d < r * BOT_AI.gunner.mortarMinRange) return 'too-close'
		return friendNear(w, me, t, r) ? 'friend-near' : null
	}

	/**
	 * Ammo choice from the plate we are most likely to hit. The shell in the gun keeps its place until the plate is
	 * clearly wrong for it (a turning target would flip it back and forth), and the swap is made while it is free:
	 * early in the reload (or costs little). Otherwise it swaps only out of a shell that cannot go through.
	 */
	private chooseAmmo(facing: number) {
		const me = this.me
		const g = me.def.gun
		if (g.magazine) return
		const heGun = !!g.derp || !!g.mortar
		let want: AmmoId = heGun ? 'he' : 'ap'
		if (!heGun) {
			const thin = g.pen * AMMO.he.penMult * (me.ammo === 'he' ? 0.95 : 0.85)
			if (facing <= thin)
				want = 'he' // thin plate: HE goes through and hits 45 % harder
			else if (penChance(g.pen, facing) < (me.ammo === 'apcr' ? 0.45 : 0.35) && me.ammoCount.apcr > 0)
				want = 'apcr'
		}
		if (want === me.ammo) return
		// What the swap adds to the reload (see Tank.setAmmo)
		const cost = Math.min(me.reloadTime, COMBAT.swapReloadMax) - me.reload
		const useless = penChance(me.shellPen, facing) < BOT_AI.gunner.hopelessPenChance
		if (cost <= BOT_AI.gunner.freeSwap || useless) me.setAmmo(want)
	}

	/** Loaded, settled and past the reaction delay? */
	private readiness(d: number): HoldFire | null {
		const me = this.me
		const g = me.def.gun
		// Between rounds only the weapon cycle gates the burst. All alignment and safety checks still run.
		if (this.burst && me.reload > 0 && me.magLeft > 0) return 'reload'
		if (me.reload > 0) {
			this.reaction =
				(BOTS.reactionMin + Math.random() * (BOTS.reactionMax - BOTS.reactionMin)) * (1.3 - this.skill)
			return 'reload'
		}
		if (this.burst?.active) return null
		if (this.burst?.paused) return 'reaction'
		// Aimed fire: the better the gunner, the further it lets the reticle settle (artillery and tank destroyers a
		// little further still)
		const snap = this.snapShots && d < this.snapReach
		const patient = g.howitzer ? 0.85 : me.def.role === 'td' ? BOTS.td.settle : 1
		const settled = (BOTS.aimBloomMax - BOTS.aimBloomSkill * this.skill) * patient
		if (me.bloom > (snap ? BOT_AI.gunner.snapBloom : settled)) return 'bloom'
		if (this.reaction > 0 && !snap) return 'reaction'
		return null
	}

	/** Line of fire to the target: probed a few times a second, not every frame (a probe is a terrain and building walk). */
	private watchSight(w: WorldRefs, t: Tank, fresh = false) {
		if (!fresh && t === this.sightFor && this.sightAge < BOT_AI.gunner.sightInterval) return
		this.sightFor = t
		this.sightAge = 0
		this.sight = gunSight(w, this.me, t)
	}

	/** Direct fire: our muzzle to the target through buildings or terrain = no shot; no friends in the line. */
	private lineOfFireHold(w: WorldRefs, t: Tank, d: number, facing: number): HoldFire | null {
		const me = this.me
		const sight = this.sight
		if (!sight) return 'los'
		// The visible part changed (the target went hull-down, or came out): lay on it before shooting
		const turret = sight === 'turret'
		if (turret !== this.aimTurret) {
			this.aimTurret = turret
			return 'laying'
		}
		if (friendInLine(w, me, t, d)) return 'friend'
		if (this.burst?.active || (this.burst && !turret && t.tracked <= 0 && trackSide(me, t))) return null
		// A scout holds its fire where it can do nothing (a target nearly done is worth any shot)
		const weak = BOT_AI.gunner.weak
		if (this.spot && this.spot.worth < weak.worthMin && t.hpFrac > BOT_AI.gunner.scoutFinishHp) return 'hopeless'
		// Harassing fire does not wait for a plate it can go through
		if (this.snapShots && d < this.snapReach) return null
		// Wait for a better angle (the driver looks for one), but not for ever
		if (
			penChance(me.shellPen, facing) < BOT_AI.gunner.hopelessPenChance &&
			!me.ammoDef.he &&
			this.skill > 0.5 &&
			d > 120 &&
			this.hopelessTimer < BOT_AI.gunner.hopelessWait
		) {
			return 'hopeless'
		}
		return null
	}
}
