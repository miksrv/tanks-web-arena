// [no-air] begin
import { AMMO, AMMO_IDS, CAMERA, CONTROLS, DRIVE, MATCH, type AmmoId } from '@game/config'
// [no-air] end
// [air] import { AIR, AMMO, AMMO_IDS, CAMERA, CONTROLS, DRIVE, MATCH, PLANES, type AmmoId } from '@game/config'
// [air] import { dropBomb } from '@game/air/arms'
// [air] import { airFree, airMode } from '@game/air/fleet'
import type { CameraRig } from '../camera'
import type { Shells } from '@game/combat/shells'
import type { Audio } from '../fx/audio'
import type { Hud } from '../hud'
import { LEAVE_KEY, type Input } from '../input'
import type { Tank } from '@game/tank/tank'
import { respawnFoldedHtml } from '../hud/spawnMap'
import type { RespawnTicket } from '@game/match/reserves'
import type { Phase } from '@game/match/match'
import type { Terrain } from '@game/world/terrain'
// [no-air] begin
import { COLOR, spectateHtml, respawnHtml, wreckHtml } from './messages'
// [no-air] end
// [air] import { COLOR, airHtml, spectateHtml, respawnHtml, wreckHtml } from './messages'
import { Spotting } from '@game/match/spotting'
import { t } from '../i18n'
// [no-air] begin
import { ammoName } from '../i18n/names'
// [no-air] end
// [air] import { ammoName, vehicleName } from '../i18n/names'
import type { Signal, SignalAim } from '@game/ai/comms'

/** Held, opens the ring of team signals (`game/ai/comms.ts`); released, sends the one picked. */
const MENU_KEY = 'KeyQ'

/** The player's commands to a vehicle simulated on the server. */
interface RemoteControls {
	fire(shells: Shells): void
	ammo(id: AmmoId): void
	kit(kit: 'repair' | 'medkit' | 'extinguisher'): void
	setUp(): void
	// [air] /** Not online yet: aircraft are offline only for now. */
	// [air] bomb?(): void
	// [air] air?(want: boolean): void
}

/**
 * Keyboard and mouse → the player's tank, camera modes and consumables; after death a few seconds on the player's
 * own wreck, then spectating teammates (Enter leaves the battle). In a mode with a choice of where to come back the
 * camera rises from the wreck to the map of places high over the field (`SpawnMap`): keys, the pointer or a tap pick
 * one, Space goes down to a teammate's battle and a click or a key back up; every change of view glides, and so does
 * the way down to the tank once it is back.
 */
export class PlayerController {
	/** The teammate the camera follows once the player is dead. */
	spectating: Tank | null = null
	/** Seconds the camera still stays on the player's own wreck. */
	private wreckView = 0
	/** The player's death has been noticed this round. */
	private dead = false
	/** A click that came just before the reload ended. */
	private queuedShot = false
	/** The gun was reloading last frame (for the "loaded" cue). */
	private loading = false
	/** The enemy saw the player last frame (for the sixth sense). */
	private seen = false
	/** The reticle has opened up since it last converged: the next convergence gets the "aimed" cue. */
	private aimArmed = false
	/** A mode with returns: the wait of the player's knocked-out tank for its return (null: it stays a wreck). */
	respawn: RespawnTicket | null = null
	/** The player is down in a mode with a choice of where to come back: on the wreck, on the map, or with a teammate. */
	private view: 'wreck' | 'map' | 'ally' = 'wreck'
	/** The open place under the map's pointer (index in the ticket), −1 for none. */
	private over = -1
	/** The battle's field (the map's heights and the sides' bases), as of the last frame. */
	private terrain: Terrain | null = null
	/** A team signal was picked on the ring, with what the reticle was on when it opened. */
	onSignal: ((s: Signal, aim: SignalAim) => void) | null = null
	/** The ring opens: its labels for this aim (null: no signals here, the ring stays shut). */
	onMenu: ((aim: SignalAim) => Record<Signal, string> | null) | null = null
	/** What the reticle was on when the ring opened. */
	private menuAim: SignalAim | null = null
	/** The dead player asked to leave the battle (Enter). */
	onLeave: (() => void) | null = null
	/**
	 * An online battle: the vehicle is the server's, so the trigger, the shell keys and the consumables are sent to it
	 * (what they do here is only the HUD's guess until the next snapshot).
	 */
	remote: RemoteControls | null = null

