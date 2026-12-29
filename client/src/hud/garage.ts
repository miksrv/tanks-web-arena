import { HUD, RENDER, TANKS, tanksOf, DEFAULT_TANK, type GraphicsId, type Nation, type TankDef } from '@game/config'
import { saveSettings, settings } from '../settings'
import type { Records } from '../records'
import type { MapChoice } from '@game/world/choice'
import type { Mismatch, ServerStatus } from '@game/protocol'
import { sightTop } from '@game/tank/sight'
import { FramePacer } from '../render/framePacer'
import { cap, clock, lang, LANGS, num, setLang, t } from '../i18n'
import { modeName, roleName, vehicleName } from '../i18n/names'
import { MAP_ITEMS, GRAPHICS_ITEMS, MODE_ITEMS, WEATHER_ITEMS } from './battleChoices'
import { ChoiceDialog } from './choiceDialog'
import { loadChoice, loadTank, saveChoice, saveTank } from './garageStore'
import { $, show } from './dom'
import { Modal } from './modal'
import { recordBadge } from './careerStats'
import { TitleScene } from './titleScene'
import { Tuning } from './tuning'
import { loadXp, saveXp } from './tuningStore'
import { portraitOf } from './portraits'
import { LOCK_ICON, lockLine, showLevel } from './vehicleLevel'
import { isOpen as vehicleOpen } from '@game/match/progress'
import { standingAt } from '@game/match/rank'

/** How long a closed vehicle's card lies turned over, ms. */
const GARAGE_FLIP_MS = 5000

/**
 * The selected vehicle's numbers as bars: [label, value, the value of a full bar, the number shown]. The last is the
 * gun sight at its strongest (a tank destroyer's last step), shown as «×3,8»; 0 for a vehicle with none, whose row
 * is hidden.
 */
function statRows(d: TankDef): [string, number, number, number][] {
	const max = HUD.garage.statMax
	const dmg = d.gun.dmg * (d.gun.salvo ?? 1)
	const sight = sightTop(d)
	return [
		[t('garage.stats.hp'), d.hp, max.hp, d.hp],
		[t('garage.stats.speed'), d.speed, max.speed, Math.round(d.speed * 3.6)],
		[t('garage.stats.pen'), d.gun.pen, max.pen, d.gun.pen],
		[t('garage.stats.dmg'), dmg, max.dmg, dmg],
		[t('garage.stats.armor'), d.armor.front, max.armor, d.armor.front],
		[t('garage.stats.sight'), sight, max.sight, sight],
	]
}

/** The row of the gun sight among `statRows`. */
const SIGHT_ROW = 5

/** How long a bar and its number take to reach a newly selected vehicle's value, s (the bar's transition in CSS too). */
const STAT_TWEEN = 0.35

/**
 * The main screen: the selected vehicle on a knoll over a battlefield at sunset (`TitleScene`), right of the middle. The
 * left column has the battle choices, the row of vehicles and the selected one's name, numbers and battle record;
 * the "to battle" button is alone at the top right.
 */
