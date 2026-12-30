import type * as THREE from 'three'
import type { CameraRig, CamMode } from '../camera'
import { HUD } from '@game/config'
import type { BattleSummary } from '../app/battleSummary'
import type { Records } from '../records'
import type { Resupply } from '@game/tank/ammo'
import type { Tank, WorldRefs } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import { ControlsHelp } from './controlsHelp'
import { wireFullscreenButton } from '../fullscreen'
import { wireInstallButton } from '../pwa/install'
import { $, setClass, setHtml, setText, show } from './dom'
import { t } from '../i18n'
import { askConfirm } from './confirm'
import { Garage } from './garage'
import { RoomPanel } from './room'
import { Minimap, bakeMinimap } from './minimap'
import { Modal } from './modal'
import { SpawnMap } from './spawnMap'
import { Notifications } from './notifications'
import { Reticle } from './reticle'
import { Ribbons } from './ribbons'
import { ScoreFeed } from './scoreFeed'
import { Scoreboard } from './scoreboard'
import { RadialMenu } from './radialMenu'
import { current, leave, navigate, onRoute, type Route } from '../router'
import { StatsPage } from './statsPage'
import { Debrief } from './debrief'
import { StatusPanel } from './statusPanel'
import type { HitZone } from './tankSchema'
import { SignalMarks } from './signalMarks'
import { TankLabels } from './tankLabels'
import { TopBar, type FrontScore } from './topBar'

export interface HudStats {
	fps: number
	calls: number
	shells: number
	particles: number
	scale: number
}

/** Everything the HUD reads in one frame. */
export interface HudFrame {
	dt: number
	time: number
	player: Tank
	tanks: Tank[]
	rig: CameraRig
	world: WorldRefs
	roundLeft: number
	showScores: boolean
	locked: boolean
	/** The battle is over, its result shown: nothing to start or resume (no «Коснитесь экрана» (Tap the screen) under it). */
	ended: boolean
	/**
	 * The gun can fire: the reticle and the gun's circle are drawn (only in the battle: not during the count before it,
	 * nor once it is over, nor while the camera flies in).
	 */
	armed: boolean
	/**
	 * Before the player has the controls (the room, the count, the camera's flight down to the tank): no HUD but the
	 * card in the middle and the dialogs; it comes in once control is handed over.
	 */
	prelude: boolean
	mode: CamMode
	/** The gun is held while the player looks around. */
	freeLook: boolean
	/** The battle is paused (the mouse was released). */
	paused: boolean
	/** The pause shows the «Завершить бой» (Leave the battle) button. */
	canLeave: boolean
	/** The player's tank is taking on shells at its base. */
	resupplying: Resupply
	/** A mode with returns: each side's reserves and what they started with; null in a skirmish. */
	front: FrontScore | null
	/** Artillery view: the planned arc is blocked short of the aim point. */
	artyBlocked: boolean
	stats: HudStats
}

/** The DOM overlay: garage, panels, reticle, minimap, labels and messages. */
export class Hud {
	readonly garage = new Garage()
	/** Team signals on a hold-to-open wheel (Q). */
	readonly radial = new RadialMenu()
	private readonly help: ControlsHelp
	/** «Статистика» (Statistics): the battle history and a registered player's account, a page over the garage. */
	readonly stats = new StatsPage()
	private readonly status = new StatusPanel()
	private readonly reticle = new Reticle()
	private readonly minimap = new Minimap($('minimap') as HTMLCanvasElement)
	private readonly notifications = new Notifications()
	/** The player's side's signal marks (set by the game for each battle). */
	readonly signalMarks = new SignalMarks()
	private readonly labels = new TankLabels(this.signalMarks)
	private readonly scoreboard = new Scoreboard()
	private readonly ribbons = new Ribbons()
	private readonly scoreFeed = new ScoreFeed((text, color) => this.log(text, color))
	private readonly top = new TopBar()
	/** The room before a network battle. */
	readonly room = new RoomPanel()
	/** A mode with a choice of where to come back: the places over the camera's view high above the field. */
	readonly spawnMap = new SpawnMap()
	showFps = false
	private sixthTimer = 0
	/** The HUD is held back before the battle (`HudFrame.prelude`). */
	private prelude = false
	private centerTimer = 0
	private centerLater = ''
	/** The player has agreed to leave the battle (`askLeave`). */
	onLeave: (() => void) | null = null
	/** The battle that has just ended: its summary is shown over the garage on the return to it (once). */
	private battle: BattleSummary | null = null
	/** The summary of the battle that has just ended, a screen of its own over the garage. */
	readonly debrief = new Debrief()
	/** The garage is on screen (pages over it follow the address only then). */
	private inGarage = false
	/** The vehicle the statistics page is about to open on. */
	private pageTank = ''
	/** …and whether it opens at that vehicle (asked for from the vehicle's record) or at its top. */
	private pageAtTank = false

