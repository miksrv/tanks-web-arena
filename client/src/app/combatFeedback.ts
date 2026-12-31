import * as THREE from 'three'
import { CAMERA, FX_SHOT, GUN_SOUND, HULL_ROCK, hitKind, MORTAR, TERRAIN_GEN, type CrewRole } from '@game/config'
import type { CameraRig } from '../camera'
import type { HitResult } from '@game/combat/armor'
import type { Impact, SplashHit } from '@game/combat/shells'
import type { Audio } from '../fx/audio'
import type { Particles } from '../fx/particles'
import type { Hud } from '../hud'
import type { Simulation } from '@game/simulation'
import { rockAngle } from '@game/tank/hullRock'
import type { ShotParams, Tank } from '@game/tank/tank'
import type { BattleReport } from './battleReport'
import { COLOR, hitTakenText, killHtml, playerHitText } from './messages'
import { cap, t } from '../i18n'
import { vehicleName } from '../i18n/names'

interface FeedbackDeps {
	hud: Hud
	particles: Particles
	audio: Audio
	rig: CameraRig
	sim: Simulation
	report: BattleReport
	/** The current round's player tank (it changes every round). */
	player: () => Tank
	/** Every vehicle of the round. */
	tanks: () => readonly Tank[]
	/** A gun went off at (x, z): the birds of the cover around it rise. */
	startle: (x: number, z: number) => void
}

const SHAKE = CAMERA.shake
/** The size of the burst (`particles.impact`) of a shell on a building, a rock or a tree, at the least. */
const SOLID_BURST = 0.35
/** The colour of the chips a shell knocks out of a wall or a bridge: a dusty brown for brick, stone and timber alike. */
const WALL_CHIPS = [0.5, 0.36, 0.28] as const

/**
 * The men a hit wounded, by the seat each one holds in `tank`'s crew: «ранен наводчик, контужен командир» (gunner
 * wounded, commander stunned).
 */
function woundsText(tank: Tank, roles: readonly (CrewRole | null)[]): string {
	return roles
		.filter((r): r is CrewRole => r !== null)
		.map((r) => t(`battle.wound.${tank.crew.seatOf(r)}`))
		.join(', ')
}

/** How big a solid shot's strike is drawn (`FX_SHOT.strike`). */
function strikeSize(by: Tank): number {
	const { caliber, range } = FX_SHOT.strike
	return THREE.MathUtils.clamp(by.def.gun.caliber / caliber, ...range)
}

interface PendingImpact {
	x: number
	y: number
	z: number
	damage: number
}

/** A tank's or a tank destroyer's shell went in (a howitzer's, a rocket's or the Sturmtiger's is `hitKind` 'hard'). */
function pierced(hit: HitResult, by: Tank): boolean {
	return hit.penetrated && !hit.ricochet && hitKind(by.def.gun) !== 'hard'
}

/**
 * Turns combat events (shots, hits, splash, kills) into particles, sound, camera shake and HUD messages.
 * Every shot (player, bots, salvo rockets) goes through `Shells.onFire`, so the muzzle effects are shared.
 */
export class CombatFeedback {
	// Fall-of-shot feedback for the player's howitzer: the impact is remembered for the frame, and if neither the
	// direct hit nor the splash hurt anyone, a "miss" marker pops up where the shell landed.
	private playerImpact: PendingImpact | null = null
	private pendingDirect = 0
	/** The shell that struck last glanced off (`onTankHit` comes just before its `onImpact`): no hit is heard. */
	private glanced = false
	/**
	 * The shell that struck last was a tank's or a tank destroyer's and went in (likewise): its blow on the armour
	 * (`ARMOR_HIT_SOUND`) is heard alone, without the burst.
	 */
	private pierced = false
	/** The vehicle that went up last (`onDestroyed` comes before the hit that did it): its blast stands for the hit. */
	private died: Tank | null = null

