import * as THREE from 'three'
import { AMMO, COMBAT, DRIVE, MORTAR, SCORE, SPOTTING, type AmmoId, type PaintSeason, type TankDef } from '../config'
import { wrapAngle } from '../core/math'
// [air] import { airStep, placeAirBoxes } from '../air/airborne'
// [air] import { gunShot } from '../air/arms'
// [air] import { takeOff } from '../air/flight'
import { type OBB } from '../world/obb'
import type { Props } from '../world/props'
import type { Terrain } from '../world/terrain'
import { AmmoRack } from './ammo'
import { createBoxes, placeBoxes } from './hitBoxes'
import { resolveCollisions, resolvePredicted } from './collisions'
import { Crew, freshStats } from './crew'
import { drive } from './drive'
import { launch, layGun, magazineRound, salvoRound, updateBloom } from './gunnery'
import { laid, viewHalf, viewRange } from './sight'
import { HullRock } from './hullRock'
import { spinTracks, rockWreck, settleWreck, updatePose } from './pose'
import { Siege } from './siege'
import { tickModules } from './modules'
import { SupportLedger } from './support'
import { TankView } from './tankView'
import type { ShotParams, WorldRefs } from './types'

export type { ShotParams, WorldRefs } from './types'

const { clamp } = THREE.MathUtils

let nextUid = 0

/**
 * A vehicle: its state, modules and consumables, ammunition and firing. Driving is in `drive.ts`, laying the gun,
 * the reticle bloom and the shot itself in `gunnery.ts`, collisions in `collisions.ts`, the hull's pose on the ground
 * in `pose.ts`.
 */
