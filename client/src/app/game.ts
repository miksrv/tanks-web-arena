import * as THREE from 'three'
import { BotBrain } from '@game/ai/bot'
import { TeamTactics } from '@game/ai/team'
import { CameraRig } from '../camera'
import { Shells } from '@game/combat/shells'
import {
	AMBIENCE,
	birdsongShare,
	BREAKTHROUGH,
	CAMERA,
	GRASS,
	HUD,
	INCOMING_SOUND,
	MATCH,
	RENDER,
	TANKS,
	WEATHER,
} from '@game/config'
import { Ambience } from '../fx/ambience'
import { ArtyView } from '../fx/artyView'
import { Audio } from '../fx/audio'
import { Birds } from '../fx/birds'
import { Particles } from '../fx/particles'
import { Precipitation } from '../fx/precipitation'
import { emitTankFx, mapDust } from '../fx/tankFx'
import { Hud } from '../hud'
import { Input } from '../input'
import { TouchControls, touchDevice } from '../touch'
import type { Link } from '../net/link'
import { ScreenFade } from '../hud/fade'
import { Lobby } from '../net/lobby'
import { ONLINE, type ServerMsg } from '@game/protocol'
import { OnlineSession } from '../net/session'
import { AdaptiveResolution } from '../render/adaptiveResolution'
import { Environment } from '../render/environment'
import { FpsCounter, FramePacer } from '../render/framePacer'
import { Foliage } from '../render/foliage'
import { shadeGroundMaterial, shadeUniforms } from '../render/groundShade'
import { createRenderer, freezeShadows, onPixelRatioChange } from '../render/renderer'
import { resupplyAll, type Resupply } from '@game/tank/ammo'
import { type Tank, type WorldRefs } from '@game/tank/tank'
import { zonesFor } from '@game/match/capture'
import { CombatFeedback } from './combatFeedback'
import { IncomingShells } from './incoming'
import { Match, departDelay } from '@game/match/match'
import { BattleReport } from './battleReport'
import { awardMedals } from '@game/match/medals'
import { COLOR, countdownHtml, joinedHtml, roomCardHtml, resultHtml, scoreParts, sectorText } from './messages'
import { t } from '../i18n'
import { playEngines } from './engineAudio'
import { PlayerController } from './playerController'
import { TankRecords } from './records'
import { Spotting } from '@game/match/spotting'
import { TeamSignals, type Squad } from './teamSignals'
import { StationMarkers } from './stationMarkers'
import type { Station, Stations } from '@game/match/stations'
import type { Structure } from '@game/world/buildings'
import { ZoneMarkers } from './zoneMarkers'
import { exposeOnWindow, type TestOptions } from './testHooks'
import { afterPaint, disposeMap, generateMap, mapKey, mapRequest } from './world'
import type { GeneratedMap, MapRequest } from './world'

/** Owns the renderer, the systems and the round lifecycle; `start()` runs the frame loop. */
export class Game {
	private readonly renderer: THREE.WebGLRenderer
	private readonly env = new Environment()
	private readonly rig = new CameraRig()
	private readonly input: Input
	private readonly audio = new Audio()
	/** The black between the garage and a battle. */
	private readonly fade = new ScreenFade()
	/** A tablet: touch controls over the battle instead of the captured mouse. */
	private readonly touchOn = touchDevice()
	private readonly hud = new Hud(this.touchOn)
	private readonly touch: TouchControls | null
	private readonly particles = new Particles()
	private readonly precip = new Precipitation()
	private readonly birds = new Birds()
	/** The war beyond the map: far guns, their flashes on the sky, aircraft overhead. */
	private readonly ambience = new Ambience(this.audio)
	/** The baked ground shade of the map in play, read by the ground's and the grass's shaders. */
	private readonly shade = shadeUniforms()
	/** The grass, and the undergrowth of the woods. */
	private readonly foliage = [
		new Foliage(GRASS.layers.grass, 7, this.touchOn, this.shade),
		new Foliage(GRASS.layers.fern, 11, this.touchOn, this.shade),
	]
	private readonly artyView = new ArtyView()
	private readonly shells = new Shells()
	/** The whistles of shells coming down near the listener. */
	private readonly incoming = new IncomingShells(
		(kind, at, until) => this.audio.incoming(kind, at, until),
		(kind) => INCOMING_SOUND[kind].reach,
	)
	private readonly spotting = new Spotting()
	private readonly match = new Match()
	private readonly resolution: AdaptiveResolution
	private readonly controller: PlayerController
	private readonly feedback: CombatFeedback
	private readonly signals: TeamSignals
	private readonly worldGroup = new THREE.Group()
	/** The last round's vehicles, out of the scene and not freed yet. */
	private stale: Tank[] = []
	private readonly report = new BattleReport()
	private readonly records = new TankRecords()