	constructor(private readonly d: FeedbackDeps) {
		const { shells } = d.sim
		shells.onFire = (owner, p) => this.onFire(owner, p)
		shells.onTankHit = (target, by, hit, shell) => this.onTankHit(target, by, hit, shell.ammo.he)
		shells.onImpact = (imp, by) => this.onImpact(imp, by)
		shells.onSplash = (target, by, hit) => this.onSplash(target, by, hit)
		shells.onTrail = (x, y, z) => d.particles.smoke(x, y, z, 0.6)
		d.sim.onDestroyed = (t, by) => this.onDestroyed(t, by)
	}

	/** Call after the shells have moved: shows «Мимо» (Miss) for a player howitzer round that hurt nobody. */
	flushMissMarker() {
		const imp = this.playerImpact
		if (!imp) return
		if (imp.damage <= 0)
			this.d.hud.popup(t('battle.hit.miss'), new THREE.Vector3(imp.x, imp.y + 2, imp.z), COLOR.warn)
		this.playerImpact = null
	}

	private onFire(owner: Tank, p: ShotParams) {
		const { particles, audio, rig } = this.d
		const player = this.d.player()
		const at = owner === player ? null : p.origin
		if (owner === player) this.d.report.shot()
		const { gun } = owner.def
		particles.muzzle(p.origin, p.dir, p.rocket ? p.caliber * 0.6 : p.caliber, gun.magazine ? FX_SHOT.rapidSmoke : 1)
		if (owner === player && rig.mode === 'sniper' && !gun.magazine) particles.sightSmoke(rig.camera, p.caliber)
		this.d.startle(p.origin.x, p.origin.z)
		audio.gun(gun.sound, gun.caliber, at, gun.salvo !== undefined)
		// The old sounds: silent while the sounds are made anew (`SOUND_REBUILD`)
		if (p.rocket || p.shock) audio.rocket(at)
		const brake = (owner.def.shape.gunLook?.brake ?? 'none') !== 'none'
		if (!p.rocket) {
			const howitzer = gun.howitzer === true || gun.derp === true || gun.mortar === true
			audio.shot({ caliber: p.caliber, velocity: p.speed, brake, howitzer }, at)
		}
		if (owner === player) {
			// The player's own shot: the camera is thrown back against it and the view jumps up
			const k = p.shock ? MORTAR.shake : p.rocket ? SHAKE.rocket : SHAKE.shot[0] + p.caliber * SHAKE.shot[1]
			// Keep automatic bursts readable. A brake limits pitch, steep howitzers push less horizontally.
			const impulse = k * (gun.magazine ? 0.45 : 1)
			rig.addShake(impulse)
			rig.knock(
				-p.dir.x,
				-p.dir.z,
				impulse * Math.hypot(p.dir.x, p.dir.z),
				p.rocket ? 0 : impulse * (brake ? 0.75 : 1),
			)
		} else if (!p.rocket) {
			// Somebody else's gun going off close by
			rig.blast(p.origin.x, p.origin.y, p.origin.z, Math.min(SHAKE.nearShotMax, p.caliber * SHAKE.nearShot))
		}
	}

	/**
	 * A blast of `power` (about 0..1.2) in the world: the camera feels it by the distance, and the vehicles within
	 * `radius` m rock away from it (`except`: the one that was hit directly or is going up itself).
	 */
	private blast(x: number, y: number, z: number, power: number, radius: number, except: Tank | null = null) {
		this.d.rig.blast(x, y, z, power)
		for (const v of this.d.tanks()) {
			if (v === except || !v.view.group.visible) continue
			const dx = v.pos.x - x
			const dz = v.pos.z - z
			const d = Math.hypot(dx, dz)
			if (d >= radius) continue
			const k = power * (1 - d / radius) * Math.sqrt(HULL_ROCK.refHp / v.def.hp)
			// Right on top of it there is no "away": any way will do
			if (d < 0.5) v.shove(Math.random() - 0.5, Math.random() - 0.5, HULL_ROCK.blast * k)
			else v.shove(dx, dz, HULL_ROCK.blast * k)
		}
	}