export class Tank {
	/** Creation order; pairwise effects (ramming) are resolved once, by the lower uid. */
	readonly uid = nextUid++
	pos = new THREE.Vector3()
	/** Hull heading; forward = (sin yaw, 0, cos yaw). */
	yaw = 0
	/** Cached forward vector. */
	fx = 0
	fz = 1
	/** m/s along forward (negative = reverse). */
	speed = 0
	yawRate = 0
	/** The engine's revs, 0 at idle … 1 at full pull; the gear it drives in, from 0; s left of a shift up (`drive`). */
	revs = 0
	gear = 0
	shift = 0
	/** Relative to the hull. */
	turretYaw = 0
	gunPitch = 0
	/** Gun pitch (turret frame) the aim point needs, before the mount's limits; `gunPitch` chases its clamped value. */
	pitchWant = 0
	/** s the hull has stood still (artillery picks such targets). */
	stillTime = 0
	/** World point the gun is laid on. */
	aimTarget = new THREE.Vector3()
	/** The step of the gun sight the player looks through (`SIGHT`, from 1); 0 out of it, and for a bot. */
	sightStep = 0
	aimDist = 100
	/** The hull rocking on its springs (looks only). */
	readonly rock = new HullRock()
	/** Driver inputs, −1..1. */
	throttle = 0
	steer = 0
	hp: number
	alive = true
	reload = 0
	/** Length of the reload in progress (the HUD ring's full circle). */
	reloadFull = 1
	/** Bloom of the dispersion circle, 0 = fully aimed. */
	bloom = 0
	ammo: AmmoId
	// [no-air] begin
	readonly rack: AmmoRack
	// [no-air] end
	// [air] rack: AmmoRack
	/** s until the track is back on. */
	tracked = 0
	/** s of fire left. */
	burning = 0
	gunDamaged = 0
	/** s of a damaged engine (slower) and a jammed turret ring (slow traverse). */
	engineDamaged = 0
	ringDamaged = 0
	/** s of a damaged ammunition rack (slower reload). */
	rackDamaged = 0
	readonly crew = new Crew()
	/** The ammunition rack went up: the turret is blown off the wreck, or flame jets from its hatch. */
	detonated = false
	repairKit = true
	extinguisher = true
	/** s of concealment penalty after firing. */
	camoFire = 0
	/** Rockets still to leave the rails in the current salvo. */
	salvoLeft = 0
	/** Rounds left in a magazine gun's magazines (`gun.magazine`); 0: fresh ones are in (or going in). */
	magLeft = 0
	/** s the gun was ready before the end of the last step: taken off the wait for a magazine gun's next round. */
	overdue = 0
	/** A siege mortar's hull let down to fire, and the flash of its shot (`gun.siege`). */
	readonly siege = new Siege()
	spottedBy: [boolean, boolean] = [false, false]
	/** Game time each team last saw us. */
	lastSeen: [number, number] = [-99, -99]
	/** The map's weather: its multiplier on the view range, and how far the crew sees at most (m, `hazeSight`). */
	viewMult = 1
	viewCap = Infinity
	/** The level of the person's rank (`standingOf`), for the badge before their name; 0: none known, or a bot. */
	level = 0
	human = false // online: a person drives it (the score table and the name over the tank mark it, and the browser's own player)
	kills = 0
	damageDealt = 0
	/** Damage taken in the battle, over every life. */
	damageTaken = 0
	/** Times knocked out in the battle (more than one only where tanks come back: every mode but a skirmish). */
	deaths = 0
	/** s left in which nothing hurts the tank (just back in the battle); its first shot ends it. */
	shield = 0
	spots = 0
	/** Battle stats behind the ribbons and medals. */
	readonly stats = freshStats()
	/** Per team: the tank that last spotted us for it (gets the assist for damage done to us). */
	spotter: [Tank | null, Tank | null] = [null, null]
	/** Count of hits taken (the HUD flashes on change; fire ticks do not count). */
	hits = 0
	lastHitBy: Tank | null = null
	// [no-air] begin
	readonly view: TankView
	readonly hullBox: OBB
	readonly turretBox: OBB
	// [no-air] end
	// [air] view: TankView
	// [air] hullBox: OBB
	// [air] turretBox: OBB
	/** The commander's cupola on the roof (a weak spot), if the vehicle has one. */
	// [no-air] begin
	readonly cupolaBox: OBB | null
	// [no-air] end
	// [air] cupolaBox: OBB | null
	/** The low open bay behind a casemate (Marder III), if the vehicle has one. */
	// [no-air] begin
	readonly bayBox: OBB | null
	// [no-air] end
	// [air] bayBox: OBB | null
	// [air] /**
	// [air]  * The vehicle it came into the battle in (the garage's pick): it takes the side's aircraft only for a life
	// [air]  * (`refit`), and the battle is recorded for this one.
	// [air]  */
	// [air] readonly homeDef: TankDef
	// [air] /** Wants the side's aircraft when it comes back (the choice on the map of places, a bot's roll). */
	// [air] wantsAir = false
	// [air] /** An aircraft: its bomb aboard (0 or 1), s over its base rearming, and down on the ground (gone from the field). */
	// [air] bombs = 0
	// [air] rearming = 0
	// [air] crashed = false
	// [air] /** An aircraft got its bomb and rounds back over its base, or struck the ground (sound, a burst, a line). */
	// [air] onRearm?: () => void
	// [air] onCrash?: () => void
	// [air] /** The models made for it so far, by vehicle id (an aircraft taken again reuses its model). */
	// [air] private readonly models = new Map<string, { view: TankView; rack: AmmoRack }>()
	/** s until the next rocket of a salvo leaves the rails. */
	salvoTimer = 0
	/** s spent at the base restocking used consumables. */
	kitTimer = 0
	/** Hull roll and pitch on the ground (eased toward the suspension's pose). */
	roll = 0
	pitch = 0
	/** rad/s of turret traverse, and of laying for range (the gun's pitch, or a howitzer's range change as an angle). */
	turretRate = 0
	elevRate = 0

	/**
	 * The circle fought over the tank stands in, by its owner (−1: neutral); null: in none. Kept by `Capture` every
	 * frame, for the points of the fight for a circle (`SCORE.support.point`).
	 */
	circle: 0 | 1 | -1 | null = null
	/** Told when the tank is knocked out, and by whom (its battle sets it: `Simulation.onDestroyed`). */
	onDestroyed: ((t: Tank, by: Tank | null) => void) | null = null
	/** Who damaged it in this life and who called the artillery onto it: the support others earn off it. */
	readonly support = new SupportLedger()