export class Garage {
	tankId = loadTank()
	/** The timer that turns a closed vehicle's card face up again. */
	private flipBack = 0
	nation: Nation = TANKS[this.tankId].nation
	/** Map and battle mode for the next battles. */
	readonly choice: MapChoice = loadChoice()
	onGo: (() => void) | null = null
	/** «Сетевая игра» (Network game) was clicked: a battle on the ranked server, a new one or the one running. */
	onNet: (() => void) | null = null
	/** The player's battle history; the vehicle's card shows its numbers only for a vehicle that has fought. */
	records: Records = {}
	/** The battle numbers of the vehicle were clicked. */
	onStats: ((tankId: string) => void) | null = null
	/** A page (the statistics) covers the garage: the scene is not drawn and the keys are not the garage's. */
	covered = false
	/** Is the player registered? Only then is a vehicle's build theirs to change (`Tuning`). */
	registered: () => boolean = () => false
	/** The vehicles' builds and the screen they are changed on. */
	readonly tuning = new Tuning({ xpOf: (id) => this.xpOf(id), registered: () => this.registered() })
	/**
	 * The vehicles' experience when the history was last read, kept in the browser: until the API has answered (and
	 * when it does not) the vehicles opened before stay open.
	 */
	/** The dev server's `?level=`: every vehicle has at least this much experience. */
	testXp = 0
	private xpKept = loadXp()
	private historyRead = false
	/** The ranked server's last known state (null: none, or out of reach). */
	private server: ServerStatus | null = null
	/** How long the server takes to answer, ms; null while unknown. */
	private ping: number | null = null
	/** The server speaks another version (its state is then unknown). */
	private mismatch: Mismatch | null = null
	/** The garage has just opened and nobody has said yet whether there is a server: the button spins. */
	private checking = true
	/** `performance.now()` until which the word on the network button stays (`serverNote`). */
	private noteUntil = 0
	private readonly scene = new TitleScene($('garageScene') as HTMLCanvasElement)
	private readonly picker = new ChoiceDialog()
	private readonly pacer = new FramePacer()
	private cards = new Map<string, HTMLElement>()
	/** The portraits drawn here from their models (vehicles without a picture), by vehicle id. */
	private drawn = new Map<string, HTMLCanvasElement>()
	/** Nation the cards were built for. */
	private builtFor: Nation | null = null
	/** The window the drawn portraits were last drawn for (`viewKey`). */
	private builtSize = ''
	private lastFrame = 0
	/** The frame request of the numbers counting to a newly selected vehicle's values. */
	private statTween = 0
	/** The numbers the bars show now, to count from. */
	private statShown: number[] = []
	private running = false

	constructor() {
		// A new player's garage opens on a vehicle of theirs, not on the usual one behind a padlock
		if (!this.opened(this.tankId)) this.tankId = this.home(this.nation)
		for (const n of this.nationTabs()) {
			n.onclick = () => {
				if (this.nation === n.dataset.n) return
				this.nation = n.dataset.n as Nation
				this.tankId = this.home(this.nation)
				saveTank(this.tankId)
				this.render()
			}
		}
		$('goBtn').onclick = () => this.go()
		$('netBtn').onclick = () => {
			// A key press reaches the button its style keeps the mouse off
			if (!this.checking && this.opened(this.tankId)) this.onNet?.()
		}
		$('pickLevel').onclick = () => this.tune()
		this.tuning.onChange = () => this.describe(this.def)
		this.tuning.onClose = () => {
			this.fit()
			this.render()
		}
		$('pickRec').onclick = $('tuneRec').onclick = () => this.onStats?.(this.tankId)
		$('copyYear').textContent = String(new Date().getFullYear())
		$('appVersion').textContent = __APP_VERSION__
		this.buildChoices()
		this.buildLang()
		this.buildGraphics()
		$('carPrev').onclick = () => this.step(-1)
		$('carNext').onclick = () => this.step(1)
		// A vertical wheel scrolls the row sideways
		$('tankList').addEventListener(
			'wheel',
			(e) => {
				if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
				e.preventDefault()
				$('tankList').scrollBy({ left: e.deltaY })
			},
			{ passive: false },
		)
		window.addEventListener('keydown', (e) => {
			// A dialog on top (controls, statistics, a picker) takes the keys
			if (!this.isOpen || this.covered || this.tuning.isOpen || Modal.anyOpen()) return
			if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.step(-1)
			else if (e.code === 'ArrowRight' || e.code === 'KeyD') this.step(1)
			// Enter on a focused button is that button's click, not «Локальная игра» (Local game)
			// (nor is Enter still held from the screen before: a battle's summary just left)
			else if (e.code === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) this.go()
		})
		// The scene follows the window at once; the drawn portraits (a render each) are redrawn once the size settles
		let resizeTimer = 0
		window.addEventListener('resize', () => {
			if (!this.isOpen) return
			this.fit()
			clearTimeout(resizeTimer)
			resizeTimer = window.setTimeout(() => this.isOpen && this.drawAll(), HUD.garage.resizeDelay * 1000)
		})
		// …and its own boxes: a phone's browser may say «resize» before the page has its new size (an installed game
		// starting, a phone turned on its side), which left the scene squeezed into the old one until the next resize
		const settled = new ResizeObserver(() => this.isOpen && this.fit())
		for (const id of ['garageScene', 'garageLeft', 'garageBar']) settled.observe($(id))
	}