	private map!: GeneratedMap
	/** The next map, generated while the result screen is up. */
	private nextMap: GeneratedMap | null = null
	/** The map loaded at start is fresh: the first round plays it instead of generating another. */
	private mapPlayed = false
	private tanks: Tank[] = []
	private readonly zoneMarkers = new ZoneMarkers(this.worldGroup)
	private readonly stationMarkers = new StationMarkers(this.worldGroup, this.particles)
	private bots: BotBrain[] = []
	/** Each side's shared tactical picture, and its bots. */
	private tactics: TeamTactics[] = []
	private teamBots: BotBrain[][] = [[], []]
	private player!: Tank
	private world!: WorldRefs

	private last = performance.now()
	private readonly pacer = new FramePacer()
	/** The view last drawn while paused (empty while the battle runs). */
	private pausedView = ''
	private time = 0
	private timeScale: number
	private readonly fps = new FpsCounter()
	private debugAt = 0
	/** Where the player's tank is being topped up this frame (its base, a held point), if anywhere. */
	private resupplying: Resupply = null
	private seed: number | null
	/** The ranked server as the garage knows it. */
	private readonly lobby = new Lobby(this.hud.garage, () => this.match.phase === 'garage')
	/** The online battle being played: the server simulates it, the session lays it onto `tanks`. */
	private online: OnlineSession | null = null
	/** An online round: the flight before the battle waits for the server's count. */
	private introPending = false

	constructor(private readonly opts: TestOptions) {
		const maxScale = Math.min(window.devicePixelRatio, RENDER.maxScale)
		this.renderer = createRenderer(maxScale)
		this.resolution = new AdaptiveResolution(this.renderer, maxScale, RENDER.minScale, () => {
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
			shells: this.shells,
			report: this.report,
			player: () => this.player,
			tanks: () => this.tanks,
			startle: (x, z) => this.birds.shot(x, z, this.rig.camera.position),
		})
		this.controller.onLeave = this.hud.onLeave = this.hud.room.onLeave = () => this.leave()
		this.hud.onSound = () => this.toggleSound()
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
		this.signals = new TeamSignals(this.hud, this.audio)
		// A breakthrough: the front is in the next sector, the bases with it
		this.match.onSector = () => {
			this.callSector()
			for (const tac of this.tactics) tac.extend(BREAKTHROUGH.sectorTime)
			for (const b of this.bots) if (b.tank.alive) this.brief(b)
		}
		this.hud.setRecords(this.records.all)
		this.timeScale = opts.timeScale
		this.seed = opts.seed
		if (opts.tankId) {
			this.hud.garage.tankId = opts.tankId
			this.hud.garage.nation = TANKS[opts.tankId].nation
		}
		const { scene } = this.env
		scene.add(this.particles.points, this.particles.marks.rings, this.particles.flash, this.precip.points)
		scene.add(this.artyView.group, this.shells.lines, this.birds.mesh, this.ambience.group)
		this.birds.onRise = (x, z) => this.audio.wings({ x, z })
		scene.add(this.worldGroup, ...this.foliage.map((f) => f.mesh))
	}

