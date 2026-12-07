import * as THREE from 'three'
import { CAMERA, CREW, HULL_ROCK, MORTAR, type CrewRole } from '@game/config'
import type { CameraRig } from '../camera'
import type { HitResult } from '@game/combat/armor'
import type { Impact, Shells, SplashHit } from '@game/combat/shells'
import type { Audio } from '../fx/audio'
import type { Particles } from '../fx/particles'
import type { Hud } from '../hud'
import { rockAngle } from '@game/tank/hullRock'
import { Tank, type ShotParams } from '@game/tank/tank'
import type { BattleReport } from './battleReport'
import { COLOR, hitTakenText, killHtml, playerHitText } from './messages'

export interface FeedbackDeps {
	hud: Hud
	particles: Particles
	audio: Audio
	rig: CameraRig
	shells: Shells
	report: BattleReport
	/** The current round's player tank (it changes every round). */
	player: () => Tank
	/** Every vehicle of the round. */
	tanks: () => readonly Tank[]
}

const SHAKE = CAMERA.shake
/** The size of the burst (`particles.impact`) of a shell on a building, a rock or a tree, at the least. */
const SOLID_BURST = 0.35
/** The colour of the chips a shell knocks out of a wall or a bridge: a dusty brown for brick, stone and timber alike. */
const WALL_CHIPS = [0.5, 0.36, 0.28] as const

/** "ранен наводчик", "контужен командир". */
function woundedText(r: CrewRole): string {
	return `${r === 'commander' ? 'контужен' : 'ранен'} ${CREW.label[r]}`
}

/** The men a hit wounded, by the seat each one holds in `t`'s crew: "ранен наводчик, контужен командир". */
function woundsText(t: Tank, roles: readonly (CrewRole | null)[]): string {
	return roles
		.filter((r): r is CrewRole => r !== null)
		.map((r) => woundedText(t.crew.seatOf(r)))
		.join(', ')
}

