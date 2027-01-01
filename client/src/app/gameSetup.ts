import * as THREE from 'three'
import { CameraRig } from '../camera'
import { CAMERA, GRASS, GROUND_SHADE, INCOMING_SOUND, MATCH, TANKS } from '@game/config'
import { Ambience } from '../fx/ambience'
import { ArtyView } from '../fx/artyView'
import { Audio } from '../fx/audio'
import { Birds } from '../fx/birds'
import { Particles } from '../fx/particles'
import { TrackMarks } from '../fx/trackMarks'
import { Precipitation } from '../fx/precipitation'
import { Hud } from '../hud'
import { Input } from '../input'
import { TouchControls, touchDevice } from '../touch'
import { ScreenFade } from '../hud/fade'
import { Lobby } from '../net/lobby'
import type { OnlineSession } from '../net/session'
import { AdaptiveResolution } from '../render/adaptiveResolution'
import { Environment } from '../render/environment'
import { Foliage } from '../render/foliage'
import { shadeGroundMaterial, shadeUniforms } from '../render/groundShade'
import { createRenderer } from '../render/renderer'
import { graphics } from '../settings'
import { Tracers } from '../fx/tracers'
import type { Resupply } from '@game/tank/ammo'
import { Simulation } from '@game/simulation'
import type { Tank, WorldRefs } from '@game/tank/tank'
import { CombatFeedback } from './combatFeedback'
import { IncomingShells } from './incoming'
import { BattleReport } from './battleReport'
import { COLOR, sectorText } from './messages'
import { t } from '../i18n'
import { PlayerController } from './playerController'
import { TankRecords } from './records'
import { experienceOf, standingAt } from '@game/match/rank'
import { xpAtLevel } from '@game/match/progress'
import { TeamSignals, type Squad } from './teamSignals'
import { StationMarkers } from './stationMarkers'
import type { Station, Stations } from '@game/match/stations'
import type { Structure } from '@game/world/buildings'
import { ZoneMarkers } from './zoneMarkers'
import { exposeOnWindow, type TestOptions } from './testHooks'
import { disposeMap, generateMap, mapKey, mapRequest } from './world'
import type { GeneratedMap, MapRequest } from './world'

/**
 * The systems of a battle and a round's setup (`Game` is the rest): the map, both teams, the match, the camera and the
 * screens of a round's start.
 */
export abstract class GameSetup {
	/** The battle itself, as the ranked server runs it too; the rest here is its picture, sound and screens. */
	protected readonly sim = new Simulation()
	protected readonly match = this.sim.match
	protected readonly shells = this.sim.shells
	protected readonly renderer: THREE.WebGLRenderer
	protected readonly env = new Environment()
	protected readonly rig = new CameraRig()
	protected readonly input: Input
	protected readonly audio = new Audio()
	/** The black between the garage and a battle. */
	protected readonly fade = new ScreenFade()
	/** A tablet: touch controls over the battle instead of the captured mouse. */
	protected readonly touchOn = touchDevice()
	protected readonly hud = new Hud(this.touchOn)
	protected readonly touch: TouchControls | null
	protected readonly particles = new Particles()
	/** The marks of the vehicles' tracks on the ground: none with the light graphics. */
	protected readonly trackMarks = graphics.trackMarks ? new TrackMarks() : null
	protected readonly precip = new Precipitation()
	protected readonly birds = new Birds()
	/** The war beyond the map: far guns, their flashes on the sky, aircraft overhead. */
	protected readonly ambience = new Ambience(this.audio)
	/** The baked ground shade of the map in play, read by the ground's and the grass's shaders. */
	protected readonly shade = shadeUniforms()
	/** The grass, and the undergrowth of the woods. */
	protected readonly foliage = [
		new Foliage(GRASS.layers.grass, 7, this.touchOn || graphics.thinFoliage, this.shade),
		new Foliage(GRASS.layers.fern, 11, this.touchOn || graphics.thinFoliage, this.shade),
	]
	protected readonly artyView = new ArtyView()
	protected readonly tracers = new Tracers(() => this.player)
	/** The whistles of shells coming down near the listener. */
	protected readonly incoming = new IncomingShells(
		(kind, at, until) => this.audio.incoming(kind, at, until),
		(kind) => INCOMING_SOUND[kind].reach,
	)
	protected readonly resolution: AdaptiveResolution
	protected readonly controller: PlayerController
	protected readonly feedback: CombatFeedback
	protected readonly signals: TeamSignals
	protected readonly worldGroup = new THREE.Group()
	/** The last round's vehicles, out of the scene and not freed yet. */
	protected stale: Tank[] = []
	protected readonly report = new BattleReport()
	protected readonly records = new TankRecords()