	constructor(
		private readonly input: Input,
		private readonly rig: CameraRig,
		private readonly hud: Hud,
		private readonly audio: Audio,
		private readonly shells: Shells,
	) {
		hud.spawnMap.onPick = (i) => this.respawn?.choose(i)
		// A finger drags the field: it follows the finger (the mouse moves the view the other way)
		hud.spawnMap.onDrag = (dx, dy) => rig.overview.drag(-dx, -dy, rig.camera)
		// The map lies over the touch controls: a paused battle comes back on a touch of it too
		hud.spawnMap.onTouch = () => {
			if (!input.locked) input.lock()
		}
	}

	resetRound() {
		this.spectating = null
		this.wreckView = 0
		this.dead = false
		this.view = 'wreck'
		this.over = -1
		this.respawn = null
		this.queuedShot = this.loading = this.seen = this.aimArmed = false
	}

	/** A mode with returns: the player's tank is back, the camera glides down to it from wherever it was. */
	respawned(player: Tank) {
		this.resetRound()
		this.rig.setMode('chase', player)
		// [no-air] begin
		this.rig.snap(player.yaw, CAMERA.pitch)
		// [no-air] end
		// [air] this.rig.snap(player.yaw, player.def.air ? AIR.camera.pitch : CAMERA.pitch)
		this.rig.glide(CAMERA.glide.back)
		this.hud.center('')
	}

	/** The tank the camera should follow this frame. */
	cameraTarget(player: Tank): Tank {
		return player.alive || this.wreckView > 0 ? player : (this.spectating ?? player)
	}

	/** `dt` is the simulation step: 0 while the battle is paused. */
	update(player: Tank, tanks: Tank[], phase: Phase, time: number, dt: number, terrain: Terrain) {
		this.terrain = terrain
		// [air] this.tanks = tanks
		this.globalKeys()
		this.wreckWatch(player, phase, dt)
		this.sixthSense(player, time)
		this.aimCue(player)
		const menu = this.signalMenu(player, phase)
		if (!this.input.locked) {
			player.throttle = player.steer = 0
			return
		}
		if (!player.alive) {
			this.queuedShot = false
			// [air] this.airKey(player, phase)
			if (phase === 'result') this.rig.turn(0, 0, 0, null)
			else this.spectate(player, tanks, phase, dt)
			// Only the touch controls have a button for it; with a keyboard it is on the pause screen (Esc)
			if (phase === 'battle' && this.input.justPressed(LEAVE_KEY)) this.onLeave?.()
			return
		}
		// Before the battle (the count, the camera's flight) the mouse moves nothing: the camera comes down behind the
		// tank and the turret and the gun stay along the hull. While the signal menu is open the mouse moves its pointer
		// After it (the result, the camera rising over the field) the tank answers to nothing either
		const count = phase !== 'battle'
		if (menu || count) this.rig.turn(0, 0, 0, player)
		else this.rig.turn(this.input.mouseDx, this.input.mouseDy, this.input.wheel, player)
		if (!count) this.cameraModeKeys(player)
		// [no-air] begin
		this.drive(player, phase)
		// [no-air] end
		// [air] this.drive(player, phase, dt)
		if (phase === 'result') {
			this.queuedShot = false
			return
		}
		// [air] if (player.def.air) {
		// [air] 	// An aircraft flies where the view looks; the bomb goes on Space or the right button
		// [air] 	if (!count) player.aimTarget.copy(this.rig.aimPoint)
		// [air] 	if (phase === 'battle' && (this.input.justPressed('Space') || this.input.rightClicked)) this.bomb(player)
		// [air] 	if (!menu) this.trigger(player, phase)
		// [air] 	return
		// [air] }
		if (!this.freeLook && !count) player.aimTarget.copy(this.rig.aimPoint)
		// The crew looks along the turret (Tank.viewYaw), not the camera; the gun sight narrows the sector
		player.sightStep = this.rig.mode === 'sniper' ? this.rig.zoomLevel + 1 : 0
		this.consumables(player)
		this.setUpKey(player)
		this.ammoKeys(player)
		if (!menu) this.trigger(player, phase)
	}