	constructor(
		// [no-air] begin
		readonly def: TankDef,
		// [no-air] end
		// [air] public def: TankDef,
		readonly team: 0 | 1,
		/** A bot's call sign, or the name of the person at the controls (it changes when a person takes a bot's seat). */
		public name: string,
		/** A person drives it: the browser's own player, or on the server anyone connected. */
		public isPlayer: boolean,
		// [no-air] begin
		season: PaintSeason = 'summer',
		// [no-air] end
		// [air] private readonly season: PaintSeason = 'summer',
	) {
		// [air] this.homeDef = def
		this.hp = def.hp
		this.crew.size = def.crew ?? 4
		this.ammo = this.stockAmmo
		this.rack = new AmmoRack(def)
		this.view = new TankView(def, def.nation, Math.random() * 100, season)
		// [air] this.models.set(def.id, { view: this.view, rack: this.rack })
		const boxes = createBoxes(def, this.view)
		this.hullBox = boxes.hull
		this.turretBox = boxes.turret
		this.cupolaBox = boxes.cupola
		this.bayBox = boxes.bay
		// [air] }
		// [air]
		// [air] /**
		// [air]  * Into another vehicle between two lives (its side's aircraft, or back into its own): the model in the scene where
		// [air]  * the old one was, the hit boxes, the ammunition and the crew of that one. `spawn` follows.
		// [air]  */
		// [air] refit(def: TankDef) {
		// [air] 	if (def === this.def) return
		// [air] 	const parent = this.view.group.parent
		// [air] 	parent?.remove(this.view.group)
		// [air] 	let model = this.models.get(def.id)
		// [air] 	if (!model) {
		// [air] 		model = { view: new TankView(def, def.nation, Math.random() * 100, this.season), rack: new AmmoRack(def) }
		// [air] 		this.models.set(def.id, model)
		// [air] 	}
		// [air] 	this.def = def
		// [air] 	this.view = model.view
		// [air] 	this.rack = model.rack
		// [air] 	this.view.group.visible = true
		// [air] 	parent?.add(this.view.group)
		// [air] 	const boxes = createBoxes(def, this.view)
		// [air] 	this.hullBox = boxes.hull
		// [air] 	this.turretBox = boxes.turret
		// [air] 	this.cupolaBox = boxes.cupola
		// [air] 	this.bayBox = boxes.bay
		// [air] 	this.crew.size = def.crew ?? 4
	}

	// ---------------------------------------------------------------- derived values

	get hpFrac() {
		return this.hp / this.def.hp
	}
	get radius() {
		return Math.max(this.def.shape.hullW, this.def.shape.hullL * 0.6) / 2
	}
	get mass() {
		return this.def.hp
	}
	get ammoDef() {
		return AMMO[this.ammo]
	}
	/** Current shell's pen/damage after the ammo multipliers. */
	get shellPen() {
		return this.def.gun.pen * this.ammoDef.penMult
	}
	get shellDmg() {
		return this.def.gun.dmg * this.ammoDef.dmgMult
	}
	/**
	 * View range now: the vehicle's, the weather's share of it, farther through the gun sight, no farther than the
	 * haze, less with the commander wounded.
	 */
	get viewRange() {
		return viewRange(this)
	}
	/** Where the crew looks (rad, world): along the turret, the player's too (the camera turns faster than it). */
	get viewYaw() {
		return this.worldTurretYaw
	}
	/** Half of the view sector now, rad: the vehicle's, narrower through the gun sight. */
	get viewHalf() {
		return viewHalf(this)
	}
	/** Is the point inside the view sector (the range is the caller's business)? */
	looksAt(x: number, z: number): boolean {
		const off = Math.atan2(x - this.pos.x, z - this.pos.z) - this.viewYaw
		return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= this.viewHalf
	}
	/** Bloom at top speed: how wide this vehicle's dispersion circle opens on the move. */
	get aimSpread() {
		return this.def.aimSpread ?? DRIVE.aimSpread[this.def.role]
	}
	/** Radius of the dispersion circle in metres at 100 m. */
	get reticle() {
		return laid(this) * (1 + this.bloom) * (this.gunDamaged > 0 ? COMBAT.gunDamageDispersion : 1) * this.crew.aim
	}
	/** Convergence for the dispersion circle's colour: green once aimed, yellow while settling, red wide open. */
	get aimClass(): 'green' | 'yellow' | 'red' {
		return this.bloom <= DRIVE.aimedBloom ? 'green' : this.bloom <= DRIVE.looseBloom ? 'yellow' : 'red'
	}
	/** Turret (or casemate gun) traverse, rad/s: a jammed ring slows it. */
	get traverse() {
		return this.def.turretTurn * (this.ringDamaged > 0 ? COMBAT.ringTurn : 1)
	}
	/** Top speed and acceleration × (damaged engine). */
	get engine() {
		return this.engineDamaged > 0 ? COMBAT.engineSpeed : 1
	}
	/** Rounds left of each shell, the full load, and the share left of the whole load. */
	get ammoCount() {
		return this.rack.count
	}
	get ammoFull() {
		return this.rack.full
	}
	get ammoShare() {
		return this.rack.share
	}
	/** Any module that a repair kit puts right. */
	get damagedModules() {
		return this.tracked > 0 || this.engineDamaged > 0 || this.ringDamaged > 0 || this.gunDamaged > 0
	}
	/** Reload of the next shot: a wounded loader and a damaged rack slow it. */
	get reloadTime() {
		const rack = this.rackDamaged > 0 ? COMBAT.rackReload : 1
		return this.def.gun.reload * this.crew.reload * rack
	}

