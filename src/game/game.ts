import * as THREE from 'three'
import { BotBrain } from '../ai/bot'
import { TeamTactics } from '../ai/team'
import { CameraRig } from '../camera'
import { Shells } from '../combat/shells'
import { CAMERA, MATCH, RENDER, TANKS, WEATHER } from '../config'
import { ArtyView } from '../fx/artyView'
import { Audio } from '../fx/audio'
import { Particles } from '../fx/particles'
import { Precipitation } from '../fx/precipitation'
import { emitTankFx } from '../fx/tankFx'
import { Hud } from '../hud'
import { Input } from '../input'
import { AdaptiveResolution } from '../render/adaptiveResolution'
import { Environment } from '../render/environment'
import { FpsCounter, FramePacer } from '../render/framePacer'
import { createRenderer, freezeShadows, onPixelRatioChange } from '../render/renderer'
import { resupplyAll, type Resupply } from '../tank/ammo'
import { type Tank, type WorldRefs } from '../tank/tank'
import { ArenaBorder } from './arenaBorder'
import { ZoneMarkers, zonesFor } from './capture'
import { CombatFeedback } from './combatFeedback'
import { Match, departDelay } from './match'
import { BattleReport } from './battleReport'
import { awardMedals } from './medals'
import { COLOR, countdownHtml, introHtml, resultHtml, scoreLine } from './messages'
import { playEngines } from './engineAudio'
import { PlayerController } from './playerController'
import { TankRecords } from './records'
import { Spotting } from './spotting'
import { TeamSignals, type Squad } from './teamSignals'
import { exposeOnWindow, type TestOptions } from './testHooks'
import { afterPaint, disposeMap, enterMap, generateMap, mapKey, mapRequest } from './world'
import type { GeneratedMap, MapRequest } from './world'

/** Owns the renderer, the systems and the round lifecycle; `start()` runs the frame loop. */
export class Game {
	private readonly renderer: THREE.WebGLRenderer
	private readonly env = new Environment()
	private readonly rig = new CameraRig()
	private readonly input: Input
	private readonly audio = new Audio()
	private readonly hud = new Hud()
	private readonly particles = new Particles()
	private readonly precip = new Precipitation()
	private readonly artyView = new ArtyView()
	private readonly shells = new Shells()
	private readonly spotting = new Spotting()
	private readonly match = new Match()
	private readonly resolution: AdaptiveResolution
	private readonly controller: PlayerController
	private readonly feedback: CombatFeedback
	private readonly signals: TeamSignals
	private readonly worldGroup = new THREE.Group()
	private readonly report = new BattleReport()
	private readonly records = new TankRecords()

	private map!: GeneratedMap
	/** The next map, generated while the result screen is up. */
	private nextMap: GeneratedMap | null = null
	/** The map loaded at start is fresh: the first round plays it instead of generating another. */
	private mapPlayed = false
	private tanks: Tank[] = []
	private readonly zoneMarkers = new ZoneMarkers(this.worldGroup)
	private readonly border = new ArenaBorder(this.env.scene)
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