	/** The selected vehicle as it goes into battle: with its build laid on it. */
	get def(): TankDef {
		return this.tuning.def(this.tankId)
	}

	/** A vehicle's experience: its summed battle scores. */
	private xpOf(id: string): number {
		const now = this.records[id]?.score ?? 0
		return Math.max(this.testXp, this.historyRead ? now : Math.max(now, this.xpKept[id] ?? 0))
	}

	/** Is the vehicle open to the player (`UNLOCKS`)? */
	private opened(id: string): boolean {
		const ids = new Set([...Object.keys(this.records), ...Object.keys(this.xpKept)])
		let xp = 0
		for (const v of ids) xp += this.xpOf(v)
		return vehicleOpen(id, (v) => this.xpOf(v), standingAt(xp).level)
	}

	/**
	 * The vehicle the garage opens a nation on: the usual one if the player has it, else their first medium tank, else
	 * the first vehicle they have.
	 */
	private home(nation: Nation): string {
		const mine = tanksOf(nation).filter((id) => this.opened(id))
		const usual = DEFAULT_TANK[nation]
		return mine.includes(usual) ? usual : (mine.find((id) => TANKS[id].role === 'medium') ?? mine[0] ?? usual)
	}

	/** «Локальная игра» (Local game), on a vehicle the player has. */
	private go() {
		if (this.opened(this.tankId)) this.onGo?.()
	}

	/** The selected vehicle's tuning in place of the garage's own panels. */
	private tune() {
		this.scene.sleep()
		this.tuning.open(this.tankId)
		this.fit()
		this.describe(this.def)
	}

	get isOpen() {
		return $('garage').style.display === 'block'
	}

	show(on: boolean) {
		show($('garage'), on)
		if (!on) this.scene.sleep()
		if (on) {
			// The window may have changed size while the battle ran: only then are the drawn portraits made again (each
			// is a whole vehicle built and drawn)
			if (this.drawn.size && viewKey() !== this.builtSize) this.builtFor = null
			this.fit()
			this.render()
		}
		if (on && !this.running) {
			this.running = true
			this.lastFrame = performance.now()
			requestAnimationFrame(this.frame)
		}
	}

	/** The «Время года» (Season), «Режим» (Mode) and «Погода» (Weather) buttons: each opens a dialog of cards and shows what is picked. */
	private buildChoices() {
		$('mapPick').onclick = () =>
			this.picker.open(t('garage.choices.season.title'), MAP_ITEMS, this.choice.season, (id) =>
				this.pick({ ...this.choice, season: id as MapChoice['season'] }),
			)
		$('modePick').onclick = () =>
			this.picker.open(t('garage.choices.mode.title'), MODE_ITEMS, this.choice.mode, (id) =>
				this.pick({ ...this.choice, mode: id as MapChoice['mode'] }),
			)
		$('weatherPick').onclick = () =>
			this.picker.open(t('garage.choices.weather.title'), WEATHER_ITEMS, this.choice.weather, (id) =>
				this.pick({ ...this.choice, weather: id as MapChoice['weather'] }),
			)
		this.pick(this.choice)
	}

	/**
	 * The language switch in the top bar: the other language's code; a click reloads the page in it (nothing is lost:
	 * the garage keeps no state of its own a reload would drop).
	 */
	private buildLang() {
		const other = LANGS.find((l) => l !== lang) ?? lang
		const btn = $('langBtn')
		btn.textContent = other.toUpperCase()
		btn.title = t('garage.lang.title')
		btn.setAttribute('aria-label', t('garage.lang.title'))
		btn.onclick = () => setLang(other)
	}