const capital = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`

interface PendingImpact {
	x: number
	y: number
	z: number
	damage: number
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

	constructor(private readonly d: FeedbackDeps) {
		d.shells.onFire = (owner, p) => this.onFire(owner, p)
		d.shells.onTankHit = (target, by, hit) => this.onTankHit(target, by, hit)
		d.shells.onImpact = (imp, by) => this.onImpact(imp, by)
		d.shells.onSplash = (target, by, hit) => this.onSplash(target, by, hit)
		d.shells.onTrail = (x, y, z) => d.particles.smoke(x, y, z, 0.6)
		Tank.onDestroyed = (t, by) => this.onDestroyed(t, by)
	}

	/** Call after the shells have moved: shows "Мимо" for a player howitzer round that hurt nobody. */
	flushMissMarker() {
		const imp = this.playerImpact
		if (!imp) return
		if (imp.damage <= 0) this.d.hud.popup('Мимо', new THREE.Vector3(imp.x, imp.y + 2, imp.z), COLOR.warn)
		this.playerImpact = null
	}

	private onFire(owner: Tank, p: ShotParams) {
		const { particles, audio, rig } = this.d
		const player = this.d.player()
		const at = owner === player ? null : p.origin
		if (owner === player) this.d.report.shot()
		particles.muzzle(p.origin, p.dir, p.rocket ? p.caliber * 0.6 : p.caliber)
		if (p.rocket || p.shock) audio.rocket(at)
		if (!p.rocket) {
			const { gun, shape } = owner.def
			const brake = (shape.gunLook?.brake ?? 'none') !== 'none'
			const howitzer = gun.howitzer === true || gun.derp === true || gun.mortar === true
			audio.shot({ caliber: p.caliber, velocity: p.speed, brake, howitzer }, at)
		}
		if (owner === player) {
			// The player's own shot: the camera is thrown back against it and the view jumps up
			const k = p.shock ? MORTAR.shake : p.rocket ? SHAKE.rocket : SHAKE.shot[0] + p.caliber * SHAKE.shot[1]
			rig.addShake(k)
			rig.knock(-p.dir.x, -p.dir.z, k, p.rocket ? 0 : k)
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
		for (const t of this.d.tanks()) {
			if (t === except || !t.view.group.visible) continue
			const dx = t.pos.x - x
			const dz = t.pos.z - z
			const d = Math.hypot(dx, dz)
			if (d >= radius) continue
			const k = power * (1 - d / radius) * Math.sqrt(HULL_ROCK.refHp / t.def.hp)
			// Right on top of it there is no "away": any way will do
			if (d < 0.5) t.shove(Math.random() - 0.5, Math.random() - 0.5, HULL_ROCK.blast * k)
			else t.shove(dx, dz, HULL_ROCK.blast * k)
		}
	}

	private onTankHit(target: Tank, by: Tank, hit: HitResult) {
		const { particles, audio, hud, rig } = this.d
		const player = this.d.player()
		this.d.report.hit(target, by, player, hit)
		particles.armorHit(hit.x, hit.y, hit.z, hit.penetrated, hit.ricochet)
		audio.hit(hit, hit.penetrated, hit.ricochet)
		// The shell's way, near enough: from the gun that fired to the vehicle it struck
		const wayX = target.pos.x - by.pos.x
		const wayZ = target.pos.z - by.pos.z
		const bounce = hit.penetrated ? 1 : HULL_ROCK.bounce
		target.shove(wayX, wayZ, rockAngle(by.def.gun.caliber, target.def.hp) * HULL_ROCK.hit * bounce)
		if (by === player) {
			this.pendingDirect += hit.damage
			const msg = playerHitText(hit)
			hud.log(msg.text, msg.color)
			if (hit.tracked) hud.log('Гусеница сбита', COLOR.damage)
			if (hit.fire) hud.log('Противник горит!', COLOR.fire)
			if (hit.crew) hud.log(`Крит: ${woundsText(target, [hit.crew, hit.crew2])}`, COLOR.damage)
			if (hit.ammoRack === 'damaged') hud.log('Крит: боеукладка повреждена', COLOR.damage)
			if (hit.engine) hud.log('Крит: двигатель повреждён', COLOR.damage)
			if (hit.ring) hud.log('Крит: заклинило погон башни', COLOR.damage)
			if (hit.gunHit) hud.log('Крит: орудие повреждено', COLOR.damage)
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
			if (hit.tracked) hud.log('Вам сбили гусеницу — R для ремонта', COLOR.damage)
			if (hit.fire) {
				hud.log('ПОЖАР — F огнетушитель', COLOR.fire)
				audio.alarm()
			}
			if (hit.crew) hud.log(`${capital(woundsText(target, [hit.crew, hit.crew2]))} — E аптечка`, COLOR.damage)
			if (hit.ammoRack === 'damaged') hud.log('Боеукладка повреждена: перезарядка дольше', COLOR.damage)
			if (hit.engine) hud.log('Двигатель повреждён: ход вдвое медленнее — R ремкомплект', COLOR.damage)
			if (hit.ring) hud.log('Заклинило погон: башня поворачивается медленно — R ремкомплект', COLOR.damage)
			if (hit.gunHit) hud.log('Орудие повреждено: разброс больше — R ремкомплект', COLOR.damage)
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
					: hit.part === 'turret'
						? 'turret'
						: hit.face === 'side'
							? onLeft
								? 'left'
								: 'right'
							: hit.face,
			)
		}
	}

	private onImpact(imp: Impact, by: Tank) {
		const { particles, audio } = this.d
		const player = this.d.player()
		const big = imp.he && imp.splash > 3
		// On a wall, a rock or a tree even an AP shell bursts with a flash, not only a puff of earth
		const k = imp.he ? Math.min(1.5, imp.splash / 4) : 0.2
		particles.impact(imp.x, imp.y, imp.z, imp.solid ? Math.max(k, SOLID_BURST) : k, imp.he || imp.solid)
		// Into a wall or a bridge: bits of it fly off
		if (imp.wall) particles.debris(imp.x, imp.y, imp.z, Math.max(k, 0.3), ...WALL_CHIPS)
		if (big) particles.marks.splashRing(imp.x, imp.y, imp.z, imp.splash)
		audio.impact(imp, big || imp.solid)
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
			if (dmg > 0) {
				hud.log(`Осколки: −${Math.round(dmg)} (${target.def.name})`, COLOR.damage)
				hud.popup(`−${Math.round(dmg)}`, target.pos.clone().add(new THREE.Vector3(0, 3, 0)), COLOR.damage)
			}
			if (hit.tracked) hud.log(`Осколки: гусеница сбита (${target.def.name})`, COLOR.damage)
			if (hit.crew.length) hud.log(`Осколки: ${woundsText(target, hit.crew)} (${target.def.name})`, COLOR.damage)
			if (hit.ring) hud.log(`Осколки: заклинило погон башни (${target.def.name})`, COLOR.damage)
			// Something came of the round: no "Мимо" for it
			if (this.playerImpact) this.playerImpact.damage += Math.max(dmg, 1)
		}
		if (target === player) {
			if (dmg > 0) hud.log(`Осколки: −${Math.round(dmg)} (${by.def.name})`, COLOR.bad)
			if (hit.tracked) hud.log('Осколками сбита гусеница — R для ремонта', COLOR.damage)
			if (hit.crew.length) hud.log(`Осколки: ${woundsText(target, hit.crew)} — E аптечка`, COLOR.damage)
			if (hit.ring)
				hud.log('Осколками заклинило погон: башня поворачивается медленно — R ремкомплект', COLOR.damage)
			rig.addShake(SHAKE.splash)
		}
	}

	private onDestroyed(t: Tank, by: Tank | null) {
		const { particles, audio, hud } = this.d
		const player = this.d.player()
		this.d.report.destroyed(t, by, player)
		particles.explosion(t.pos.x, t.pos.y, t.pos.z, t.detonated ? 1.15 : 1)
		audio.explosion(t.pos)
		if (t.detonated) {
			// The rack going up: a second, taller blast where the turret was
			particles.explosion(t.pos.x, t.pos.y + 2.5, t.pos.z, 1.3)
			audio.explosion(t.pos)
		}
		// The wreck lurches, its neighbours rock away and the camera feels it by the distance
		t.shove(Math.random() - 0.5, Math.random() - 0.5, HULL_ROCK.death * (t.detonated ? 1.6 : 1))
		this.blast(t.pos.x, t.pos.y + 1, t.pos.z, t.detonated ? 1.2 : 0.85, HULL_ROCK.wreckReach, t)
		hud.announce(killHtml(t, by))
		if (t === player) hud.log('Ваш танк уничтожен', COLOR.bad)
		if (by === player) hud.log(`Уничтожен ${t.def.name}!${t.detonated ? ' Боеукладка!' : ''}`, COLOR.good)
		if (t === player && t.detonated) hud.log('Детонация боеукладки', COLOR.bad)
		t.spottedBy = [true, true]
	}
}