	/** What a shell striking `target` sounds like, and what it leaves for its burst (`onImpact`). */
	private hitSound(target: Tank, by: Tank, hit: HitResult, he: boolean) {
		// The shot that killed it is heard as the blast (`onDestroyed`), not as its blow on the armour
		// (a vehicle that went up earlier, by fire or a splash, and came back is alive: its hits are heard)
		if (target !== this.died || target.alive)
			this.d.audio.hit(hit, hit.penetrated, hit.ricochet, by.def.gun.caliber, he, hitKind(by.def.gun) === 'hard')
		this.died = null
		this.glanced = hit.ricochet
		this.pierced = pierced(hit, by)
	}

	private onTankHit(target: Tank, by: Tank, hit: HitResult, he: boolean) {
		const { particles, audio, hud, rig } = this.d
		const player = this.d.player()
		this.d.report.hit(target, by, player, hit)
		particles.armorHit(hit.x, hit.y, hit.z, hit.penetrated, hit.ricochet, strikeSize(by))
		this.hitSound(target, by, hit, he)
		// The shell's way, near enough: from the gun that fired to the vehicle it struck
		const wayX = target.pos.x - by.pos.x
		const wayZ = target.pos.z - by.pos.z
		const bounce = hit.penetrated ? 1 : HULL_ROCK.bounce
		target.shove(wayX, wayZ, rockAngle(by.def.gun.caliber, target.def.hp) * HULL_ROCK.hit * bounce)
		if (by === player) {
			this.pendingDirect += hit.damage
			const msg = playerHitText(hit)
			hud.log(msg.text, msg.color)
			if (hit.tracked) hud.log(t('battle.crit.tracked'), COLOR.damage)
			if (hit.fire) hud.log(t('battle.crit.fire'), COLOR.fire)
			if (hit.crew) {
				hud.log(t('battle.crit.crew', { wounds: woundsText(target, [hit.crew, hit.crew2]) }), COLOR.damage)
			}
			if (hit.ammoRack === 'damaged') hud.log(t('battle.crit.ammoRack'), COLOR.damage)
			if (hit.engine) hud.log(t('battle.crit.engine'), COLOR.damage)
			if (hit.ring) hud.log(t('battle.crit.ring'), COLOR.damage)
			if (hit.gunHit) hud.log(t('battle.crit.gun'), COLOR.damage)
			if (hit.damage > 0) {
				hud.popup(`−${Math.round(hit.damage)}`, new THREE.Vector3(hit.x, hit.y + 1.5, hit.z), COLOR.damage)
			}
		}
		if (target === player) {
			const hurt = Math.min(1, hit.damage / (player.def.hp * SHAKE.hitFull))
			const k = SHAKE.hit[0] + SHAKE.hit[1] * hurt
			rig.addShake(k)
			rig.knock(wayX, wayZ, k)
			const msg = hitTakenText(hit, by)
			hud.log(msg.text, msg.color)
			if (hit.tracked) hud.log(t('battle.hurt.tracked'), COLOR.damage)
			if (hit.fire) {
				hud.log(t('battle.hurt.fire'), COLOR.fire)
				audio.alarm()
			}
			if (hit.crew) {
				const wounds = cap(woundsText(target, [hit.crew, hit.crew2]))
				hud.log(t('battle.hurt.crew', { wounds }), COLOR.damage)
			}
			if (hit.ammoRack === 'damaged') hud.log(t('battle.hurt.ammoRack'), COLOR.damage)
			if (hit.engine) hud.log(t('battle.hurt.engine'), COLOR.damage)
			if (hit.ring) hud.log(t('battle.hurt.ring'), COLOR.damage)
			if (hit.gunHit) hud.log(t('battle.hurt.gun'), COLOR.damage)
			const a = Math.atan2(by.pos.x - player.pos.x, by.pos.z - player.pos.z)
			hud.hitFrom(-(a - rig.yaw))
			hud.hitSide(a - player.yaw)
			// The struck part: the turret, a track, or a plate of the hull (which side, by where the point lies)
			const onLeft =
				(hit.x - player.pos.x) * Math.cos(player.yaw) - (hit.z - player.pos.z) * Math.sin(player.yaw) > 0
			hud.hitZone(
				hit.part === 'tracks'
					? onLeft
						? 'trackL'
						: 'trackR'
					: hit.part === 'turret' || hit.part === 'gun'
						? 'turret'
						: hit.face === 'side'
							? onLeft
								? 'left'
								: 'right'
							: hit.face,
			)
		}
	}