	start() {
		if (this.opts.autostart) this.autostartSoon()
		this.hud.garage.onGo = () => this.go()
		this.hud.garage.onNet = () => void this.goOnline()
		this.lobby.onFree = () => setTimeout(() => void this.records.load(1), ONLINE.recordsAfter * 1000)
		this.records.onChange = () => this.hud.recordsChanged()
		// Signed in or out: the history to show is another player's
		this.hud.profile.onChange = () => void this.records.load(1)
		this.loadMap()
		this.hud.showGarage(true)
		this.input.overlay = true
		this.composeTeams()
		this.rig.yaw = this.player.yaw
		this.renderer.compile(this.env.scene, this.rig.camera) // every shader program now, not on the first battle frame
		// One frame behind the opaque garage puts the first map's buffers, textures and shadow map on the GPU, so
		// the first battle frame does not upload them all at once
		this.drawScene(0, false, this.controller.cameraTarget(this.player))
		this.exposeDebugHandles()
		window.addEventListener('resize', () => {
			this.renderer.setSize(window.innerWidth, window.innerHeight)
			this.rig.resize(window.innerWidth, window.innerHeight)
		})
		// A battle is lost with its page: the browser asks before a reload, a closed tab or a link away from it.
		// Not in an automated run (`?autostart`), where nobody is there to answer
		window.addEventListener('beforeunload', (e) => {
			const { phase } = this.match
			if ((phase === 'countdown' || phase === 'battle') && !this.opts.autostart) e.preventDefault()
		})
		onPixelRatioChange(() => this.resolution.setMax(Math.min(window.devicePixelRatio, RENDER.maxScale)))
		requestAnimationFrame(this.frame)
	}

	// ---------------------------------------------------------------- world and rounds

	/** What the next map must be: the garage choice, with the test hooks' forced values on top (the seed once). */
	private request(): MapRequest {
		const seed = this.seed
		this.seed = null
		return mapRequest(this.hud.garage.choice, this.opts, seed)
	}

	private loadMap() {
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
		terrain.mesh.traverse((o) => {
			if ((o as THREE.Mesh).isMesh) shadeGroundMaterial((o as THREE.Mesh).material as THREE.Material, this.shade)
		})
		for (const f of this.foliage) f.setMap(terrain)
		this.hud.setMap(this.map.minimap)
		this.worldGroup.add(terrain.mesh, terrain.water, props.group, buildings.group, works.group)
		buildings.onState = (s, _from, quiet) => this.structureHit(s, quiet)
		if (old) {
			// The new map takes the shader programs before the old one lets go of them: the last user gone, they would
			// be deleted and compiled again in the round's first frame (a long one, on a phone above all)
			this.renderer.compile(this.worldGroup, this.rig.camera, this.env.scene)
			disposeMap(old)
		}
		this.particles.clear()
		this.shells.list.length = 0
		this.mapPlayed = false
	}

	/** New tanks for both teams on the current map (the player is first). */
	private composeTeams() {
		const { terrain } = this.map
		const tanks = this.match.compose(TANKS[this.hud.garage.tankId], terrain)
		for (const t of tanks) t.viewMult = WEATHER[terrain.weather].view
		this.adoptTeams(tanks, tanks[0])
	}

	/** The battle's vehicles (a local battle's own, or an online battle's as the server seats them) into the scene. */
	private adoptTeams(tanks: Tank[], player: Tank) {
		const { terrain, props, buildings } = this.map
		this.tanks = tanks
		this.player = player
		this.world = { terrain, props, buildings, tanks: this.tanks, zones: [], stations: null }
		for (const t of this.tanks) this.env.scene.add(t.view.group)
		exposeOnWindow('__tanks', this.tanks)
	}

	private go() {
		// Only from the garage: a stray Enter or the autostart timer must not restart a round
		if (this.match.phase !== 'garage' || this.lobby.connecting || this.fade.busy) return
		this.input.lock() // in the click itself: a lock asked for after the fade may be refused
		void this.fade.out().then(() => {
			this.startRound()
			this.fade.in()
		})
	}

	// ---------------------------------------------------------------- the ranked server

	/** «Сетевой бой» (Network battle): start a battle on the server, or come into the one running there. */
	private async goOnline() {
		if (this.match.phase !== 'garage' || this.fade.busy) return
		// Into black while the server answers; what it says meanwhile waits for the session
		const black = this.fade.out()
		const link = await this.lobby.enter()
		const early: ServerMsg[] = []
		let lostEarly = false
		if (link) {
			link.onMessage = (m) => early.push(m)
			link.onLost = () => (lostEarly = true)
		}
		await black
		if (!link || this.match.phase !== 'garage') {
			link?.close()
			this.fade.in() // back to the garage, where its note says why
			return
		}
		this.startOnline(link)
		for (const m of early) link.onMessage?.(m)
		if (lostEarly) link.onLost?.()
		this.fade.in()
		// In the room before the battle the mouse stays free for «Готов» (Ready)
		if (!link.welcome.snap.room) this.input.lock()
	}