	/**
	 * «Покинуть бой?» (Leave the battle?): leaving counts as a defeat, so it is never one key or one touch away. The
	 * pause screen's «Завершить бой» (Leave the battle) and the touch controls' own button both ask here first.
	 */
	askLeave() {
		askConfirm(t('hud.leave.title'), t('hud.leave.text'), t('hud.leave.yes'), () => this.onLeave?.())
	}

	/** `touch`: a tablet's controls (`client/src/touch.ts`), no mouse to capture. */
	constructor(private readonly touch = false) {
		this.help = new ControlsHelp(touch)
		wireFullscreenButton($('fullBtn'))
		wireInstallButton($('installBtn'), $('rotateInstallBtn'))
		$('leaveBtn').addEventListener('click', () => this.askLeave())
		$('pausePrefsBtn').onclick = () => this.garage.settings.open(true)
		this.garage.onStats = (id) => this.go(this.mine(), id, true)
		this.garage.registered = () => this.stats.account.registered
		$('accountBtn').onclick = () => {
			if (this.stats.account.registered) this.go(this.mine(), this.garage.tankId)
			else this.stats.account.openDialog()
		}
		this.stats.onBack = leave
		this.stats.onMine = () => this.go(this.mine())
		// An address the browser went to (Back, Forward): its page over the garage. In a battle there is none
		onRoute((route) => {
			if (this.inGarage) this.apply(route)
		})
		this.stats.onShow = (on) => {
			this.rest(on, this.debrief.isOpen)
			// The page keeps the garage's top bar over it
			$('garage').classList.toggle('paged', on)
		}
		this.debrief.onShow = (on) => this.rest(this.stats.isOpen, on)
		$('soundBtn').onclick = () => this.onSound?.()
	}

	/**
	 * The garage under a page (`page`) or a battle's summary rests: nothing is drawn, and its buttons answer to
	 * neither the mouse nor the keys. The page keeps the top bar; the summary covers that too, and the page.
	 */
	private rest(page: boolean, summary: boolean) {
		this.garage.covered = page || summary
		for (const el of [$('garageLeft'), $('garageGo')]) el.inert = page || summary
		$('garageBar').inert = $('statsPage').inert = summary
	}

	/** The garage's speaker was clicked (the same switch as M). */
	onSound: (() => void) | null = null

	/** The garage's speaker shows the sound switch. */
	setSound(on: boolean) {
		const b = $('soundBtn')
		b.classList.toggle('off', !on)
		b.setAttribute('aria-pressed', String(on))
		b.title = on ? t('hud.sound.off') : t('hud.sound.on')
	}

	// ---------------------------------------------------------------- overlays
	/** The room before a network battle or a dialog is over the battle. */
	get covered(): boolean {
		return this.room.isOpen || Modal.anyOpen()
	}