	/**
	 * Q held in battle (alive, in the tank, mouse captured) opens the signal menu; releasing Q sends the option the
	 * pointer is on. Returns true while the menu is open.
	 */
	private signalMenu(player: Tank, phase: Phase): boolean {
		const { input } = this
		const menu = this.hud.radial
		const can = phase === 'battle' && player.alive && input.locked
		if (can && input.down(MENU_KEY)) {
			if (!menu.isOpen) {
				// The aim is taken now: the camera stands still while the ring is open, but the target may drive off
				const { rig } = this
				const aim = { tank: rig.aimedTank, x: rig.aimPoint.x, z: rig.aimPoint.z }
				const labels = this.onMenu?.(aim)
				if (!labels) return false
				this.menuAim = aim
				menu.open(labels)
			}
			menu.move(input.mouseDx, input.mouseDy)
			return true
		}
		const sig = menu.close()
		if (sig && can && this.menuAim) this.onSignal?.(sig, this.menuAim)
		this.menuAim = null
		return false
	}

	/**
	 * The player's tank is knocked out: the camera stays on the wreck while the centre panel counts down, then goes to
	 * a teammate, or with a choice of where to come back up to the map of places. The count stops with the battle (the
	 * result screen takes the centre).
	 */
	private wreckWatch(player: Tank, phase: Phase, dt: number) {
		const choice = this.choice(player, phase)
		const onMap = choice !== null && this.view === 'map'
		// [air] const air = this.airLine(player, phase)
		// [air] this.hud.spawnMap.airLine = air
		// The captured mouse moves a cursor over the places; a finger or a free mouse taps them
		const aiming = this.input.locked && !this.input.touch
		// The places come up once the camera is up there, not on the way (the HUD draws them, after the camera's move)
		this.over = this.hud.spawnMap.update(
			onMap && !this.rig.gliding ? choice : null,
			aiming ? this.input.mouseDx : null,
			this.input.mouseDy,
		)
		if (player.alive) return
		if (!this.dead) {
			this.dead = true
			this.wreckView = MATCH.wreckView
			this.view = 'wreck'
		}
		if (choice) {
			this.wreckView -= dt
			if (this.view === 'wreck' && this.wreckView <= 0) this.toMap(choice, player)
			// [no-air] begin
			if (this.view === 'wreck') this.hud.center(respawnHtml(choice.timer, false, choice.nowhere))
			// [no-air] end
			// [air] if (this.view === 'wreck') this.hud.center(respawnHtml(choice.timer, false, choice.nowhere, air))
			else if (this.view === 'map') this.hud.center('')
			// With a teammate: the slim line keeps the count and the way back to the map
			// [no-air] begin
			else this.hud.centerSlim(respawnFoldedHtml(choice))
			// [no-air] end
			// [air] else this.hud.centerSlim(respawnFoldedHtml(choice, air))
			return
		}
		// [no-air] begin
		this.watchAlly(phase, dt)
		// [no-air] end
		// [air] this.watchAlly(phase, dt, air)
	}
	// [no-air] begin
	private watchAlly(phase: Phase, dt: number) {
		// [no-air] end
		// [air]
		// [air] /** No choice of places (any more): the wreck, then a teammate, with the count to the base if there is one. */
		// [air] private watchAlly(phase: Phase, dt: number, air: string) {
		// No choice (any more): off the map, down to a teammate; not once the battle is over (the camera is the
		// result's: it rises over the field)
		if (this.view === 'map') {
			if (phase === 'battle') this.toAlly()
			else this.view = 'wreck'
		}
		const wait = this.respawn?.timer ?? null
		const blocked = !!this.respawn?.nowhere
		if (this.wreckView <= 0) {
			// The wait for the base is counted down on the slim line too
			// [no-air] begin
			if (wait !== null && phase === 'battle') this.hud.centerSlim(respawnHtml(wait, true, blocked))
			// [no-air] end
			// [air] if (wait !== null && phase === 'battle') this.hud.centerSlim(respawnHtml(wait, true, blocked, air))
			return
		}
		this.wreckView -= dt
		if (phase !== 'battle') return
		if (wait !== null) {
			// [no-air] begin
			if (this.wreckView > 0) this.hud.center(respawnHtml(wait, false, blocked))
			else this.hud.centerSlim(respawnHtml(wait, true, blocked))
			// [no-air] end
			// [air] if (this.wreckView > 0) this.hud.center(respawnHtml(wait, false, blocked, air))
			// [air] else this.hud.centerSlim(respawnHtml(wait, true, blocked, air))
		} else if (this.wreckView > 0) this.hud.center(wreckHtml(this.wreckView))
		else this.hud.centerSlim(spectateHtml())
	}