	protected map!: GeneratedMap
	/** The next map, generated while the result screen is up. */
	protected nextMap: GeneratedMap | null = null
	/** The map loaded at start is fresh: the first round plays it instead of generating another. */
	protected mapPlayed = false
	protected readonly zoneMarkers = new ZoneMarkers(this.worldGroup)
	protected readonly stationMarkers = new StationMarkers(this.worldGroup, this.particles)
	protected player!: Tank
	protected timeScale: number
	/** Where the player's tank is being topped up this frame (its base, a held point), if anywhere. */
	protected resupplying: Resupply = null
	protected seed: number | null
	/** The ranked server as the garage knows it. */
	protected readonly lobby = new Lobby(this.hud.garage, () => this.match.phase === 'garage')
	/** The online battle being played: the server simulates it, the session lays it onto `tanks`. */
	protected online: OnlineSession | null = null
	/** An online round: the flight before the battle waits for the server's count. */
	protected introPending = false

	protected get tanks(): Tank[] {
		return this.sim.tanks
	}

	protected get world(): WorldRefs {
		return this.sim.world
	}

	/** The game's clock, s: it runs on between battles too. */
	protected get time(): number {
		return this.sim.time
	}

	constructor(protected readonly opts: TestOptions) {
		const maxScale = Math.min(window.devicePixelRatio, graphics.maxScale)
		this.renderer = createRenderer(maxScale)
		this.resolution = new AdaptiveResolution(this.renderer, maxScale, graphics.minScale, graphics.detail, () => {
			this.env.lowerShadowQuality(this.renderer)
			for (const f of this.foliage) f.lower()
		})
		this.input = new Input(this.renderer.domElement)
		this.touch = this.touchOn ? new TouchControls(this.input) : null
		this.controller = new PlayerController(this.input, this.rig, this.hud, this.audio, this.shells)
		this.feedback = new CombatFeedback({
			hud: this.hud,
			particles: this.particles,
			audio: this.audio,
			rig: this.rig,
			sim: this.sim,
			report: this.report,
			player: () => this.player,
			tanks: () => this.tanks,
			startle: (x, z) => this.birds.shot(x, z, this.rig.camera.position),
		})
		this.hud.room.onLeave = () => this.leave()
		// «Покинуть бой?» may still be up when the battle ends by itself: a yes then leaves nothing
		this.hud.onLeave = () => {
			if (this.match.phase === 'battle' || this.match.phase === 'countdown') this.leave()
		}
		this.controller.onLeave = () => this.hud.askLeave()
		this.hud.onSound = () => this.toggleSound()
		this.hud.garage.settings.onVolume = (kind, done) => {
			// A slider moved with the sound off: the player wants to hear it
			if (this.audio.muted) this.toggleSound()
			this.audio.applyVolume(kind)
			// The garage has only the music to judge by: the effects answer with the gun's breech (not in a battle: there
			// it would sound like the gun loaded, and in a pause only once the battle goes on)
			if (kind === 'effects' && done && this.match.phase === 'garage') this.audio.reloaded()
		}
		this.hud.setSound(!this.audio.muted)
		// The click is the gesture the browser wants for the mouse: the player is in the battle from here on
		this.hud.room.onReady = () => {
			this.online?.ready()
			this.input.lock()
		}
		// Online the signal goes to the server, which gives it (and tells it back with the side's others)
		this.controller.onMenu = (aim) => this.signals.labels(aim, this.player, this.world, this.time)
		this.controller.onSignal = (sig, aim) =>
			this.online ? this.online.signal(sig, aim) : this.signals.send(sig, aim, this.squad(), this.time)
		this.signals = new TeamSignals(this.hud, this.audio, this.sim.comms)
		// A breakthrough: the front is in the next sector, the bases with it
		this.sim.onSector = (added) => this.callSector(added)
		this.sim.onBack = (tank, bot) => {
			if (!bot) this.playerBack(tank)
		}
		this.match.onOvertime = () => this.callOvertime()
		// Before the records: with them the garage leaves a vehicle that is not open
		this.hud.garage.openAll = opts.openAll
		if (opts.level) this.hud.garage.testXp = xpAtLevel(opts.level)
		this.hud.setRecords(this.records.all)
		this.timeScale = opts.timeScale
		this.seed = opts.seed
		if (opts.tankId) {
			this.hud.garage.tankId = this.hud.garage.testTank = opts.tankId
			this.hud.garage.nation = TANKS[opts.tankId].nation
		}
		const { scene } = this.env
		scene.add(this.particles.points, this.particles.marks.rings, this.particles.flash, this.precip.points)
		if (this.trackMarks) scene.add(this.trackMarks.mesh)
		scene.add(this.artyView.group, this.tracers.group, this.birds.mesh, this.ambience.group)
		this.shells.onGone = (s) => this.tracers.ended(s)
		this.birds.onRise = (x, z) => this.audio.wings({ x, z })
		scene.add(this.worldGroup, ...this.foliage.map((f) => f.mesh))
	}

