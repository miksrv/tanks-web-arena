import { AMBIENCE, birdsongShare, CAMERA, MATCH, RENDER } from '@game/config'
import { graphics } from '../settings'
import { ONLINE } from '@game/protocol'
import { BattleProfile, profiling } from '../render/profile'
import { FpsCounter, FramePacer } from '../render/framePacer'
import { freezeShadows, onPixelRatioChange } from '../render/renderer'
import { onViewport, viewport } from '../viewport'
import { playEngines } from './engineAudio'
import type { PlayerController } from './playerController'
import { sampleBattle } from './sampleBattle'
import { exposeOnWindow } from './testHooks'
import { GameRounds } from './gameRounds'

/** Owns the renderer, the systems and the round lifecycle (`GameSetup`, `GameRounds`); `start()` runs the frame loop. */
export class Game extends GameRounds {
	private readonly profile = profiling ? new BattleProfile(this.renderer) : null
	private last = performance.now()
	private readonly pacer = new FramePacer()
	/** The view last drawn while paused (empty while the battle runs). */
	private pausedView = ''
	private readonly fps = new FpsCounter()
	private debugAt = 0

	start() {
		if (this.opts.autostart) this.autostartSoon()
		this.hud.garage.onGo = () => this.go()
		this.hud.garage.onNet = () => void this.goOnline()
		this.lobby.onFree = () => setTimeout(() => void this.records.load(1), ONLINE.recordsAfter * 1000)
		this.records.onChange = () => this.hud.recordsChanged()
		// Signed in or out: the history to show is another player's
		this.hud.stats.account.onChange = () => this.records.playerChanged()
		this.loadMap()
		// `import.meta.env.DEV` first: the build leaves the made-up battle out
		if (import.meta.env.DEV && this.opts.debrief) this.hud.setBattle(sampleBattle(this.opts.debrief))
		this.hud.showGarage(true)
		this.input.overlay = true
		this.composeTeams()
		this.rig.yaw = this.player.yaw
		this.renderer.compile(this.env.scene, this.rig.camera) // every shader program now, not on the first battle frame
		// One frame behind the opaque garage puts the first map's buffers, textures and shadow map on the GPU, so
		// the first battle frame does not upload them all at once
		this.drawScene(0, false, this.controller.cameraTarget(this.player))
		this.exposeDebugHandles()
		onViewport((w, h) => {
			this.renderer.setSize(w, h, false) // the canvas itself fills the page (`.battle-view`)
			this.rig.resize(w, h)
		})
		// A battle is lost with its page: the browser asks before a reload, a closed tab or a link away from it.
		// Not in an automated run (`?autostart`), where nobody is there to answer
		window.addEventListener('beforeunload', (e) => {
			const { phase } = this.match
			if ((phase === 'countdown' || phase === 'battle') && !this.opts.autostart) {
				e.preventDefault()
				e.returnValue = '' // what older Safari and Chrome ask by
			}
		})
		onPixelRatioChange(() => this.resolution.setMax(Math.min(window.devicePixelRatio, graphics.maxScale)))
		requestAnimationFrame(this.frame)
	}

	// ---------------------------------------------------------------- frame loop