	/**
	 * The settings button (a gear) in the top bar. For now it holds one setting, the graphics: a dialog of the two ways
	 * to draw the picture; another one reloads the page.
	 */
	private buildGraphics() {
		$('gfxBtn').onclick = () =>
			this.picker.open(t('garage.choices.graphics.title'), GRAPHICS_ITEMS, settings.graphics, (id) => {
				// With the storage blocked nothing would be left of the choice after the reload
				if (id !== settings.graphics && saveSettings({ graphics: id as GraphicsId })) location.reload()
			})
	}

	private pick(c: MapChoice) {
		Object.assign(this.choice, c)
		saveChoice(this.choice)
		$('mapPickName').textContent = MAP_ITEMS.find((m) => m.id === c.season)?.name ?? ''
		$('modePickName').textContent = MODE_ITEMS.find((m) => m.id === c.mode)?.name ?? ''
		$('weatherPickName').textContent = WEATHER_ITEMS.find((m) => m.id === c.weather)?.name ?? ''
	}

	/**
	 * The ranked server's state on «Сетевая игра» (Network game), the button over «Локальная игра» (Local game, always
	 * a battle here in the browser): its second line says what a click will do. Out of reach, the button is disabled
	 * and the local game is the only way in.
	 */
	setServer(status: ServerStatus | null, ping: number | null = null, mismatch: Mismatch | null = null) {
		this.checking = false
		this.server = status
		this.ping = ping
		this.mismatch = mismatch
		this.renderServer()
	}

	/**
	 * A word on the network button in place of the server's state: connecting, or why it turned the player down (`hold`:
	 * kept long enough to be read, `HUD.garage.noteHold`, before the state takes its place again).
	 */
	serverNote(text: string, hold = false) {
		this.noteUntil = hold ? performance.now() + HUD.garage.noteHold * 1000 : 0
		$('netText').textContent = text
	}

	/** The battle history was read or has changed: the vehicles' experience with it, and what it opens. */
	refreshRecord() {
		this.historyRead = true
		this.xpKept = Object.fromEntries(Object.entries(this.records).map(([id, r]) => [id, r.score]))
		saveXp(this.xpKept)
		if (this.isOpen) this.render()
	}

	private renderServer() {
		const battle = this.server?.battle
		const team = this.nation === 'ussr' ? 0 : 1
		const btn = $('netBtn') as HTMLButtonElement
		btn.classList.toggle('checking', this.checking)
		if (this.checking) return
		btn.disabled = !this.server || (!!battle && !battle.free[team]) || !this.opened(this.tankId)
		// The dot: green, a click starts a battle or joins the gathering; amber, a battle is on (with or without room)
		btn.classList.toggle('free', !!this.server && (!battle || battle.waiting))
		btn.classList.toggle('busy', !!battle && !battle.waiting)
		if (performance.now() >= this.noteUntil) $('netText').textContent = this.serverLine()
	}

	/** The second line of the network button: the server's state, and its ping once it answers. */
	private serverLine(): string {
		const battle = this.server?.battle
		const team = this.nation === 'ussr' ? 0 : 1
		if (!this.server) return t(this.mismatch ? `garage.server.${this.mismatch}` : 'garage.server.down')
		const ping = this.ping === null ? '' : t('garage.server.ping', { ms: num(Math.round(this.ping)) })
		if (!battle) return t('garage.server.free', { ping })
		if (!battle.free[team]) return t('garage.server.full', { ping })
		const people = num(battle.humans[0] + battle.humans[1])
		const mode = cap(modeName(battle.mode))
		if (battle.waiting) return t('garage.server.gathering', { mode, people, ping })
		return t('garage.server.running', { mode, people, left: clock(battle.roundLeft), ping })
	}

	private nationTabs(): HTMLElement[] {
		return Array.from($('garage').querySelectorAll<HTMLElement>('.nation'))
	}

	/** Move the selection by `dir` cards along the row. */
	private step(dir: number) {
		// Only the vehicles the player has: a closed one is passed over
		const ids = tanksOf(this.nation).filter((id) => id === this.tankId || this.opened(id))
		const i = Math.max(0, Math.min(ids.length - 1, ids.indexOf(this.tankId) + dir))
		this.select(ids[i])
	}