	get worldTurretYaw() {
		return this.yaw + this.turretYaw
	}
	/** The stock shell for this gun: HE for howitzers, derp guns and the rocket mortar, AP otherwise. */
	get stockAmmo(): AmmoId {
		const g = this.def.gun
		return g.howitzer || g.derp || g.mortar ? 'he' : 'ap'
	}
	/**
	 * The rocket mortar and the rocket launchers: the round or the rails are loaded at a halt; true while driving holds
	 * the loading back (`MORTAR.movingReload`).
	 */
	get loadingStalled(): boolean {
		const g = this.def.gun
		return (!!g.mortar || !!g.salvo) && this.reload > 0 && Math.abs(this.speed) > MORTAR.standSpeed
	}
	turretForward(out = { x: 0, z: 0 }) {
		const a = this.worldTurretYaw
		out.x = Math.sin(a)
		out.z = Math.cos(a)
		return out
	}
	/** Eye point for spotting checks (commander's cupola). */
	eye(out: THREE.Vector3) {
		return out.set(this.pos.x, this.pos.y + this.view.hullTop + this.def.shape.tH * 0.6, this.pos.z)
	}

	/** The hull drives or turns (a creep or a nudge of the tracks is neither). */
	get moving(): boolean {
		return Math.abs(this.speed) > 0.5 || Math.abs(this.yawRate) > 0.1
	}

	/** Concealment 0..1 at this moment. */
	camo(props: Props, terrain: Terrain): number {
		// [air] // An aircraft in the sky: no bush or wood hides it
		// [air] if (this.def.air) return this.def.camo
		let c = this.def.camo
		if (props.bushAt(this.pos.x, this.pos.z))
			c += terrain.season === 'winter' ? SPOTTING.bareBushCamo : SPOTTING.bushCamo
		else if (terrain.biome(this.pos.x, this.pos.z) === 'forest') c += SPOTTING.forestCamo
		if (this.moving) c -= SPOTTING.movingPenalty[this.def.role]
		if (this.camoFire > 0) c -= SPOTTING.firePenalty * Math.min(1, this.camoFire)
		return clamp(c, 0, 0.9)
	}

	// ---------------------------------------------------------------- lifecycle