	/** The server has let the player in: its map is built here from the seed, its vehicles are put on it. */
	private startOnline(link: Link) {
		this.clearRound()
		const { seed, ...spec } = link.welcome.map
		if (this.nextMap) disposeMap(this.nextMap)
		this.nextMap = generateMap(this.hud, { seed, spec, key: 'online' })
		this.loadMap()
		this.mapPlayed = true
		this.match.enter(this.map.terrain)
		this.online = new OnlineSession(link, this.map.terrain)
		this.shells.passive = true
		// The server fells the trees (its spotting looks through the gaps) and brings the buildings down: here only
		// when it says so
		this.map.props.passive = true
		this.map.buildings.passive = true
		this.controller.remote = this.online
		this.adoptTeams(this.online.tanks, this.online.player)
		this.bots = []
		this.teamBots = [[], []]
		this.tactics = []
		this.enterRound()
		this.freeStale()
		// Come into a battle under way: what it is and what to do, for a moment (otherwise the count shows it)
		const { snap } = link.welcome
		if (!snap.room && snap.phase === 'battle') {
			this.match.phase = 'battle' // not the count the round opens with: its end would wipe the card
			this.hud.flash(
				joinedHtml(this.match, this.map.terrain, this.player, snap.roundLeft),
				HUD.messages.joinedTime,
			)
		}
	}

	/** An online battle's frame: the server's state onto the scene, then what a local step does for the eye only. */
	private stepOnline(dt: number, session: OnlineSession) {
		const { match, hud } = this
		const was = match.phase
		session.update(dt, this.time, {
			match,
			shells: this.shells,
			world: this.world,
			log: (t, c) => hud.log(t, c),
			swap: (old, fresh) => {
				this.env.scene.remove(old.view.group)
				old.dispose()
				this.env.scene.add(fresh.view.group)
			},
			back: (t) => this.playerBack(t),
			signal: (ev) => this.signals.receive(ev, this.tanks, this.world.zones, this.time),
		})
		this.signals.age(this.time)
		hud.room.update(session.room, this.tanks, session.you)
		hud.setPing(session.ping)
		if (session.room && this.input.justPressed('Enter')) hud.room.onReady?.() // as the button: ready, and the mouse locked
		const { room } = session
		if (room) hud.center(roomCardHtml(match, this.map.terrain, this.player))
		else if (was === 'countdown' && match.phase === 'battle') hud.center('')
		else if (match.phase === 'countdown') hud.center(countdownHtml(match, this.map.terrain, this.player))
		// The flight over the field once the server's count is on (not in the room, not when joining a battle under way)
		if (this.introPending && !room && match.phase !== 'countdown') this.introPending = match.phase !== 'battle'
		else if (this.introPending && !room) {
			this.introPending = false
			this.rig.intro(match.timer - (MATCH.countdown - CAMERA.intro.duration))
		}
		this.resupplying = session.resupply
		this.shells.update(dt, this.world)
		this.feedback.flushMissMarker()
		this.signals.watchCapture(this.player, this.world.zones)
		this.drawStep(dt)
		if (session.result) {
			session.finish(match, session.result)
			this.endOnline()
			this.showResult(true)
		} else if (session.lost) {
			hud.announce(`<b>${t('battle.connectionLost')}</b>`)
			this.leave()
		}
	}

	/** The online battle is over for this player: from here on the game runs on its own again. */
	private endOnline() {
		this.online?.close()
		this.online = null
		this.hud.room.update(null, [], -1)
		this.hud.setPing(null)
		// Shells still in flight were the server's: here they would start hitting things on their own
		this.shells.list.length = 0
		this.shells.passive = false
		this.controller.remote = null
		// The server reports the battle to the hosting itself: the totals there change a moment later
		setTimeout(() => void this.records.load(), ONLINE.recordsAfter * 1000)
	}

	// ---------------------------------------------------------------- rounds