	// ---------------------------------------------------------------- world and rounds

	/** What the next map must be: the garage choice, with the test hooks' forced values on top (the seed once). */
	protected request(): MapRequest {
		const seed = this.seed
		this.seed = null
		return mapRequest(this.hud.garage.choice, this.opts, seed)
	}

	protected loadMap() {
		const old = this.map as GeneratedMap | undefined
		this.worldGroup.clear()
		this.map = this.nextMap ?? generateMap(this.hud, this.request())
		this.nextMap = null
		const { terrain, props, buildings, works } = this.map
		this.env.applyMap(terrain.season, terrain.weather)
		this.birds.setMap(props, (x, z) => terrain.height(x, z), terrain.season, terrain.weather)
		// A tree or a pole coming down, run over or shot (online too: the server's word fells it here)
		props.onFell = (t) => this.audio.treeFall(t, t.s)
		this.precip.setWeather(terrain.weather)
		this.shade.uShadeMap.value = this.map.shade
		this.shade.uHue.value = GROUND_SHADE.hue[terrain.season] ?? 0
		terrain.mesh.traverse((o) => {
			if ((o as THREE.Mesh).isMesh) shadeGroundMaterial((o as THREE.Mesh).material as THREE.Material, this.shade)
		})
		for (const f of this.foliage) f.setMap(terrain)
		this.hud.setMap(this.map.minimap)
		this.worldGroup.add(terrain.mesh, terrain.water, buildings.group, works.group)
		if (props.group) this.worldGroup.add(props.group)
		buildings.onState = (s, from, quiet) => this.structureHit(s, from, quiet)
		if (old) {
			// The new map takes the shader programs before the old one lets go of them: the last user gone, they would
			// be deleted and compiled again in the round's first frame (a long one, on a phone above all)
			this.renderer.compile(this.worldGroup, this.rig.camera, this.env.scene)
			disposeMap(old)
		}
		this.particles.clear()
		this.tracers.clear()
		this.trackMarks?.setMap(terrain)
		this.shells.list.length = 0
		this.mapPlayed = false
	}

	/** New tanks for both teams on the current map (the player is first). */
	protected composeTeams() {
		const { garage } = this.hud
		this.sim.compose(
			garage.def,
			this.map,
			garage.tuning.battleLevel(garage.tankId),
			// A run nothing is recorded of (a test, the bots' own battle) is never a hard one: its sides stay even
			this.opts.unrecorded ? false : undefined,
		)
		const [player] = this.tanks
		// The player wears their rank in the tables, as everyone does online
		player.level = standingAt(experienceOf(Object.values(this.records.all))).level
		this.showTeams(player)
	}