	/** A vehicle not opened yet cannot be chosen: its card turns over and says what opens it. */
	private select(id: string) {
		const open = this.opened(id)
		this.flip(open ? null : id)
		if (id === this.tankId || !open) return
		this.tankId = id
		saveTank(id)
		this.render()
	}

	private render() {
		for (const n of this.nationTabs()) n.classList.toggle('on', n.dataset.n === this.nation)
		this.scene.setNation(this.nation)
		this.scene.setTank(TANKS[this.tankId])
		if (this.builtFor !== this.nation) this.build()
		for (const [id, el] of this.cards) {
			el.classList.toggle('on', id === this.tankId)
			const open = this.opened(id)
			el.classList.toggle('locked', !open)
			if (open) el.classList.remove('flip')
			el.querySelector('.back')?.replaceChildren(open ? '' : lockLine(id))
			// The corner of a card: the padlock, or the level of a vehicle the player has
			const level = num(this.tuning.standing(id).level)
			el.querySelector('.lvl')?.replaceChildren(level)
		}
		;($('goBtn') as HTMLButtonElement).disabled = !this.opened(this.tankId)
		this.renderServer() // the side to join follows the nation, and the vehicle must be the player's
		const ids = tanksOf(this.nation)
		const i = ids.indexOf(this.tankId)
		;($('carPrev') as HTMLButtonElement).disabled = i <= 0
		;($('carNext') as HTMLButtonElement).disabled = i >= ids.length - 1
		$('pickPlace').textContent = `${i + 1} / ${ids.length}`
		// Within the row only: `scrollIntoView` would also scroll the page
		const card = this.cards.get(this.tankId)
		const list = $('tankList')
		if (card)
			list.scrollTo({ left: card.offsetLeft - (list.clientWidth - card.offsetWidth) / 2, behavior: 'smooth' })
		this.describe(this.def)
	}

	/** The selected vehicle's name, class, numbers (with its build), battle record and level, or what opens it. */
	private describe(def: TankDef) {
		$('pickName').textContent = vehicleName(def)
		$('pickRole').textContent = roleName(def.role)
		this.showStats(def)
		const record = this.records[def.id]
		for (const id of ['pickRec', 'tuneRec']) show($(id), !!record, 'flex')
		if (record) $('pickRec').innerHTML = $('tuneRec').innerHTML = recordBadge(record)
		const open = this.opened(def.id)
		show($('pickLevel'), open, 'flex')
		show($('pickLock'), !open, 'flex')
		$('pickCard').classList.toggle('norec', !record)
		if (open) showLevel(this.tuning, def.id)
		else $('pickLock').textContent = lockLine(def.id)
	}

	/**
	 * The bars of the selected vehicle's numbers. They are built once; after that a newly selected vehicle moves each
	 * bar (a CSS transition) and counts its number from the old value to the new one, so the change is seen.
	 */
	private showStats(def: TankDef) {
		const box = $('pickStats')
		const rows = statRows(def)
		if (!box.children.length)
			box.innerHTML = rows
				.map(
					([label]) =>
						`<div class="stat"><span>${label}</span><div class="sbar"><div></div></div><b></b></div>`,
				)
				.join('')
		show(box.children[SIGHT_ROW] as HTMLElement, !!def.sight, 'flex')
		const bars = box.querySelectorAll<HTMLElement>('.sbar > div')
		const numbers = box.querySelectorAll<HTMLElement>('b')
		const from = this.statShown
		const to = rows.map(([, , , shown]) => shown)
		this.statShown = to
		rows.forEach(([, v, max], i) => (bars[i].style.width = `${Math.min(100, (v / max) * 100).toFixed(0)}%`))
		cancelAnimationFrame(this.statTween)
		const start = performance.now()
		const step = (now: number) => {
			const k = Math.min(1, (now - start) / (STAT_TWEEN * 1000))
			const ease = 1 - (1 - k) ** 3
			to.forEach((b, i) => {
				const a = from[i] ?? b
				const v = a + (b - a) * ease
				numbers[i].textContent = i === SIGHT_ROW ? `×${num(Math.round(v * 10) / 10)}` : String(Math.round(v))
			})
			if (k < 1) this.statTween = requestAnimationFrame(step)
		}
		step(start)
	}

