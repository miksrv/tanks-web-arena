import { CAMERA, HUD, MATCH } from '@game/config'
import { emitTankFx, mapDust } from '../fx/tankFx'
import type { Link } from '../net/link'
import { ONLINE, type ServerMsg } from '@game/protocol'
import { OnlineSession } from '../net/session'
import { resupplyAll } from '@game/tank/ammo'
import { battleFacts } from '@game/match/facts'
import { awardMedals, careerEarned } from '@game/match/medals'
import { experienceOf } from '@game/match/rank'
import { backText, COLOR, countdownHtml, joinedHtml, resultHtml, roomBriefHtml } from './messages'
import { summarize } from './battleSummary'
import { careerTotals } from '../records'
import { t } from '../i18n'
import { tankName, vehicleName } from '../i18n/names'
import { Spotting } from '@game/match/spotting'
import { afterPaint, disposeMap, generateMap } from './world'
import { GameSetup } from './gameSetup'

/** A round in play: the local step and the online one, phase changes, the result and leaving the battle. */
export abstract class GameRounds extends GameSetup {
	// ---------------------------------------------------------------- the ranked server

	/** «Сетевая игра» (Network game): start a battle on the server, or come into the one running there. */
	protected async goOnline() {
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
		try {
			this.startOnline(link)
			for (const m of early) link.onMessage?.(m)
			if (lostEarly) link.onLost?.()
		} catch (err) {
			link.close()
			this.failedStart(err)
			return
		} finally {
			this.fade.in()
		}
		// In the room before the battle the mouse stays free for «Готов» (Ready)
		if (!link.welcome.snap.room) this.input.lock()
	}