	/** The battle's vehicles (a local battle's own, or an online battle's as the server seats them) into the scene. */
	protected showTeams(player: Tank) {
		this.player = player
		for (const tk of this.tanks) {
			this.env.scene.add(tk.view.group)
			// [air] tk.onCrash = () => this.planeDown(tk)
			// [air] tk.onRearm = () => {
			// [air] 	if (tk === this.player) this.hud.log(t('battle.air.rearmed'), COLOR.good)
			// [air] }
		}
		exposeOnWindow('__tanks', this.tanks)
	}

	protected go() {
		// Only from the garage: a stray Enter or the autostart timer must not restart a round
		if (this.match.phase !== 'garage' || this.lobby.connecting || this.fade.busy) return
		this.input.lock() // in the click itself: a lock asked for after the fade may be refused
		void this.fade.out().then(() => {
			try {
				this.startRound()
			} catch (err) {
				this.failedStart(err)
			} finally {
				this.fade.in() // never left black: the fade busy for good would turn every later click down
			}
		})
	}

	// ---------------------------------------------------------------- rounds

	/** The last round's vehicles and markers are taken away. */
	protected clearRound() {
		this.introPending = false
		this.zoneMarkers.clear()
		this.stationMarkers.clear()
		// Out of the scene now, freed once the next round's vehicles are in it (`freeStale`)
		for (const t of this.tanks) this.env.scene.remove(t.view.group)
		this.stale.push(...this.tanks)
		this.hud.reset()
	}

	/**
	 * The last round's vehicles are freed, after the new ones have taken the shader programs they share: freed first,
	 * the programs would lose their last user, be deleted and compiled again in the round's first frame.
	 */
	protected freeStale() {
		if (!this.stale.length) return
		this.renderer.compile(this.env.scene, this.rig.camera)
		for (const t of this.stale) t.dispose()
		this.stale = []
	}

	private startRound() {
		this.clearRound()
		// A played map, or one made for another garage choice, is replaced (so is a prepared one)
		const key = mapKey(this.hud.garage.choice)
		if (this.nextMap && this.nextMap.key !== key) {
			disposeMap(this.nextMap)
			this.nextMap = null
		}
		if (this.mapPlayed || this.map.key !== key) this.loadMap()
		this.mapPlayed = true
		this.composeTeams()
		this.enterRound()
		this.freeStale()
		const bots = this.tanks.filter((t) => !t.isPlayer)
		// An automated run has nobody at the controls of the player's vehicle: no bot is made better for it
		this.sim.crew(bots, bots, this.opts.unrecorded ? [] : this.tanks)
		// The battle is opened on the hosting now and reported there when it ends (`showResult`)
		if (!this.opts.unrecorded) this.records.start(this.player.def.id, this.map.terrain.mode)
	}

	/** A breakthrough's overtime: called out to everyone, as the attack or the defence sees it. */
	private callOvertime() {
		const front = this.match.breakthrough
		if (!front) return
		const ours = this.player.team === front.attacker
		this.hud.announce(
			`<b>${t('battle.overtime.title')}</b><br>${t(ours ? 'battle.overtime.attack' : 'battle.overtime.defence')}`,
		)
		this.hud.log(t('battle.overtime.log'), COLOR.info)
	}

	/** A breakthrough's sector taken: every player is told, with the time it added to the clock (online too). */
	private callSector(added: number) {
		const front = this.match.breakthrough
		if (!front) return
		const z = front.lastTaken(this.world.zones)
		const ours = this.player.team === front.attacker
		const text = sectorText(z, front.attacker, this.player.team, added)
		this.hud.announce(`<b>${text}</b>`)
		this.hud.log(text, ours ? COLOR.good : COLOR.bad)
		if (z) this.hud.ping(z.x, z.z, front.attacker === 0 ? COLOR.bad : COLOR.info)
	}