	/** The player's own shell strikes: a flash large enough to be seen from where the camera is. */
	private glint(at: { x: number; y: number; z: number }) {
		const cam = this.d.rig.camera
		const height = 2 * cam.position.distanceTo(at) * Math.tan((cam.fov * Math.PI) / 360)
		this.d.particles.glint(at.x, at.y + 0.3, at.z, height * FX_SHOT.glint)
	}

	private impactSound(imp: Impact, by: Tank, big: boolean, water: boolean) {
		const { audio } = this.d
		audio.impact(imp, big || imp.solid, water, by.def.gun.caliber)
		// Into water: a splash, whatever the shell, in place of its burst (`WATER_HIT_SOUND`)
		if (water) audio.waterHit(by.def.gun.caliber, imp)
		// A building or a bridge struck: its own blow, whatever the shell (`WALL_HIT_SOUND`)
		if (imp.wall) audio.buildingHit(by.def.gun.caliber, imp)
		// The burst over a tank's shell that went in is off (the user, 2026-12-10): `armorhit1`/`armorhit2` alone.
		// A howitzer's, a rocket's or the Sturmtiger's shell bursts even off armour it glanced from
		const kind = hitKind(by.def.gun)
		if (!water && (!this.glanced || kind === 'hard') && !this.pierced) audio.shellHit(kind, by.def.gun.caliber, imp)
		this.glanced = false
		this.pierced = false
	}

	private onImpact(imp: Impact, by: Tank) {
		const { particles, audio } = this.d
		const player = this.d.player()
		const big = imp.he && imp.splash > 3
		// On a wall, a rock or a tree even an AP shell bursts with a flash, not only a puff of earth
		const k = imp.he ? Math.min(1.5, imp.splash / 4) : 0.2
		particles.impact(
			imp.x,
			imp.y,
			imp.z,
			imp.solid ? Math.max(k, SOLID_BURST) : k,
			imp.he || imp.solid,
			strikeSize(by),
		)
		if (by === player && !by.def.gun.magazine) this.glint(imp)
		// Into a wall or a bridge: bits of it fly off
		if (imp.wall) particles.debris(imp.x, imp.y, imp.z, Math.max(k, 0.3), ...WALL_CHIPS)
		if (big) particles.marks.splashRing(imp.x, imp.y, imp.z, imp.splash)
		const water = !imp.solid && imp.y < TERRAIN_GEN.waterLevel + 0.4
		if (big && !water && !imp.shock && (by.def.gun.howitzer || by.def.gun.salvo))
			particles.shellPlume(imp.x, imp.y, imp.z, k)
		this.impactSound(imp, by, big, water)
		if (imp.shock) {
			// A rocket mortar round: a fireball and a column of smoke, bigger than a tank going up
			particles.explosion(imp.x, imp.y, imp.z, 1.25)
			audio.explosion(imp)
		}
		if (imp.he) {
			const power = imp.shock ? 1.2 : Math.min(1, Math.max(0.15, imp.splash / 6))
			this.blast(imp.x, imp.y, imp.z, power, imp.splash * HULL_ROCK.blastReach)
		}
		if (by === player) {
			if (player.def.gun.howitzer) {
				this.playerImpact = { x: imp.x, y: imp.y, z: imp.z, damage: this.pendingDirect }
			}
			this.pendingDirect = 0 // per shell: never carried over to a later shot or round
		}
	}