	/** The server has let the player in: its map is built here from the seed, its vehicles are put on it. */
	private startOnline(link: Link) {
		this.clearRound()
		const { seed, ...spec } = link.welcome.map
		if (this.nextMap) disposeMap(this.nextMap)
		this.nextMap = null // gone, even if the new one cannot be built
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
	protected stepOnline(dt: number, session: OnlineSession) {
		const { match, hud } = this
		const was = match.phase
		session.update(dt, this.time, {
			match,
			shells: this.shells,
			world: this.world,
			seatChanged: (tank) =>
				hud.log(
					tank.human
						? t('battle.online.joined', { name: tankName(tank.name), vehicle: vehicleName(tank.def) })
						: t('battle.online.botTookOver', { vehicle: vehicleName(tank.def) }),
					COLOR.warn,
				),
			swap: (old, fresh) => {
				this.env.scene.remove(old.view.group)
				old.dispose()
				this.env.scene.add(fresh.view.group)
			},
			back: (t) => {
				this.player = t
				this.playerBack(t)
			},
			signal: (ev) => this.signals.receive(ev, this.tanks, this.world.zones, this.time),
		})
		this.signals.age(this.time)
		hud.room.update(session.room, this.tanks, session.you, () => {
			const perSide = this.tanks.filter((tank) => tank.team === this.player.team).length
			return roomBriefHtml(match, this.map.terrain, this.player, perSide)
		})
		hud.setPing(session.ping)
		if (session.room && this.input.justPressed('Enter')) hud.room.onReady?.() // as the button: ready, and the mouse locked
		const { room } = session
		// The room's panel tells what the battle is: no card behind it
		if (room || (was === 'countdown' && match.phase === 'battle')) hud.center('')
		else if (match.phase === 'countdown') hud.center(countdownHtml(match, this.map.terrain, this.player))
		// The flight over the field once the server's count is on (not in the room, not when joining a battle under way)
		if (this.introPending && !room && match.phase !== 'countdown') {
			this.introPending = match.phase !== 'battle'
			// Joined a battle under way: no flight, the camera comes down to the tank
			if (!this.introPending) this.rig.intro(0)
		} else if (this.introPending && !room) {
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
		this.hud.room.update(null, [], -1, () => '')
		this.hud.setPing(null)
		// Shells still in flight were the server's: here they would start hitting things on their own
		this.shells.list.length = 0
		this.tracers.clear()
		this.shells.passive = false
		this.controller.remote = null
		// The server reports the battle to the hosting itself: the totals there change a moment later
		setTimeout(() => void this.records.load(), ONLINE.recordsAfter * 1000)
	}

	/** Round clock and the screens that go with each phase change. */
	protected updatePhase(dt: number) {
		const { match, hud } = this
		const changed = match.update(dt, this.tanks, this.map.terrain)
		// A mode with returns: the tanks whose wait is over are back
		if (match.phase === 'battle') for (const t of match.returning) this.putBack(t)
		if (changed && match.phase === 'result') this.showResult()
		// Enter over the field after the battle: straight to its summary (the camera's rise is not waited for)
		if (!changed && match.phase === 'result' && this.input.justPressed('Enter')) match.timer = 0
		if (match.phase === 'result') this.countBack(match.timer)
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

	/** The last seconds of the result over the field, counted down under it (written only when the number changes). */
	private countBack(timer: number) {
		const el = document.querySelector<HTMLElement>('#result .back')
		if (!el) return
		const text = timer <= MATCH.resultCountdown ? backText(Math.max(1, Math.ceil(timer))) : ''
		if (el.textContent !== text) el.textContent = text
	}

	protected failedStart(err: unknown) {
		console.error('the round could not start:', err)
		if (this.online) this.endOnline()
		this.match.phase = 'garage'
		this.toGarage()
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

	/** The battle is over: the result screen, the report for the garage and the next map. */
	private showResult(online = false) {
		const { match, hud } = this
		// The bots stop thinking now: let them roll to a halt instead of driving on blind for the whole result screen
		for (const b of this.bots) b.tank.throttle = b.tank.steer = 0
		const medals = match.outcome === 'left' ? [] : awardMedals(this.player, this.tanks, match)
		hud.showResult(resultHtml(match.winner, match.outcome, this.player))
		this.rig.outro(this.player)
		// Automated runs (`?autostart`) and changed rules (`?round`, `?speed`) leave the history alone; so does an
		// online battle: its statistics are the server's to keep (docs/online.md)
		// [no-air] begin
		const kept = this.records.all[this.player.def.id]
		// [no-air] end
		// [air] const kept = this.records.all[this.player.homeDef.id]
		const before = this.opts.unrecorded || !kept ? null : structuredClone(kept)
		const xpBefore = this.opts.unrecorded ? null : experienceOf(Object.values(this.records.all))
		// The medals of a career: the totals as they stand, before this battle is added to them
		const facts = battleFacts(this.player, this.tanks, match, this.report.totals(), medals)
		const fought = { ...facts, battles: 1, wins: facts.result === 1 ? 1 : 0 }
		const career = this.opts.unrecorded ? [] : careerEarned(careerTotals(Object.values(this.records.all)), fought)
		if (!this.opts.unrecorded && !online)
			void this.records.finish(this.player, this.tanks, match, medals, this.report.totals())
		hud.center('')
		const terrain = this.map.terrain
		hud.setBattle(
			summarize(
				this.player,
				this.tanks,
				match,
				terrain,
				medals,
				career,
				this.report,
				before,
				xpBefore,
				online,
				hud.garage.tuning.standing(this.player.def.id).level,
			),
		)
		// The next map is built once the camera has risen over the field: building it stops the picture for a moment
		setTimeout(
			() => afterPaint(() => match.phase === 'result' && (this.nextMap ??= generateMap(hud, this.request()))),
			(CAMERA.outro.duration + 0.5) * 1000,
		)
	}

	/** «Завершить бой» (Leave the battle): the player's side loses and the result screen comes up at once. */
	protected leave() {
		// Online the battle goes on without the player (a bot takes the vehicle): straight back to the garage
		if (this.online) {
			this.endOnline()
			this.match.phase = 'garage'
			this.toGarage()
		} else if (this.match.forfeit(this.player.team)) this.showResult()
	}

	/** One simulation step: bots, tanks, shells, spotting and effects (the round result keeps the world moving). */
	protected simulate(dt: number) {
		const { tanks, world, shells } = this
		if (this.match.phase === 'battle') {
			for (const tac of this.tactics) tac.update(world, this.teamBots[tac.team], this.time, dt)
			for (const b of this.bots) b.update(dt, world, shells, this.time)
			this.signals.update(world, this.tactics, this.teamBots, this.time)
		} else this.signals.age(this.time) // the marks still go on the result screen
		for (const t of tanks) t.update(dt, world)
		// Tanks at a supply station of their side take on shells and are repaired; the player hears when it is done
		const topUp = this.match.phase === 'battle' ? resupplyAll(world.tanks, world.stations, dt) : null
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

	/** The part of a step that is only for the eye: markers, falling trees, who is in sight, smoke and dust. */
	private drawStep(dt: number) {
		this.tracers.update(dt, this.shells.list)
		this.zoneMarkers.update(this.world.zones)
		this.stationMarkers.update(dt)
		this.map.props.update(dt)
		this.map.buildings.update(dt)
		this.map.works.update(this.world.tanks)
		this.birds.pass(this.world.tanks, this.rig.camera.position)
		this.birds.update(dt)
		// Heard where the rest of the sound is (`Audio.listen`): at the tank, not at an artillery view's camera
		const ear = this.controller.cameraTarget(this.player).pos
		this.ambience.update(dt, ear, this.map.terrain, this.tanks, this.shells.list)
		this.incoming.update(this.shells.list, ear, (x, z) => this.map.terrain.height(x, z))
		// Visibility: enemies are drawn only while the team sees them, and so are their dust, exhaust and fire
		// [no-air] begin
		for (const t of this.tanks) t.view.group.visible = Spotting.visibleTo(this.player.team, t, this.time)
		// [no-air] end
		// [air] for (const t of this.tanks)
		// [air] t.view.group.visible = !t.crashed && Spotting.visibleTo(this.player.team, t, this.time)
		const { terrain } = this.map
		const dust = mapDust(terrain)
		for (const t of this.tanks) if (t.view.group.visible) emitTankFx(this.particles, t, dt, terrain, dust)
		this.trackMarks?.update(dt, this.tanks, terrain)
		this.particles.update(dt)
	}
}