	/** Turn the closed vehicle's card over (back again if it lies so), and every other card face up. */
	private flip(id: string | null) {
		clearTimeout(this.flipBack)
		for (const [v, el] of this.cards) el.classList.toggle('flip', v === id && !el.classList.contains('flip'))
		if (id && this.cards.get(id)?.classList.contains('flip'))
			this.flipBack = window.setTimeout(() => this.flip(null), GARAGE_FLIP_MS)
	}

	/** The row of the current nation's vehicles, each with its portrait. */
	private build() {
		const list = $('tankList')
		list.innerHTML = ''
		this.cards.clear()
		this.drawn.clear()
		for (const id of tanksOf(this.nation)) {
			// Not a button: Enter must stay «Локальная игра» (Local game) after a click on a card
			const el = document.createElement('div')
			el.className = 'tank'
			// A vehicle without a picture yet has its portrait drawn here from its model
			const picture = portraitOf(id)
			if (picture) {
				const img = document.createElement('img')
				img.src = picture
				img.alt = ''
				img.decoding = 'async'
				img.draggable = false
				el.appendChild(img)
			} else {
				const canvas = document.createElement('canvas')
				el.appendChild(canvas)
				this.drawn.set(id, canvas)
			}
			el.insertAdjacentHTML(
				'beforeend',
				`<b>${vehicleName(TANKS[id])}</b><small>${roleName(TANKS[id].role)}</small>${LOCK_ICON}<i class="lvl"></i><span class="back"></span>`,
			)
			el.onclick = () => this.select(id)
			list.appendChild(el)
			this.cards.set(id, el)
		}
		this.builtFor = this.nation
		this.drawAll()
	}

	/** Size every portrait drawn here to its box in device pixels and draw it. */
	private drawAll() {
		this.builtSize = viewKey()
		if (!this.drawn.size) return
		const dpr = Math.min(window.devicePixelRatio, 2)
		for (const [id, canvas] of this.drawn) {
			canvas.width = Math.round(canvas.clientWidth * dpr)
			canvas.height = Math.round(canvas.clientHeight * dpr)
			this.scene.portrait(TANKS[id], canvas)
		}
		// The portraits were drawn over a corner of the scene
		this.scene.render()
	}

	/** Tell the scene where the vehicle shows: right of the left column, under the top bar. */
	private fit() {
		const left = $('garageLeft').getBoundingClientRect().right
		const top = $('garageBar').getBoundingClientRect().bottom
		// A window too narrow for the room beside the column: the vehicle stands behind it, in the middle
		const wide = window.innerWidth - left > HUD.garage.minGap
		this.scene.resize({
			left: wide ? left : 0,
			width: window.innerWidth - (wide ? left : 0),
			top,
			height: window.innerHeight - top,
		})
		if (!this.tuning.isOpen) return
		// The hangar's vehicle stands between the axes and its numbers
		const right = wide ? $('tuneSide').getBoundingClientRect().left : window.innerWidth
		const from = wide ? left : 0
		this.tuning.resize({ left: from, width: Math.max(1, right - from), top, height: window.innerHeight - top })
	}

	private readonly frame = (now: number) => {
		if (!this.isOpen) {
			this.running = false
			return
		}
		requestAnimationFrame(this.frame)
		if (this.covered || !this.pacer.shouldRender(now, RENDER.maxFps)) return
		const dt = Math.min(RENDER.maxRawFrame, (now - this.lastFrame) / 1000)
		if (this.tuning.isOpen) this.tuning.frame(dt)
		else this.scene.frame(dt)
		this.lastFrame = now
	}
}

/** The window's size and pixel density: what a portrait's size depends on. */
const viewKey = () => `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio}`