	/** The wait for the return with places to choose from; null without a choice (or alive, or not in the battle). */
	private choice(player: Tank, phase: Phase): RespawnTicket | null {
		return !player.alive && phase === 'battle' && this.respawn?.options.length ? this.respawn : null
	}

	/**
	 * Up to the map of places: the camera glides high over the field, over the middle of the places and the wreck (as
	 * near as the map's edge lets it), the side's way to the enemy up the screen.
	 */
	private toMap(choice: RespawnTicket, player: Tank) {
		const xs = [player.pos.x, ...choice.options.map((o) => o.x)]
		const zs = [player.pos.z, ...choice.options.map((o) => o.z)]
		const x = (Math.min(...xs) + Math.max(...xs)) / 2
		const z = (Math.min(...zs) + Math.max(...zs)) / 2
		const bases = this.terrain?.bases
		const own = bases?.[player.team]
		const foe = bases?.[1 - player.team]
		const yaw = own && foe ? Math.atan2(foe.x - own.x, foe.z - own.z) : this.rig.yaw
		this.wreckView = 0 // the look at the wreck is over: Space goes to a teammate at once
		this.rig.glide(CAMERA.glide.map)
		this.rig.overview.frame(x, z, yaw, this.rig.camera)
		this.rig.setMode('overview', null)
		this.view = 'map'
	}

	/**
	 * The map of places moves with the cursor at the screen's edge: on by as much as the mouse goes past the edge,
	 * and on at `overview.pan` while the cursor stays near it.
	 */
	private panMap(dt: number) {
		const { rig } = this
		const [px, py] = this.hud.spawnMap.push()
		if (px || py) rig.overview.drag(px, py, rig.camera)
		const [ex, ey] = this.hud.spawnMap.edge()
		const step = CAMERA.overview.pan * dt
		if (ex || ey) rig.overview.pan(ex * step, -ey * step, rig.camera)
	}

	/** Down from the map to a teammate's battle. */
	private toAlly() {
		this.rig.glide(CAMERA.glide.ally)
		this.rig.setMode('spectate', null)
		this.view = 'ally'
	}

	// [no-air] begin
	/** Right button held: look around while the gun stays laid where it was. */
	// [no-air] end
	// [air] /** Right button held: look around while the gun stays laid where it was (not in an aircraft: it drops the bomb). */
	get freeLook(): boolean {
		// [no-air] begin
		return this.input.rightDown && this.input.locked
		// [no-air] end
		// [air] return this.input.rightDown && this.input.locked && !this.flying
	}

	// [air] /** The battle's vehicles, as of the last frame. */
	// [air] private tanks: readonly Tank[] = []
	// [air] /** The player is up in an aircraft (as of the last frame). */
	// [air] private flying = false

	// [air] /**
	// [air]  * Knocked out in a battle with aircraft: V asks for the side's aircraft at the return, or for the own vehicle
	// [air]  * again (`Tank.wantsAir`, taken at `Match.respawn` if the aircraft is free then). Not on a touch screen yet.
	// [air]  */
	// [air] private airKey(player: Tank, phase: Phase) {
	// [air] 	if (phase !== 'battle' || !this.respawn || this.remote || this.input.touch) return
	// [air] 	if (!this.terrain || !airMode(this.terrain.mode) || !this.input.justPressed('KeyV')) return
	// [air] 	player.wantsAir = !player.wantsAir
	// [air] 	this.hud.log(t(player.wantsAir ? 'battle.air.wantPlane' : 'battle.air.wantTank'))
	// [air] 	this.audio.click()
	// [air] }
	// [air]
	// [air] /** The aircraft's line on the panel of the wait for the return; empty where V does nothing. */
	// [air] private airLine(player: Tank, phase: Phase): string {
	// [air] 	if (player.alive || phase !== 'battle' || !this.respawn || this.remote || this.input.touch) return ''
	// [air] 	if (!this.terrain || !airMode(this.terrain.mode)) return ''
	// [air] 	const plane = vehicleName(PLANES[player.homeDef.nation])
	// [air] 	return airHtml(player.wantsAir, airFree(player.team, this.tanks), plane, vehicleName(player.homeDef))
	// [air] }
	// [air]
	// [air] /** The bomb leaves the aircraft, or the pilot hears there is none (rearm over the base). */
	// [air] private bomb(player: Tank) {
	// [air] 	const shot = dropBomb(player)
	// [air] 	if (shot) this.shells.fire(player, shot)
	// [air] 	else {
	// [air] 		this.hud.log(t('battle.air.noBomb'), COLOR.warn)
	// [air] 		this.audio.click()
	// [air] 	}
	// [air] }