	private readonly frame = (now: number) => {
		requestAnimationFrame(this.frame)
		// Frame cap: 60 fps in battle on any refresh rate; the garage (sound and HUD only; its scene has a loop of its own) runs at a low rate
		const targetFps = this.match.phase === 'garage' ? RENDER.garageFps : RENDER.maxFps
		if (!this.pacer.shouldRender(now, targetFps)) return
		this.profile?.begin()
		const interval = now - this.last
		if (this.opts.debug) this.debugLog(now)
		// rAF stamps can trail performance.now(): never step backwards
		const raw = Math.max(0, Math.min(RENDER.maxRawFrame, (now - this.last) / 1000))
		const paused = this.paused
		// An online battle runs on the server's clock: no pause and no test speed
		const dt = paused ? 0 : Math.min(RENDER.maxStep, raw) * (this.online ? 1 : this.timeScale)
		this.last = now
		this.sim.time += dt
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
		if (inBattle) this.controller.update(this.player, this.tanks, this.match.phase, this.time, dt, this.map.terrain)
		this.particles.setDetail(this.rig.camera.position, this.resolution.detail)
		if (this.online) this.stepOnline(dt, this.online)
		else if (inBattle && !paused) this.simulate(dt)
		this.render(dt, paused)
		this.input.endFrame()
		if (!paused && this.match.phase !== 'garage')
			this.profile?.end(interval, this.particles.count, this.online?.ping ?? null)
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

	/** What the picture of a paused frame depends on: the camera and the drawing buffer. */
	private viewKey(): string {
		const { width, height } = this.renderer.domElement
		return `${width}x${height} ${this.rig.camera.matrixWorld.elements.join(',')} ${this.rig.camera.fov}`
	}

	/** The music and the sounds of the field and the weather (the garage is silent but for its music). */
	private ambientSound(garage: boolean) {
		const counting = this.match.phase === 'countdown' && !this.online?.room
		this.audio.music(garage && !this.fade.busy, counting ? this.match.timer : null)
		const { weather, season } = this.map.terrain
		this.audio.rain(!garage && weather === 'rain' ? 0.1 : 0)
		this.audio.wind(garage ? 0 : AMBIENCE.wind.level * (AMBIENCE.wind.weather[weather] ?? 0.5))
		this.audio.winter(!garage && season === 'winter')
		this.audio.birds(garage ? 0 : birdsongShare(season, weather))
	}

	private render(dt: number, paused: boolean) {
		const { rig, player, world } = this
		const camTarget = this.controller.cameraTarget(player)
		this.audio.listen(camTarget.pos.x, camTarget.pos.z, rig.yaw)
		const garage = this.match.phase === 'garage'
		playEngines(this.audio, garage, player, this.tanks)
		this.ambientSound(garage)
		// The garage draws its own scene: the battle scene is neither updated nor drawn behind it
		if (!garage) this.drawScene(dt, paused, camTarget)
		const fighting = this.match.phase === 'countdown' || this.match.phase === 'battle'
		// The controls are the player's once the count is over and the camera is down at the tank
		const armed = this.match.phase === 'battle' && !this.rig.flying
		const prelude = (fighting && !armed) || !!this.online?.room
		this.touch?.update({ active: fighting && !prelude && !this.hud.covered, alive: player.alive })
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
			ended: this.match.phase === 'result',
			// The reticle comes with the controls: once the count is over, not while it runs
			// …and not while the camera glides down to a tank that came back
			armed: armed && !this.rig.gliding,
			prelude,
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
		// The satellite view looks at the aim point, far from the tank, and the map of places to come back on at its
		// middle: light and shadows belong there
		// …and a glide down from high over the field keeps the far fog until it is low again
		const cam = rig.camera.position
		const high = rig.gliding && cam.y - world.terrain.height(cam.x, cam.z) > CAMERA.overview.highFog
		const overhead = rig.mode === 'arty' || rig.mode === 'overview' || high
		const at = rig.mode === 'arty' ? rig.artyPoint : rig.mode === 'overview' ? rig.overview.at : focus
		this.env.update(dt, overhead, at)
		freezeShadows(this.renderer, paused)
		// Point sizes are in drawing-buffer pixels: scale by the render pixel ratio so particles keep their size
		const bufferHeight = viewport.h * this.renderer.getPixelRatio()
		this.particles.setScale(bufferHeight, rig.camera.fov)
		this.precip.setScale(bufferHeight, rig.camera.fov)
		this.precip.update(dt, rig.camera, overhead)
		for (const f of this.foliage) f.update(performance.now() / 1000, rig.camera, this.resolution.detail)
		// A paused battle stands still: the picture is drawn again only when the view changes (a shake settling, a
		// resize, another render scale)
		const view = paused ? this.viewKey() : ''
		if (!paused || view !== this.pausedView) {
			const profile = paused || this.match.phase === 'garage' ? null : this.profile
			const timed = profile?.draw()
			this.renderer.render(this.env.scene, rig.camera)
			profile?.endDraw(!!timed)
		}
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
				return game.sim.bots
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