	/**
	 * Back in the garage after a battle, its summary over it (once, without an address of its own). The first time
	 * (the game has loaded), the page of the address the game was opened at, if it names one. A battle has the
	 * garage's address.
	 */
	showGarage(on: boolean) {
		this.inGarage = on
		Modal.closeAll()
		if (!on) {
			this.stats.close()
			this.debrief.hide()
			if (current().page !== 'garage') navigate({ page: 'garage' }, true)
		}
		this.garage.show(on)
		if (!on) return
		// Back or Forward pressed during the battle may have left a page's address: a battle comes back to the garage
		if (this.battle && current().page !== 'garage') navigate({ page: 'garage' }, true)
		this.apply(current())
		if (this.battle) this.debrief.show(this.battle)
		this.battle = null
	}

	/** The player's own statistics: a registered player's page, a guest's statistics (without an address). */
	private mine(): Route {
		const account = this.stats.account.account
		return account ? { page: 'player', name: account.name } : { page: 'stats' }
	}

	/** Open one of the game's pages: its address, then the page. */
	private go(route: Route, tankId = '', atTank = false) {
		this.pageTank = tankId
		this.pageAtTank = atTank
		navigate(route)
	}

	/** Show the page of `route` over the garage (none for the garage itself). */
	private apply(route: Route) {
		if (route.page === 'garage') this.stats.close()
		else this.stats.open(route, this.pageTank || this.garage.tankId, this.pageAtTank)
		this.pageTank = ''
		this.pageAtTank = false
	}
	showResult(html: string) {
		this.overlay('result', html)
	}
	/** The player's battle history, updated in place: the garage cards and the statistics page read it. */
	setRecords(records: Records) {
		this.garage.records = this.stats.records = records
	}
	/** The battle history was loaded or changed. */
	recordsChanged() {
		this.garage.refreshRecord()
		this.stats.refresh()
	}

	/** The battle that has just ended: its summary is shown on the return to the garage. */
	setBattle(summary: BattleSummary) {
		this.battle = summary
	}
	/** Big message in the middle. With `later` it is replaced by that slim line after `HUD.messages.centerBigTime`. */
	center(html: string, later = '', slim = false) {
		this.overlay('center', html)
		$('center').classList.toggle('slim', slim) // no change, no write: a spectator's line is set every frame
		this.centerLater = later
		this.centerTimer = later ? HUD.messages.centerBigTime : 0
	}
	/** Big message in the middle for `seconds`, then nothing. */
	flash(html: string, seconds: number) {
		this.center(html)
		this.centerTimer = seconds
	}
	/** One slim line low on the screen, in place of the big message. */
	centerSlim(html: string) {
		this.center(html, '', true)
	}
	toggleHelp() {
		this.help.toggle()
	}
	private overlay(id: string, html: string) {
		const el = $(id)
		show(el, !!html)
		setHtml(el, html)
	}

	// ---------------------------------------------------------------- minimap
	/** Paint the minimap backdrop for a terrain; install it with `setMap`. */
	bakeMap(terrain: Terrain): HTMLCanvasElement {
		return bakeMinimap(terrain)
	}
	setMap(c: HTMLCanvasElement) {
		this.minimap.setBackdrop(c)
		this.room.map.setBackdrop(c)
	}

	// ---------------------------------------------------------------- messages
	popup(text: string, pos: THREE.Vector3, color: string) {
		this.notifications.popup(text, pos, color)
	}
	announce(html: string) {
		this.notifications.announce(html)
	}
	log(text: string, color?: string) {
		this.notifications.log(text, color)
	}
	hitFrom(angleFromCamera: number) {
		this.notifications.hitFrom(angleFromCamera)
	}
	/** The side of the player's hull a hit came from (rad from the nose, + = to the left). */
	hitSide(angleFromHull: number) {
		this.status.hitSide(angleFromHull)
	}
	/** The part of the player's vehicle a shell struck, lit on its diagram. */
	hitZone(zone: HitZone) {
		this.status.hitZone(zone)
	}
	/** A team signal's ping on the minimap. */
	ping(x: number, z: number, color: string) {
		this.minimap.ping(x, z, color)
	}
	/** Light the "you are spotted" lamp. */
	sixthSense() {
		this.sixthTimer = HUD.messages.sixthSenseTime
	}