	spawn(x: number, z: number, yaw: number, terrain: Terrain) {
		this.pos.set(x, terrain.height(x, z), z)
		this.yaw = yaw
		this.syncAxes()
		this.speed = this.yawRate = this.turretYaw = this.gunPitch = this.stillTime = 0
		this.revs = this.gear = this.shift = 0
		this.throttle = this.steer = 0
		this.hp = this.def.hp
		this.alive = true
		this.reload = 0
		this.bloom = DRIVE.spawnBloom
		this.tracked = this.burning = this.gunDamaged = this.rackDamaged = this.camoFire = 0
		this.engineDamaged = this.ringDamaged = 0
		this.crew.reset()
		this.detonated = false
		this.ammo = this.stockAmmo
		this.rack.refill()
		this.repairKit = this.extinguisher = true
		this.kitTimer = 0
		this.spottedBy = [false, false]
		this.spotter = [null, null]
		this.lastSeen = [-99, -99]
		this.salvoLeft = this.magLeft = this.overdue = 0
		this.siege.reset(this)
		this.shield = 0
		this.lastHitBy = null
		this.support.reset()
		this.aimTarget.set(x + this.fx * 100, this.pos.y + 1.5, z + this.fz * 100)
		this.view.setWreck(false)
		this.view.group.visible = true
		this.rock.reset()
		// [air] this.bombs = 0
		// [air] this.crashed = false
		// [air] if (this.def.air) {
		// [air] 	takeOff(this, terrain)
		// [air] 	placeAirBoxes(this)
		// [air] 	return
		// [air] }
		// Settled on the new ground at once: eased from the wreck's tilt, it (and its hit boxes) would lean a while
		updatePose(this, terrain, undefined, true)
	}

	dispose() {
		// [no-air] begin
		this.view.dispose()
		// [no-air] end
		// [air] for (const m of this.models.values()) m.view.dispose()
	}

	/** Wrap the heading and refresh the forward vector after it changed. */
	syncAxes() {
		this.yaw = wrapAngle(this.yaw)
		this.fx = Math.sin(this.yaw)
		this.fz = Math.cos(this.yaw)
	}

	// ---------------------------------------------------------------- damage and consumables

	/**
	 * Damage from any source; returns true when this destroyed the tank. `impact` = a hit (flash), not a fire tick.
	 * Friendly fire hurts but earns the shooter nothing: only damage and kills on the enemy count in the score.
	 */
	damage(amount: number, from: Tank | null, impact = true): boolean {
		if (!this.alive || amount <= 0 || this.shield > 0) return false
		this.damageTaken += Math.min(amount, this.hp)
		this.hp -= amount
		const enemy = from !== null && from.team !== this.team
		if (from) this.lastHitBy = from
		if (enemy) {
			const dealt = Math.min(amount, this.hp + amount)
			from.damageDealt += dealt
			if (this.circle !== null) pointFight(from, this.circle, dealt * SCORE.support.point.damage)
			this.support.hit(this, from, dealt)
		}
		if (impact) {
			this.hits++
			this.view.hitFlash()
		}
		if (this.hp > 0) return false
		this.hp = 0
		this.alive = false
		this.deaths++
		this.burning = this.tracked = 0
		this.throttle = this.steer = this.speed = 0
		this.revs = this.gear = this.shift = 0
		this.view.setWreck(true)
		if (this.detonated) this.view.cookOff()
		if (enemy) {
			from.kills++
			if (this.circle !== null) pointFight(from, this.circle, SCORE.support.point.kill)
		}
		this.support.knockedOut(enemy ? from : null)
		this.onDestroyed?.(this, from)
		return true
	}

	/** The repair kit puts every damaged module right: track, engine, turret ring, gun. */
	useRepairKit(): boolean {
		if (!this.repairKit || !this.damagedModules) return false
		this.repairKit = false
		this.tracked = this.engineDamaged = this.ringDamaged = this.gunDamaged = 0
		return true
	}

	useExtinguisher(): boolean {
		if (!this.extinguisher || this.burning <= 0) return false
		this.extinguisher = false
		this.burning = 0
		return true
	}

	// ---------------------------------------------------------------- gun

	setAmmo(id: AmmoId): boolean {
		if (this.ammo === id || this.ammoCount[id] <= 0 || (this.def.gun.salvo && id !== 'he')) return false
		this.ammo = id
		// Swapping a loaded gun costs part of the reload
		const swap = Math.min(this.reloadTime, COMBAT.swapReloadMax)
		if (swap > this.reload) this.reload = this.reloadFull = swap
		return true
	}