	/** The vehicles are on the map: the match, its circles, the camera and the screens of a round's start. */
	protected enterRound() {
		const { terrain } = this.map
		this.sim.start()
		this.signals.reset(this.match.capture, this.player, terrain.mode !== 'breakthrough')
		const { buildings, props } = this.world
		const push = { x: 0, z: 0 }
		this.zoneMarkers.show(
			this.world.zones,
			terrain,
			(x, z) => buildings.collideCircle(x, z, 0.3, push) || props.rockAt(x, z, 0.3),
		)
		this.stationMarkers.show(this.match.stations, terrain)
		const stations = this.match.stations
		if (stations) stations.onDestroyed = (s) => this.stationLost(stations, s, terrain.height(s.x, s.z))
		this.controller.resetRound()
		this.ambience.reset(terrain.weather)
		this.resupplying = null
		this.report.reset()
		this.rig.setMode('chase', this.player)
		this.rig.snap(this.player.yaw, CAMERA.pitch)
		// A local battle opens with the flight over the field; online it starts when the server's count does, and
		// until then (the room, the people getting ready) the camera waits where the flight begins
		if (this.online) {
			this.introPending = true
			this.rig.holdIntro()
		} else this.rig.intro(Math.min(CAMERA.intro.duration, this.match.timer))
		this.hud.showGarage(false)
		this.hud.showResult('')
		this.hud.center('')
		this.input.overlay = false
	}

	/** The sound switch (M or the garage's speaker): kept in the settings; the battle says so, the garage shows it. */
	protected toggleSound() {
		const on = !this.audio.toggleMute()
		this.hud.setSound(on)
		if (this.match.phase !== 'garage') this.hud.announce(t(on ? 'battle.soundOn' : 'battle.soundOff'))
	}

	protected autostartSoon() {
		setTimeout(() => this.hud.garage.onGo?.(), MATCH.autostartDelayMs)
	}

	/** The player's tank is back in the battle: the camera and the HUD with it. */
	protected playerBack(tank: Tank) {
		this.signals.follow(tank)
		this.controller.respawned(tank)
		this.hud.playerBack(tank)
		if (tank.alive) this.hud.log(t('battle.backInBattle'), COLOR.good)
	}

	// [air] /** An aircraft struck the ground: a blast where it came down. */
	// [air] private planeDown(t: Tank) {
	// [air] 	this.particles.explosion(t.pos.x, t.pos.y, t.pos.z, 1.1)
	// [air] 	this.audio.tankBlast(t.pos, 1.2, false)
	// [air] 	this.rig.blast(t.pos.x, t.pos.y, t.pos.z, 0.6)
	// [air] }
	// [air]
	/** A supply station is destroyed: a blast where it stood, and a line in the feed for both sides. */
	private stationLost(stations: Stations, s: Station, y: number) {
		this.particles.explosion(s.x, y, s.z, 0.9)
		const ours = stations.owner(s) === this.player.team
		this.hud.log(
			t(ours ? 'battle.supplyOursDestroyed' : 'battle.supplyTheirsDestroyed'),
			ours ? COLOR.bad : COLOR.good,
		)
	}

	/**
	 * A building or a bridge went down a state: a cloud of dust over it (the look changes under it), and a line in the
	 * feed when a bridge falls.
	 */
	private structureHit(s: Structure, from: Structure['state'], quiet: boolean) {
		if (quiet) return
		const a = s.area
		if (from <= s.state) return
		// Dust starts on the storeys actually lost. A bridge breaks at deck level.
		const top = s.bridge || from === 4 ? s.top : from === 3 ? s.cut3 : s.cut2
		const base = s.bridge ? s.bridge.h - 0.6 : s.state === 3 ? s.cut3 : s.state === 2 ? s.cut2 : s.base
		const h = Math.max(0.5, Math.min(top - base, 14))
		const strength = (s.state === 1 ? 0.85 : 0.42) + 0.12 * (from - s.state - 1)
		this.particles.collapse(a.x, base, a.z, a.hw, a.hd, a.rot, h, strength, s.material)
		this.audio.collapse(a, strength, s.material === 'wood')
		if (s.state === 1) this.rig.blast(a.x, base, a.z, 0.35 * strength)
		if (s.bridge && s.state === 1) this.hud.log(t('battle.bridgeDestroyed'), COLOR.warn)
	}

	/** The player's side as the signals see it. */
	protected squad(): Squad {
		const team = this.player.team
		const { world, tactics, teamBots } = this.sim
		return { player: this.player, world, tactics: tactics[team], bots: teamBots[team] }
	}

	/** «Завершить бой» (Leave the battle): see `GameRounds.leave`. */
	protected abstract leave(): void
	/** A round could not be set up (the map, the graphics): back to the garage, the reason in the console. */
	protected abstract failedStart(err: unknown): void
}