	/** WoT's "aimed" tick: once the reticle has opened up, a soft cue the moment it is fully converged again. */
	private aimCue(player: Tank) {
		if (!player.alive) return
		if (player.bloom > DRIVE.looseBloom * 0.5) this.aimArmed = true
		else if (this.aimArmed && player.bloom <= DRIVE.aimedBloom) {
			this.aimArmed = false
			this.audio.aimed()
		}
	}

	/** WoT's sixth sense: a lamp and a chime the moment the enemy team spots the player. */
	private sixthSense(player: Tank, time: number) {
		const seen = player.alive && Spotting.visibleTo((1 - player.team) as 0 | 1, player, time)
		if (seen && !this.seen) {
			this.audio.spotted()
			this.hud.sixthSense()
		}
		this.seen = seen
	}

	private globalKeys() {
		const { input, hud } = this
		if (input.justPressed('KeyH')) hud.toggleHelp()
		if (input.justPressed('KeyP')) hud.showFps = !hud.showFps
	}

	/**
	 * The dead player's view: a teammate's battle (Space: the next one), or the map of places to come back on (a key,
	 * the pointer and a click pick one; Space goes down to a teammate, a click or a key there brings the map back).
	 */
	private spectate(player: Tank, tanks: Tank[], phase: Phase, dt: number) {
		const { input, rig } = this
		const allies = tanks.filter((t) => t.team === player.team && t.alive)
		if (!this.spectating?.alive) {
			const next = allies[0] ?? null
			// The teammate watched is knocked out: on to the next one, gliding
			if (this.spectating && next && rig.mode === 'spectate' && this.wreckView <= 0) rig.glide(CAMERA.glide.next)
			this.spectating = next
		}
		const choice = this.choice(player, phase)
		if (choice) {
			choice.options.forEach((_, i) => {
				if (!input.justPressed(`Digit${i + 1}`)) return
				choice.choose(i)
				if (this.view !== 'map') this.toMap(choice, player)
			})
			if (this.view === 'map') {
				if (!rig.gliding) this.panMap(dt)
				if (input.leftClicked && this.over >= 0) choice.choose(this.over)
				if (input.justPressed('Space') && allies.length) this.toAlly()
				return
			}
			if (this.view === 'ally' && input.leftClicked) {
				this.toMap(choice, player)
				return
			}
		}
		if (this.wreckView <= 0 && input.justPressed('Space') && allies.length) {
			const i = this.spectating ? allies.indexOf(this.spectating) : -1
			rig.glide(CAMERA.glide.next)
			this.spectating = allies[(i + 1) % allies.length]
		}
		if (rig.mode !== 'spectate') rig.setMode('spectate', player)
		rig.turn(input.mouseDx, input.mouseDy, input.wheel, null)
	}

	private cameraModeKeys(player: Tank) {
		const { input, rig } = this
		if (!input.justPressed('ShiftLeft') && !input.justPressed('ShiftRight')) return
		if (player.def.gun.howitzer) rig.setMode(rig.mode === 'arty' ? 'chase' : 'arty', player)
		// No wheel under a finger: the sight's button goes through a tank destroyer's steps before it leaves the sight
		else if (!(input.touch && rig.stepIn())) rig.setMode(rig.mode === 'sniper' ? 'chase' : 'sniper', player)
	}