	constructor(private readonly opts: TestOptions) {
		const maxScale = Math.min(window.devicePixelRatio, RENDER.maxScale)
		this.renderer = createRenderer(maxScale)
		this.resolution = new AdaptiveResolution(this.renderer, maxScale, RENDER.minScale, () =>
			this.env.lowerShadowQuality(this.renderer),
		)
		this.input = new Input(this.renderer.domElement)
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
		})
		this.controller.onLeave = this.hud.onLeave = () => this.leave()
		this.controller.onSignal = (sig) => this.signals.send(sig, this.squad(), this.time)
		this.signals = new TeamSignals(this.hud, this.rig)
		// A breakthrough: the front is in the next sector, the bases and the battle's square with it
		this.match.onSector = () => {
			this.border.show(this.map.terrain)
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
		scene.add(this.artyView.group, this.shells.lines)
		scene.add(this.worldGroup)
	}

	start() {
		if (this.opts.autostart) this.autostartSoon()
		this.hud.garage.onGo = () => this.go()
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
		if (this.map) disposeMap(this.map)
		this.worldGroup.clear()
		this.map = enterMap(this.nextMap ?? generateMap(this.hud, this.request()))
		this.nextMap = null
		const { terrain, props, buildings } = this.map
		this.env.applyMap(terrain.season, terrain.weather)
		this.precip.setWeather(terrain.weather)
		this.hud.setMap(this.map.minimap)
		this.worldGroup.add(terrain.mesh, terrain.water, props.group, buildings.group)
		this.particles.clear()
		this.shells.list.length = 0
		this.mapPlayed = false
	}

	/** New tanks for both teams on the current map (the player is first). */
	private composeTeams() {
		const { terrain, props, buildings } = this.map
		this.tanks = this.match.compose(TANKS[this.hud.garage.tankId], terrain)
		this.player = this.tanks[0]
		for (const t of this.tanks) t.viewMult = WEATHER[terrain.weather].view
		this.world = { terrain, props, buildings, tanks: this.tanks, zones: [] }
		for (const t of this.tanks) this.env.scene.add(t.view.group)
		exposeOnWindow('__tanks', this.tanks)
	}

	private go() {
		// Only from the garage: a stray Enter or the autostart timer must not restart a round
		if (this.match.phase !== 'garage') return
		this.startRound()
		this.input.lock()
	}

	private startRound() {
		this.zoneMarkers.clear()
		for (const t of this.tanks) {
			this.env.scene.remove(t.view.group)
			t.dispose()
		}
		this.hud.reset()
		// A played map, or one made for another garage choice, is replaced (so is a prepared one)
		const key = mapKey(this.hud.garage.choice)
		if (this.nextMap && this.nextMap.key !== key) {
			disposeMap(this.nextMap)
			this.nextMap = null
		}
		if (this.mapPlayed || this.map.key !== key) this.loadMap()
		this.mapPlayed = true
		this.composeTeams()
		const { terrain } = this.map
		this.match.start(terrain.mode, terrain.defender, zonesFor(terrain, terrain.mode))
		this.world.zones = this.match.capture.zones
		this.signals.reset(this.match.capture, this.player)
		this.zoneMarkers.show(this.world.zones, terrain)
		this.border.show(terrain)
		this.bots = this.tanks.filter((t) => !t.isPlayer).map((t) => new BotBrain(t, terrain.mode))
		this.teamBots = [0, 1].map((team) => this.bots.filter((b) => b.tank.team === team))
		const crew = (team: 0 | 1) => this.teamBots[team].map((b) => b.tank)
		this.tactics = ([0, 1] as const).map((team) => new TeamTactics(team, this.world, crew(team)))
		for (const b of this.bots) this.brief(b, departDelay(b.tank, terrain))
		this.controller.resetRound()
		this.resupplying = null
		this.report.reset()
		this.rig.setMode('chase', this.player)
		this.rig.snap(this.player.yaw, CAMERA.pitch)
		this.hud.showGarage(false)
		this.hud.showResult('')
		this.hud.center('')
		this.input.overlay = false
		this.hud.announce(introHtml(this.match, terrain))
	}

	private autostartSoon() {
		setTimeout(() => this.hud.garage.onGo?.(), MATCH.autostartDelayMs)
	}

	// ---------------------------------------------------------------- frame loop

	private readonly frame = (now: number) => {
		requestAnimationFrame(this.frame)
		// Frame cap: 60 fps in battle on any refresh rate; the garage (sound and HUD only; its hangar has a loop of its own) runs at a low rate
		const targetFps = this.match.phase === 'garage' ? RENDER.garageFps : RENDER.maxFps
		if (!this.pacer.shouldRender(now, targetFps)) return
		if (this.opts.debug) this.debugLog(now)
		// rAF stamps can trail performance.now(): never step backwards
		const raw = Math.max(0, Math.min(RENDER.maxRawFrame, (now - this.last) / 1000))
		const paused = this.paused
		const dt = paused ? 0 : Math.min(RENDER.maxStep, raw) * this.timeScale
		this.last = now
		this.time += dt
		// A paused frame or the garage draws nothing (see `render`) and says nothing about the GPU
		if (!paused && this.match.phase !== 'garage')
			this.resolution.update(raw, Math.min(targetFps, this.pacer.refreshRate))
		this.fps.count(raw)
		this.audio.setPaused(paused)

		if (!paused) this.updatePhase(dt)
		const inBattle = this.match.phase !== 'garage'
		this.controller.respawn = this.match.respawnTicket(this.player, this.tanks, this.map.terrain)
		if (inBattle) this.controller.update(this.player, this.tanks, this.match.phase, this.time, dt)
		if (inBattle && !paused) this.simulate(dt)
		this.render(dt, paused)
		this.input.endFrame()
	}

	/**
	 * The round stands still while the mouse is released (Esc, focus lost). Automated runs (`?autostart`) never get
	 * the pointer lock, so they are never paused.
	 */
	private get paused(): boolean {
		const { phase } = this.match
		return (phase === 'countdown' || phase === 'battle') && !this.input.locked && !this.opts.autostart
	}

	/** Round clock and the screens that go with each phase change. */
	private updatePhase(dt: number) {
		const { match, hud } = this
		const changed = match.update(dt, this.tanks)
		// A frontline: the tanks whose wait is over are back at their bases
		if (match.phase === 'battle') for (const t of match.returning) this.putBack(t)
		if (changed && match.phase === 'result') this.showResult()
		if (changed && match.phase === 'garage') {
			hud.showResult('')
			hud.showGarage(true)
			this.input.overlay = true
			this.input.unlock()
			if (this.opts.autostart) this.autostartSoon()
		}
		if (changed && match.phase === 'battle') hud.center('')
		if (this.opts.overviewTop && this.rig.mode !== 'arty' && match.phase !== 'garage') {
			this.rig.setMode('arty', this.player)
			this.rig.artyPoint.set(0, 0, 0)
			this.rig.distance = 520
		}
		if (match.phase === 'countdown') hud.center(countdownHtml(match, this.player))
	}

	/** A frontline: `t` returns to its base; a bot plans its battle anew from there, the player gets the camera back. */
	private putBack(t: Tank) {
		if (!this.match.respawn(t, this.tanks, this.map.terrain)) return
		const bot = this.bots.find((b) => b.tank === t)
		if (bot) this.brief(bot)
		else {
			this.controller.respawned(t)
			this.hud.playerBack(t)
			this.hud.log('Вы снова в бою', COLOR.good)
		}
	}

	/** A bot plans its battle from where it stands (round start, back at the base, the front has moved). */
	private brief(b: BotBrain, wait = 0) {
		const mates = this.teamBots[b.tank.team]
		b.plan(this.world, this.tactics[b.tank.team], mates.indexOf(b), mates.length, wait, this.time)
	}

	/** The battle is over: the result screen, the report for the garage and the next map. */
	private showResult() {
		const { match, hud } = this
		// The bots stop thinking now: let them roll to a halt instead of driving on blind for the whole result screen
		for (const b of this.bots) b.tank.throttle = b.tank.steer = 0
		const medals = match.outcome === 'left' ? [] : awardMedals(this.player, this.tanks, match)
		hud.showResult(resultHtml(match.winner, match.outcome, this.player, medals, scoreLine(match)))
		// Automated runs (`?autostart`) and changed rules (`?round`, `?speed`) leave the history alone
		if (!this.opts.unrecorded) this.records.add(this.player, match, medals, this.report.totals())
		hud.center('')
		hud.setReport(this.report.html())
		// The next map is built once the result screen is up, not in the frame that shows it
		afterPaint(() => match.phase === 'result' && (this.nextMap ??= generateMap(hud, this.request())))
	}

	/** «Завершить бой» (Leave the battle): the player's side loses and the result screen comes up at once. */
	private leave() {
		if (this.match.forfeit(this.player.team)) this.showResult()
	}

	/** One simulation step: bots, tanks, shells, spotting and effects (the round result keeps the world moving). */
	private simulate(dt: number) {
		const { tanks, world, shells } = this
		if (this.match.phase === 'battle') {
			for (const tac of this.tactics) tac.update(world, this.teamBots[tac.team], this.time, dt)
			for (const b of this.bots) b.update(dt, world, shells, this.time)
		}
		for (const t of tanks) t.update(dt, world)
		// Tanks standing at their own base take on shells; the player hears when the rack is full again
		const topUp = this.match.phase === 'battle' ? resupplyAll(tanks, this.map.terrain.bases, world.zones, dt) : null
		if (this.resupplying && !topUp && this.player.ammoShare >= 1) this.hud.log('Пополнение завершено', COLOR.good)
		this.resupplying = topUp
		for (const t of tanks) {
			const s = t.salvoTick(dt)
			if (s) shells.fire(t, s)
		}
		shells.update(dt, world)
		this.feedback.flushMissMarker()
		this.signals.watchCapture(this.player, this.world.zones)
		this.zoneMarkers.update(this.world.zones)
		this.spotting.update(dt, world, this.time)
		this.map.props.update(dt)
		// Visibility: enemies are drawn only while the team sees them, and so are their dust, exhaust and fire
		for (const t of tanks) t.view.group.visible = Spotting.visibleTo(this.player.team, t, this.time)
		for (const t of tanks) if (t.view.group.visible) emitTankFx(this.particles, t, dt)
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
		this.audio.rain(!garage && this.map.terrain.weather === 'rain' ? 0.1 : 0) // the garage is silent
		// The garage draws its own hangar: the battle scene is neither updated nor drawn behind it
		if (!garage) this.drawScene(dt, paused, camTarget)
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
			mode: rig.mode,
			freeLook: player.alive && this.controller.freeLook,
			artyBlocked: this.artyView.blocked,
			paused,
			canLeave: paused && this.match.phase === 'battle',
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
		this.artyView.update(rig.mode === 'arty' && player.alive, player, rig, world, this.shells)
		// The satellite view looks at the aim point, far from the tank: light and shadows belong there
		this.env.update(dt, rig.mode, rig.mode === 'arty' ? rig.artyPoint : focus)
		freezeShadows(this.renderer, paused)
		// Point sizes are in drawing-buffer pixels: scale by the render pixel ratio so particles keep their size
		const bufferHeight = window.innerHeight * this.renderer.getPixelRatio()
		this.particles.setScale(bufferHeight, rig.camera.fov)
		this.precip.setScale(bufferHeight, rig.camera.fov)
		this.precip.update(dt, rig.camera, rig.mode === 'arty')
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
			get bots() {
				return game.bots
			},
			get world() {
				return game.world
			},
			get tanks() {
				return game.tanks
			},
			setTimeScale: (k: number) => {
				game.timeScale = k
			},
		})
	}
}