	/** The last round's vehicles and markers are taken away. */
	private clearRound() {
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
	private freeStale() {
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
		const { terrain } = this.map
		this.bots = this.tanks.filter((t) => !t.isPlayer).map((t) => new BotBrain(t, terrain.mode))
		this.teamBots = [0, 1].map((team) => this.bots.filter((b) => b.tank.team === team))
		const crew = (team: 0 | 1) => this.teamBots[team].map((b) => b.tank)
		this.tactics = ([0, 1] as const).map((team) => new TeamTactics(team, this.world, crew(team)))
		for (const b of this.bots) this.brief(b, departDelay(b.tank, terrain))
		// The battle is opened on the hosting now and reported there when it ends (`showResult`)
		if (!this.opts.unrecorded) this.records.start(this.player.def.id, terrain.mode)
	}

	/** A breakthrough's sector taken: every player is told, with the time it added to the clock (online too). */
	private callSector() {
		const front = this.match.breakthrough
		if (!front) return
		const z = front.lastTaken(this.world.zones)
		const ours = this.player.team === front.attacker
		const text = sectorText(z, front.attacker, this.player.team, BREAKTHROUGH.sectorTime)
		this.hud.announce(`<b>${text}</b>`)
		this.hud.log(text, ours ? COLOR.good : COLOR.bad)
		if (z) this.hud.ping(z.x, z.z, front.attacker === 0 ? COLOR.bad : COLOR.info)
	}

	/** The vehicles are on the map: the match, its circles, the camera and the screens of a round's start. */
	private enterRound() {
		const { terrain } = this.map
		this.match.start(terrain, zonesFor(terrain, terrain.mode))
		this.world.zones = this.match.capture.zones
		this.world.stations = this.match.stations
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
		// A local battle opens with the flight over the field; online it starts when the server's count does
		if (this.online) this.introPending = true
		else this.rig.intro(Math.min(CAMERA.intro.duration, this.match.timer))
		this.hud.showGarage(false)
		this.hud.showResult('')
		this.hud.center('')
		this.input.overlay = false
	}

	/** The sound switch (M or the garage's speaker): kept in the settings; the battle says so, the garage shows it. */
	private toggleSound() {
		const on = !this.audio.toggleMute()
		this.hud.setSound(on)
		if (this.match.phase !== 'garage') this.hud.announce(t(on ? 'battle.soundOn' : 'battle.soundOff'))
	}

	private autostartSoon() {
		setTimeout(() => this.hud.garage.onGo?.(), MATCH.autostartDelayMs)
	}

	// ---------------------------------------------------------------- frame loop

	private readonly frame = (now: number) => {
		requestAnimationFrame(this.frame)
		// Frame cap: 60 fps in battle on any refresh rate; the garage (sound and HUD only; its scene has a loop of its own) runs at a low rate
		const targetFps = this.match.phase === 'garage' ? RENDER.garageFps : RENDER.maxFps
		if (!this.pacer.shouldRender(now, targetFps)) return
		if (this.opts.debug) this.debugLog(now)
		// rAF stamps can trail performance.now(): never step backwards
		const raw = Math.max(0, Math.min(RENDER.maxRawFrame, (now - this.last) / 1000))
		const paused = this.paused
		// An online battle runs on the server's clock: no pause and no test speed
		const dt = paused ? 0 : Math.min(RENDER.maxStep, raw) * (this.online ? 1 : this.timeScale)
		this.last = now
		this.time += dt
		// A paused frame or the garage draws nothing (see `render`) and says nothing about the GPU
		if (!paused && this.match.phase !== 'garage')
			this.resolution.update(raw, Math.min(targetFps, this.pacer.refreshRate))
		this.fps.count(raw)
		this.audio.setPaused(paused)

		if (!paused && !this.online) this.updatePhase(dt)
		if (this.input.justPressed('KeyM')) this.toggleSound() // everywhere: the battle, the garage, its dialogs
		const inBattle = this.match.phase !== 'garage'
		const ticket = this.match.respawnTicket(this.player, this.tanks, this.map.terrain)
		this.controller.respawn = ticket && this.online ? this.online.ticket(ticket, this.world.zones) : ticket
		if (inBattle) this.controller.update(this.player, this.tanks, this.match.phase, this.time, dt)
		if (this.online) this.stepOnline(dt, this.online)
		else if (inBattle && !paused) this.simulate(dt)
		this.render(dt, paused)
		this.input.endFrame()
	}

	/**
	 * The round stands still while the mouse is released (Esc, focus lost). Automated runs (`?autostart`) never get
	 * the pointer lock, so they are never paused.
	 */
	private get paused(): boolean {
		const { phase } = this.match
		if (this.online) return false // the server's battle does not wait for anyone
		return (phase === 'countdown' || phase === 'battle') && !this.input.locked && !this.opts.autostart
	}

	/** Round clock and the screens that go with each phase change. */
	private updatePhase(dt: number) {
		const { match, hud } = this
		const changed = match.update(dt, this.tanks, this.map.terrain)
		// A mode with returns: the tanks whose wait is over are back
		if (match.phase === 'battle') for (const t of match.returning) this.putBack(t)
		if (changed && match.phase === 'result') this.showResult()
		if (changed && match.phase === 'garage') this.toGarage()
		if (changed && match.phase === 'battle') hud.center('')
		if (this.opts.overviewTop && this.rig.mode !== 'arty' && match.phase !== 'garage') {
			this.rig.artyTop = true
			this.rig.setMode('arty', this.player)
			this.rig.artyPoint.set(0, 0, 0)
			this.rig.distance = 520
		}
		if (match.phase === 'countdown') hud.center(countdownHtml(match, this.map.terrain, this.player))
	}

	private toGarage() {
		this.ambience.stop()
		this.hud.showResult('')
		this.hud.center('')
		this.hud.showGarage(true)
		this.input.overlay = true
		this.input.unlock()
		if (this.opts.autostart) this.autostartSoon()
	}

	/** A mode with returns: `t` comes back (its base, its start or a point); a bot plans its battle anew from there, the player gets the camera back. */
	private putBack(t: Tank) {
		if (!this.match.respawn(t, this.tanks, this.world)) return
		const bot = this.bots.find((b) => b.tank === t)
		if (bot) this.brief(bot)
		else this.playerBack(t)
	}

	/** The player's tank is back in the battle: the camera and the HUD with it. */
	private playerBack(tank: Tank) {
		this.controller.respawned(tank)
		this.hud.playerBack(tank)
		this.hud.log(t('battle.backInBattle'), COLOR.good)
	}

	/** A bot plans its battle from where it stands (round start, back at the base, the front has moved). */
	private brief(b: BotBrain, wait = 0) {
		const mates = this.teamBots[b.tank.team]
		b.plan(this.world, this.tactics[b.tank.team], mates.indexOf(b), mates.length, wait, this.time)
	}

	/** The battle is over: the result screen, the report for the garage and the next map. */
	private showResult(online = false) {
		const { match, hud } = this
		// The bots stop thinking now: let them roll to a halt instead of driving on blind for the whole result screen
		for (const b of this.bots) b.tank.throttle = b.tank.steer = 0
		const medals = match.outcome === 'left' ? [] : awardMedals(this.player, this.tanks, match)
		hud.showResult(resultHtml(match.winner, match.outcome, this.player, medals))
		this.rig.outro(this.player)
		// Automated runs (`?autostart`) and changed rules (`?round`, `?speed`) leave the history alone; so does an
		// online battle: its statistics are the server's to keep (docs/online.md)
		if (!this.opts.unrecorded && !online) void this.records.finish(this.player, match, medals, this.report.totals())
		hud.center('')
		hud.setReport(this.report.html(scoreParts(this.player)))
		// The next map is built once the camera has risen over the field: building it stops the picture for a moment
		setTimeout(
			() => afterPaint(() => match.phase === 'result' && (this.nextMap ??= generateMap(hud, this.request()))),
			(CAMERA.outro.duration + 0.5) * 1000,
		)
	}

	/** «Завершить бой» (Leave the battle): the player's side loses and the result screen comes up at once. */
	private leave() {
		// Online the battle goes on without the player (a bot takes the vehicle): straight back to the garage
		if (this.online) {
			this.endOnline()
			this.match.phase = 'garage'
			this.toGarage()
		} else if (this.match.forfeit(this.player.team)) this.showResult()
	}

	/** One simulation step: bots, tanks, shells, spotting and effects (the round result keeps the world moving). */
	private simulate(dt: number) {
		const { tanks, world, shells } = this
		if (this.match.phase === 'battle') {
			for (const tac of this.tactics) tac.update(world, this.teamBots[tac.team], this.time, dt)
			for (const b of this.bots) b.update(dt, world, shells, this.time)
			this.signals.update(world, this.tactics, this.teamBots, this.time)
		} else this.signals.age(this.time) // the marks still go on the result screen
		for (const t of tanks) t.update(dt, world)
		// Tanks at a supply station of their side take on shells and are repaired; the player hears when it is done
		const topUp = this.match.phase === 'battle' ? resupplyAll(tanks, world.stations, dt) : null
		if (this.resupplying && !topUp && this.player.ammoShare >= 1) this.hud.log(t('battle.resupplied'), COLOR.good)
		this.resupplying = topUp
		for (const t of tanks) {
			const s = t.salvoTick(dt)
			if (s) shells.fire(t, s)
		}
		shells.update(dt, world)
		this.feedback.flushMissMarker()
		this.signals.watchCapture(this.player, this.world.zones)
		this.spotting.update(dt, world, this.time)
		this.drawStep(dt)
	}

	/** A supply station is destroyed: a blast where it stood, and a line in the feed for both sides. */
	private stationLost(stations: Stations, s: Station, y: number) {
		this.particles.explosion(s.x, y, s.z, 0.9)
		this.audio.explosion(s)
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
	private structureHit(s: Structure, quiet: boolean) {
		if (quiet) return
		const a = s.area
		const h = Math.min(s.top - s.base, 14)
		this.particles.collapse(a.x, s.base, a.z, a.hw, a.hd, a.rot, h, s.state === 1 ? 1 : 0.6)
		this.audio.explosion(a)
		if (s.bridge && s.state === 1) this.hud.log(t('battle.bridgeDestroyed'), COLOR.warn)
	}

	/** The part of a step that is only for the eye: markers, falling trees, who is in sight, smoke and dust. */
	private drawStep(dt: number) {
		this.zoneMarkers.update(this.world.zones)
		this.stationMarkers.update(dt)
		this.map.props.update(dt)
		this.map.buildings.update(dt)
		this.map.works.update(this.tanks)
		this.birds.pass(this.tanks, this.rig.camera.position)
		this.birds.update(dt)
		// Heard where the rest of the sound is (`Audio.listen`): at the tank, not at an artillery view's camera
		const ear = this.controller.cameraTarget(this.player).pos
		this.ambience.update(dt, ear, this.map.terrain, this.tanks, this.shells.list)
		this.incoming.update(this.shells.list, ear, (x, z) => this.map.terrain.height(x, z))
		// Visibility: enemies are drawn only while the team sees them, and so are their dust, exhaust and fire
		for (const t of this.tanks) t.view.group.visible = Spotting.visibleTo(this.player.team, t, this.time)
		const { terrain } = this.map
		const dust = mapDust(terrain)
		for (const t of this.tanks) if (t.view.group.visible) emitTankFx(this.particles, t, dt, terrain, dust)
		this.particles.update(dt)
	}

	/** What the picture of a paused frame depends on: the camera and the drawing buffer. */
	private viewKey(): string {
		const { width, height } = this.renderer.domElement
		return `${width}x${height} ${this.rig.camera.matrixWorld.elements.join(',')} ${this.rig.camera.fov}`
	}

	/** The player's side as the signals see it. */
	private squad(): Squad {
		const team = this.player.team
		return { player: this.player, world: this.world, tactics: this.tactics[team], bots: this.teamBots[team] }
	}

	private render(dt: number, paused: boolean) {
		const { rig, player, world } = this
		const camTarget = this.controller.cameraTarget(player)
		this.audio.listen(camTarget.pos.x, camTarget.pos.z, rig.yaw)
		const garage = this.match.phase === 'garage'
		playEngines(this.audio, garage, player, this.tanks)
		const counting = this.match.phase === 'countdown' && !this.online?.room
		this.audio.music(garage && !this.fade.busy, counting ? this.match.timer : null)
		const { weather } = this.map.terrain
		this.audio.rain(!garage && weather === 'rain' ? 0.1 : 0) // the garage is silent
		this.audio.wind(garage ? 0 : AMBIENCE.wind.level * (AMBIENCE.wind.weather[weather] ?? 0.5))
		this.audio.winter(!garage && this.map.terrain.season === 'winter')
		this.audio.birds(garage ? 0 : birdsongShare(this.map.terrain.season, weather))
		// The garage draws its own scene: the battle scene is neither updated nor drawn behind it
		if (!garage) this.drawScene(dt, paused, camTarget)
		const fighting = this.match.phase === 'countdown' || this.match.phase === 'battle'
		this.touch?.update({ active: fighting && !this.hud.covered, alive: player.alive })
		this.hud.update({
			dt,
			time: this.time,
			player,
			tanks: this.tanks,
			rig,
			world,
			roundLeft: this.match.roundLeft,
			showScores: this.input.down('Tab'),
			locked: this.input.locked,
			// The reticle comes with the controls: once the count is over, not while it runs
			armed: this.match.phase === 'battle' && !this.rig.flying,
			mode: rig.mode,
			freeLook: player.alive && this.controller.freeLook,
			artyBlocked: this.artyView.blocked,
			paused,
			canLeave: (paused || !!this.online) && this.match.phase === 'battle',
			resupplying: this.match.phase === 'battle' ? this.resupplying : null,
			front: this.match.score,
			stats: {
				fps: this.fps.value,
				calls: garage ? 0 : this.renderer.info.render.calls,
				shells: this.shells.list.length,
				particles: this.particles.count,
				scale: this.resolution.scale,
			},
		})
	}

	/** Camera, lights, weather and the picture itself (battle phases only). */
	private drawScene(dt: number, paused: boolean, camTarget: ReturnType<PlayerController['cameraTarget']>) {
		const { rig, player, world } = this
		const focus = camTarget.pos
		rig.update(dt, camTarget, world)
		// The reticle and the arty arc read the player's barrel now; every other tank's matrices are left to the
		// renderer (a shot brings its own tank's up to date, see `launch`)
		player.view.group.updateMatrixWorld()
		this.artyView.update(
			rig.mode === 'arty' && player.alive && this.match.phase === 'battle',
			player,
			rig,
			world,
			this.shells,
		)
		// The satellite view looks at the aim point, far from the tank: light and shadows belong there
		this.env.update(dt, rig.mode, rig.mode === 'arty' ? rig.artyPoint : focus)
		freezeShadows(this.renderer, paused)
		// Point sizes are in drawing-buffer pixels: scale by the render pixel ratio so particles keep their size
		const bufferHeight = window.innerHeight * this.renderer.getPixelRatio()
		this.particles.setScale(bufferHeight, rig.camera.fov)
		this.precip.setScale(bufferHeight, rig.camera.fov)
		this.precip.update(dt, rig.camera, rig.mode === 'arty')
		for (const f of this.foliage) f.update(performance.now() / 1000, rig.camera)
		// A paused battle stands still: the picture is drawn again only when the view changes (a shake settling, a
		// resize, another render scale)
		const view = paused ? this.viewKey() : ''
		if (!paused || view !== this.pausedView) this.renderer.render(this.env.scene, rig.camera)
		this.pausedView = view
	}

	// ---------------------------------------------------------------- debugging

	private debugLog(now: number) {
		if (now <= this.debugAt) return
		this.debugAt = now + MATCH.debugLogMs
		const alive = [0, 1].map((team) => this.tanks.filter((t) => t.team === team && t.alive).length)
		const parts = [
			`t=${this.time.toFixed(0)}`,
			`phase=${this.match.phase}`,
			`fps=${this.fps.value}`,
			`scale=${this.resolution.scale}`,
			`alive=${alive.join('/')}`,
			`shells=${JSON.stringify(this.shells.stats)}`,
			`particles=${this.particles.count}`,
			`prepared=${!!this.nextMap}`,
			this.match.debugText(),
		]
		// eslint-disable-next-line no-console
		console.log(`[dbg] ${parts.join(' ')}`)
	}

	private exposeDebugHandles() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const game = this
		exposeOnWindow('__game', {
			input: this.input,
			rig: this.rig,
			match: this.match,
			hud: this.hud,
			particles: this.particles,
			shells: this.shells,
			scene: this.env.scene,
			renderer: this.renderer,
			foliage: this.foliage,
			get bots() {
				return game.bots
			},
			get world() {
				return game.world
			},
			get tanks() {
				return game.tanks
			},
			signals: this.signals,
			squad: () => game.squad(),
			get online() {
				return game.online
			},
			setTimeScale: (k: number) => {
				game.timeScale = k
			},
		})
	}
}