	// [no-air] begin
	private drive(player: Tank, phase: Phase) {
		// [no-air] end
		// [air] private drive(player: Tank, phase: Phase, dt: number) {
		const axis = (plus: string, minus: string) => (this.input.down(plus) ? 1 : 0) - (this.input.down(minus) ? 1 : 0)
		// [air] this.flying = !!player.def.air
		// [air] if (player.def.air) {
		// [air] 	// The throttle stays where it was put: W opens it, S closes it
		// [air] 	const k = axis('KeyW', 'KeyS') * AIR.throttleRate * dt
		// [air] 	player.throttle = Math.min(1, Math.max(0, player.throttle + k))
		// [air] 	player.steer = 0
		// [air] 	return
		// [air] }
		player.throttle = axis('KeyW', 'KeyS')
		player.steer = axis('KeyA', 'KeyD')
		if (phase !== 'battle') player.throttle = player.steer = 0
	}

	private consumables(player: Tank) {
		const { input, hud } = this
		if (input.justPressed('KeyR')) {
			if (player.useRepairKit()) {
				hud.log(t('battle.kit.repaired'), COLOR.good)
				this.audio.kit('repair')
				this.remote?.kit('repair')
			} else if (!player.repairKit) hud.log(t('battle.kit.repairUsed'), COLOR.warn)
		}
		if (input.justPressed('KeyE')) {
			if (player.crew.treat()) {
				hud.log(t('battle.kit.treated'), COLOR.good)
				this.audio.kit('medkit')
				this.remote?.kit('medkit')
			} else if (!player.crew.medkit) hud.log(t('battle.kit.medkitUsed'), COLOR.warn)
		}
		if (input.justPressed('KeyF')) {
			if (player.useExtinguisher()) {
				hud.log(t('battle.kit.extinguished'), COLOR.good)
				this.audio.kit('extinguisher')
				this.remote?.kit('extinguisher')
			} else if (!player.extinguisher) hud.log(t('battle.kit.extinguisherUsed'), COLOR.warn)
		}
	}

	/** X: a siege mortar lets its hull down to fire, or raises it to drive. */
	private setUpKey(player: Tank) {
		if (!this.input.justPressed('KeyX') || !player.siege.toggle(player)) return
		this.remote?.setUp()
		this.hud.log(t(player.siege.want ? 'battle.siege.down' : 'battle.siege.up'))
		this.audio.click()
	}

	private ammoKeys(player: Tank) {
		for (const id of AMMO_IDS) {
			if (!this.input.justPressed(`Digit${AMMO[id].key}`) || !player.setAmmo(id)) continue
			this.remote?.ammo(id)
			this.hud.log(t('battle.ammo.loading', { ammo: ammoName(id) }))
			this.audio.click()
			this.queuedShot = false
		}
	}

	/**
	 * LMB fires; a click in the last moments of the reload is kept and fires as soon as the gun is loaded. A magazine
	 * gun fires on while it is held.
	 */
	private trigger(player: Tank, phase: Phase) {
		const loaded = this.loading && player.reload <= 0
		if (phase !== 'battle') this.queuedShot = false
		else if (player.def.gun.magazine && this.input.leftDown) {
			if (player.reload <= 0) this.fire(player)
		} else if (this.input.leftClicked) {
			if (player.reload > 0 && player.reload <= CONTROLS.shotBuffer) this.queuedShot = true
			else this.fire(player)
		} else if (this.queuedShot && player.reload <= 0) {
			this.queuedShot = false
			this.fire(player)
		}
		// Not between the rounds of a magazine gun: only after a reload worth the cue (its magazines changed)
		if (loaded && player.reload <= 0 && player.reloadFull >= CONTROLS.reloadCueMin) this.audio.reloaded()
		this.loading = player.reload > 0
	}

	private fire(player: Tank) {
		const hold = player.siege.hold(player)
		if (hold) {
			this.hud.log(t(hold === 'setUp' ? 'battle.siege.notSetUp' : 'battle.siege.laying'), COLOR.warn)
			this.audio.click()
			return
		}
		if (this.remote) {
			// The server fires the gun; the shot is shown here at once (`OnlineSession.fire`)
			if (player.reload <= 0) this.remote.fire(this.shells)
			else this.audio.click()
			return
		}
		const was = player.ammo
		const empty = player.ammoCount[was] <= 0
		const shot = player.fire()
		if (shot) this.shells.fire(player, shot)
		else if (empty) {
			const text =
				player.ammoShare <= 0
					? t('battle.ammo.empty')
					: t('battle.ammo.out', { was: ammoName(was), next: ammoName(player.ammo) })
			this.hud.log(text, COLOR.warn)
			this.audio.click()
		} else if (player.reload > 0) this.audio.click()
	}
}