	/**
	 * Fire the gun if loaded; returns the shot or null. An empty rack swaps to the shell with the most rounds left
	 * instead of firing (nothing at all left: the gun stays silent until the base tops it up).
	 */
	fire(): ShotParams | null {
		if (!this.alive || this.reload > 0 || this.salvoLeft > 0 || this.siege.hold(this)) return null
		if (this.ammoCount[this.ammo] <= 0) {
			this.setAmmo(this.rack.fallback(this.stockAmmo))
			return null
		}
		const g = this.def.gun
		this.shield = 0
		this.reload = this.reloadFull = this.reloadTime
		if (g.magazine) magazineRound(this, g.magazine)
		this.ammoCount[this.ammo]--
		this.camoFire = SPOTTING.firePenaltyTime
		if (g.siege) this.siege.fired()
		if (g.salvo) {
			this.salvoLeft = g.salvo - 1
			this.salvoTimer = g.salvoInterval ?? COMBAT.salvoInterval
		}
		// [no-air] begin
		return launch(this)
		// [no-air] end
		// [air] return this.def.air ? gunShot(this) : launch(this)
	}

	/** Rocket launchers: the rest of the salvo leaves the rails on its own; polled every frame by the game loop. */
	salvoTick(dt: number): ShotParams | null {
		return salvoRound(this, dt)
	}

	/** Blast radius of the loaded shell, m (0 unless it is high explosive). */
	get splashRadius(): number {
		const g = this.def.gun
		return this.ammoDef.he ? (g.splash ?? Math.max(COMBAT.splashMin, g.caliber * COMBAT.splashPerCaliber)) : 0
	}

	// ---------------------------------------------------------------- simulation

	update(dt: number, w: WorldRefs) {
		// [air] if (this.def.air) {
		// [air] 	airStep(this, dt, w, () => tickModules(this, dt))
		// [air] 	return
		// [air] }
		this.view.update(dt)
		if (!this.alive) {
			settleWreck(this, w.terrain)
			if (this.rock.active) rockWreck(this, dt)
			placeBoxes(this)
			return
		}
		if (tickModules(this, dt)) return
		drive(this, dt, w.terrain)
		this.stillTime = this.moving ? 0 : this.stillTime + dt
		resolveCollisions(this, w, dt)
		spinTracks(this, dt)
		layGun(this, dt)
		updateBloom(this, dt)
		updatePose(this, w.terrain, dt)
		placeBoxes(this)
	}

	/**
	 * The browser's own vehicle in an online battle, driven ahead of the server on the player's controls so that it
	 * answers them at once: the engine, the tracks, the walls and the turret, as `update` does, but no modules, no
	 * damage and no other vehicle moved (`resolvePredicted`). The server's snapshots correct it (`net/predict.ts`);
	 * `puppet` then sets it on the ground and draws it.
	 */
	predict(dt: number, w: WorldRefs) {
		if (!this.alive) return
		drive(this, dt, w.terrain)
		resolvePredicted(this, w, dt)
		layGun(this, dt)
	}

	/**
	 * A shove on the top of the hull along the world direction (dx, dz), swinging it about `peak` rad on its springs:
	 * the recoil of its own gun, a shell striking it, a blast beside it. Looks only.
	 */
	shove(dx: number, dz: number, peak: number) {
		const l = Math.hypot(dx, dz)
		if (l < 1e-6 || peak <= 0) return
		// Hull frame: z forward, x to the left
		this.rock.shove((dx * this.fz - dz * this.fx) / l, (dx * this.fx + dz * this.fz) / l, peak)
	}

	/**
	 * Cheap pre-filter: does the ground-plane segment pass within reach of this tank? Round the hull, or (`barrel`,
	 * for what may strike the gun: a shell, the reticle's line) as far as the muzzle.
	 */
	nearSegment(ax: number, az: number, bx: number, bz: number, barrel = false): boolean {
		const r = Math.max(this.def.shape.hullL * 0.7, barrel ? this.view.barrelReach : 0)
		const dx = bx - ax
		const dz = bz - az
		const l2 = dx * dx + dz * dz || 1
		const tt = clamp(((this.pos.x - ax) * dx + (this.pos.z - az) * dz) / l2, 0, 1)
		return Math.hypot(this.pos.x - (ax + dx * tt), this.pos.z - (az + dz * tt)) < r
	}
}

/** `points` of score to `by` for an enemy hit in a circle of `owner`: its defence if `by`'s side holds it, else its attack. */
function pointFight(by: Tank, owner: 0 | 1 | -1, points: number) {
	if (owner === by.team) by.stats.pointDefense += points
	else by.stats.pointAttack += points
}