	// ---------------------------------------------------------------- per frame
	update(f: HudFrame) {
		if (f.prelude !== this.prelude) $('hud').classList.toggle('prelude', (this.prelude = f.prelude))
		this.status.update(f.dt, f.player, f.resupplying, restockWhere(f.world, f.player.team))
		this.top.update(f.tanks, f.roundLeft, f.front, f.world.zones)
		this.ribbons.update(f.dt, f.player)
		this.scoreFeed.update(f.dt, f.player)
		this.reticle.update(f.dt, f.player, f.rig, f.world, f.locked && f.armed, f.mode, f.artyBlocked)
		show($('freeLook'), f.freeLook)
		if (this.centerTimer > 0 && (this.centerTimer -= f.dt) <= 0) {
			this.overlay('center', this.centerLater)
			$('center').classList.add('slim')
		}
		this.sixthTimer = f.player.alive ? Math.max(0, this.sixthTimer - f.dt) : 0
		show($('sixth'), this.sixthTimer > 0)
		// In the room the mouse is free for its buttons: nothing asks for it
		const askForLock = !f.locked && !f.ended && !this.garage.isOpen && !this.room.isOpen
		show($('hint'), askForLock)
		if (askForLock)
			setHtml(
				$('hint'),
				f.paused
					? `<b>${t('hud.hint.pause')}</b>${this.touch ? t('hud.hint.resumeTouch') : t('hud.hint.resumeMouse')}`
					: this.touch
						? t('hud.hint.startTouch')
						: t('hud.hint.startMouse'),
			)
		show($('dim'), askForLock && f.paused)
		show($('leaveBtn'), askForLock && f.canLeave)
		show($('pausePrefsBtn'), askForLock && (f.paused || f.canLeave))
		this.labels.update(f.player, f.tanks, f.rig.camera, f.time)
		this.signalMarks.update(f.player, f.rig.camera, f.world.terrain)
		this.notifications.update(f.dt, f.rig.camera)
		this.spawnMap.draw(f.rig.camera, f.world.terrain)
		this.minimap.update(f.dt, f.player, f.tanks, f.world.zones, f.time, f.world.terrain.crossings)
		if (this.room.isOpen)
			this.room.map.update(f.dt, f.player, f.tanks, f.world.zones, f.time, f.world.terrain.crossings)
		this.scoreboard.update(f.dt, f.showScores, f.tanks, f.player)
		this.updateFps(f.stats)
	}

	/** An online battle's ping, ms (null: none, or not known yet: the corner is empty). */
	setPing(ms: number | null) {
		const el = $('ping')
		show(el, ms !== null)
		if (ms === null) return
		setText(el, t('hud.ping', { ms: Math.round(ms) }))
		setClass(el, ms > HUD.ping.poor ? 'poor' : ms > HUD.ping.fair ? 'fair' : '')
	}

	private updateFps(s: HudStats) {
		const el = $('fps')
		show(el, this.showFps)
		if (!this.showFps) return
		const parts = [`${s.fps} fps`, `${s.calls} draw`, t('hud.fps.scale', { v: s.scale.toFixed(3) })]
		setText(
			el,
			[...parts, t('hud.fps.shells', { n: s.shells }), t('hud.fps.particles', { n: s.particles })].join(' · '),
		)
	}

	/** A mode with returns: the player's tank is back, whole: the panel forgets the old damage. */
	playerBack(player: Tank) {
		this.sixthTimer = 0
		this.status.reset(player.hits)
	}

	reset() {
		this.sixthTimer = 0
		this.labels.reset()
		this.signalMarks.reset()
		this.status.reset()
		this.ribbons.reset()
		this.scoreFeed.reset()
		this.top.reset()
	}
}

/**
 * Where the player's side takes on shells now, for the low-ammo line: at its supply stations (one being rebuilt
 * counts), or nowhere (an Assault's attack, an Encounter before its point is taken).
 */
function restockWhere(w: WorldRefs, team: 0 | 1): boolean {
	const st = w.stations
	return !!st?.list.some((s) => s.up && st.owner(s) === team)
}