	private onSplash(target: Tank, by: Tank, hit: SplashHit) {
		const { hud, rig } = this.d
		const player = this.d.player()
		const { dmg } = hit
		this.d.report.splash(target, by, player, hit)
		if (by === player) {
			const vehicle = vehicleName(target.def)
			if (dmg > 0) {
				hud.log(t('battle.splash.damage', { damage: Math.round(dmg), vehicle }), COLOR.damage)
				hud.popup(`−${Math.round(dmg)}`, target.pos.clone().add(new THREE.Vector3(0, 3, 0)), COLOR.damage)
			}
			if (hit.tracked) hud.log(t('battle.splash.tracked', { vehicle }), COLOR.damage)
			if (hit.crew.length) {
				hud.log(t('battle.splash.crew', { wounds: woundsText(target, hit.crew), vehicle }), COLOR.damage)
			}
			if (hit.ring) hud.log(t('battle.splash.ring', { vehicle }), COLOR.damage)
			// Something came of the round: no "Мимо" for it
			if (this.playerImpact) this.playerImpact.damage += Math.max(dmg, 1)
		}
		if (target === player) {
			if (dmg > 0) {
				hud.log(t('battle.splash.damage', { damage: Math.round(dmg), vehicle: vehicleName(by.def) }), COLOR.bad)
			}
			if (hit.tracked) hud.log(t('battle.splash.hurtTracked'), COLOR.damage)
			if (hit.crew.length)
				hud.log(t('battle.splash.hurtCrew', { wounds: woundsText(target, hit.crew) }), COLOR.damage)
			if (hit.ring) hud.log(t('battle.splash.hurtRing'), COLOR.damage)
			rig.addShake(SHAKE.splash)
		}
	}

	private onDestroyed(dead: Tank, by: Tank | null) {
		const { particles, audio, hud } = this.d
		const player = this.d.player()
		this.d.report.destroyed(dead, by, player)
		particles.explosion(dead.pos.x, dead.pos.y, dead.pos.z, dead.detonated ? 1.15 : 1)
		// A heavy vehicle goes up lower and louder than a light one
		const size = Math.min(1.6, Math.max(0.6, dead.def.hp / GUN_SOUND.blastHp))
		audio.explosion(dead.pos, size)
		// The new sound (`TANK_BLAST_SOUND`): the old explosion above is silent with the rest of the old sounds
		audio.tankBlast(dead.pos, size, dead.detonated)
		this.died = dead
		if (dead.detonated && dead.view.torch === Infinity) {
			// The rack going up: a second, taller blast where the turret was (burning out, it jets from the hatch instead)
			particles.explosion(dead.pos.x, dead.pos.y + 2.5, dead.pos.z, 1.3)
			audio.explosion(dead.pos, size * 1.2)
		}
		// The wreck lurches, its neighbours rock away and the camera feels it by the distance
		dead.shove(Math.random() - 0.5, Math.random() - 0.5, HULL_ROCK.death * (dead.detonated ? 1.6 : 1))
		this.blast(dead.pos.x, dead.pos.y + 1, dead.pos.z, dead.detonated ? 1.2 : 0.85, HULL_ROCK.wreckReach, dead)
		hud.announce(killHtml(dead, by))
		if (dead === player) hud.log(t('battle.hurt.destroyed'), COLOR.bad)
		if (by === player) {
			const vehicle = vehicleName(dead.def)
			hud.log(t(dead.detonated ? 'battle.killedRack' : 'battle.killed', { vehicle }), COLOR.good)
		}
		if (dead === player && dead.detonated) hud.log(t('battle.hurt.detonated'), COLOR.bad)
		dead.spottedBy = [true, true]
	}
}
