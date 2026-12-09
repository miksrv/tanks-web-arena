import { AMBIENCE, ENGINES, TANKS, type EngineId, type TankDef } from '@game/config'
import { Audio, type GunVoice, type SoundAt } from '../fx/audio'
import type { EngineState } from '../fx/engineSound'
import { vehicleName } from '../i18n/names'

// The sound board (`/sounds.html` on the dev server): every sound of the game on a button, played by the game's own
// `Audio`, with a note beside it. The notes are kept in the browser and copied out as one list.

const NOTES_KEY = 'tanks-web-arena.soundNotes'

/** What was written about a sound, and whether it was marked as fine. */
interface Note {
	text: string
	ok: boolean
}

interface Row {
	key: string
	section: string
	title: string
}

const audio = new Audio()
audio.listen(0, 0, 0)

const notes: Record<string, Note> = loadNotes()
const rows: Row[] = []
const board = el('main', '', document.body)

/** Metres between the listener and the sound; 0 is the listener's own tank. */
let distance = 0
const at = (): SoundAt => (distance > 0 ? { x: 0, z: distance } : null)

function loadNotes(): Record<string, Note> {
	try {
		return JSON.parse(localStorage.getItem(NOTES_KEY) ?? '{}') as Record<string, Note>
	} catch {
		return {}
	}
}

function saveNotes() {
	try {
		localStorage.setItem(NOTES_KEY, JSON.stringify(notes))
	} catch {
		/* storage blocked: the notes last until the page is closed */
	}
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', parent?: HTMLElement): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag)
	if (text) node.textContent = text
	parent?.append(node)
	return node
}

function button(label: string, parent: HTMLElement, onClick: (b: HTMLButtonElement) => void): HTMLButtonElement {
	const b = el('button', label, parent)
	b.type = 'button'
	b.addEventListener('click', () => onClick(b))
	return b
}

let section = ''

function heading(title: string, hint: string) {
	section = title
	el('h2', title, board)
	el('p', hint, board)
}

/** A sound's line: its name, its buttons (filled in by the caller), the "fine" mark and the note. */
function row(key: string, title: string, sub: string): HTMLElement {
	rows.push({ key, section, title })
	const note = (notes[key] ??= { text: '', ok: false })
	const line = el('div', '', board)
	line.className = 'row'
	const name = el('div', '', line)
	el('b', title, name)
	if (sub) el('small', sub, name)
	const buttons = el('div', '', line)
	buttons.className = 'buttons'
	const ok = el('label', '', line)
	const box = el('input', '', ok)
	box.type = 'checkbox'
	box.checked = note.ok
	ok.append('норм')
	const text = el('textarea', '', line)
	text.rows = 1
	text.placeholder = 'Что не так и как должно звучать'
	text.value = note.text
	line.classList.toggle('ok', note.ok)
	box.addEventListener('change', () => {
		note.ok = box.checked
		line.classList.toggle('ok', note.ok)
		saveNotes()
	})
	text.addEventListener('input', () => {
		note.text = text.value
		saveNotes()
	})
	return buttons
}

// ---- Engines: one runs at a time, driven through a scenario frame by frame

type Drive = (t: number, def: TankDef) => Pick<EngineState, 'throttle' | 'speed' | 'turn' | 'traverse'>

const STILL = { throttle: 0, speed: 0, turn: 0, traverse: 0 }
const DRIVES: readonly (readonly [string, Drive])[] = [
	['Холостой', () => STILL],
	['Разгон', (t, d) => ({ ...STILL, throttle: 1, speed: Math.min(d.speed, d.accel * t) })],
	['Полный ход', (_t, d) => ({ ...STILL, throttle: 1, speed: d.speed })],
	['Накат', (t, d) => ({ ...STILL, speed: Math.max(0, d.speed - d.accel * t) })],
	['Разворот', (_t, d) => ({ ...STILL, throttle: 1, speed: d.speed * 0.2, turn: d.hullTurn })],
	['Башня', () => ({ ...STILL, traverse: 1 })],
]

let running: { id: EngineId; def: TankDef; drive: Drive; since: number; button: HTMLButtonElement } | null = null

function stopEngine() {
	if (!running) return
	running.button.classList.remove('on')
	audio.engine(running.id, { ...STILL, maxSpeed: 1, alive: false })
	running = null
}

function frame(now: number) {
	if (running) {
		const { id, def, drive, since } = running
		audio.engine(id, { ...drive((now - since) / 1000, def), maxSpeed: def.speed, alive: true })
	}
	requestAnimationFrame(frame)
}

// ---- The board

function build() {
	el('h1', 'Стальной фронт: звуки', board)
	el(
		'p',
		'Все звуки игры, как их играет сама игра. Послушайте, отметьте «норм» или напишите, что не так, затем нажмите «Скопировать замечания» и пришлите список.',
		board,
	)

	const bar = el('div', '', board)
	bar.className = 'bar'
	const where = el('label', 'Откуда звук: ', bar)
	const select = el('select', '', where)
	for (const [d, label] of [
		[0, 'свой танк'],
		[60, '60 м'],
		[250, '250 м'],
		[600, '600 м'],
	] as const) {
		const o = el('option', label, select)
		o.value = String(d)
	}
	select.addEventListener('change', () => (distance = Number(select.value)))
	const unmute = button('Звук выключен: включить', bar, () => {
		if (audio.muted) audio.toggleMute()
		unmute.hidden = true
	})
	unmute.hidden = !audio.muted
	button('Остановить двигатель', bar, stopEngine)
	el('span', '', bar).className = 'grow'
	button('Скопировать замечания', bar, (b) => {
		const text = report()
		out.hidden = false
		out.value = text
		navigator.clipboard.writeText(text).then(
			() => (b.textContent = 'Скопировано'),
			() => out.select(),
		)
		setTimeout(() => (b.textContent = 'Скопировать замечания'), 1500)
	})

	buildGuns()
	buildHits()
	buildCues()
	buildAmbience()
	buildEngines()

	const out = el('textarea', '', board)
	out.id = 'export'
	out.readOnly = true
	out.hidden = true
}

function buildGuns() {
	heading(
		'Орудия',
		'Выстрел зависит от калибра, скорости снаряда, дульного тормоза и типа орудия. В своём танке слышны ещё затвор и гильза; издалека звук приходит с задержкой.',
	)
	const guns = new Map<string, { voice: GunVoice; rocket: boolean; shot: boolean; names: string[] }>()
	for (const def of Object.values(TANKS)) {
		const { gun, shape } = def
		const voice: GunVoice = {
			caliber: gun.caliber,
			velocity: gun.shellSpeed,
			brake: (shape.gunLook?.brake ?? 'none') !== 'none',
			howitzer: gun.howitzer === true || gun.derp === true || gun.mortar === true,
		}
		const rocket = gun.salvo !== undefined || gun.mortar === true
		const shot = gun.salvo === undefined
		const key = [voice.caliber, voice.velocity, voice.brake, voice.howitzer, rocket, shot].join('|')
		const known = guns.get(key)
		if (known) known.names.push(vehicleName(def))
		else guns.set(key, { voice, rocket, shot, names: [vehicleName(def)] })
	}
	const sorted = [...guns.entries()].sort(([, a], [, b]) => a.voice.caliber - b.voice.caliber)
	for (const [key, g] of sorted) {
		const { voice } = g
		const kind = !g.shot
			? 'реактивный залп'
			: g.rocket
				? 'реактивный миномёт'
				: voice.howitzer
					? 'гаубица'
					: 'пушка'
		const title = `${voice.caliber} мм, ${kind}${voice.brake ? ', дульный тормоз' : ''}`
		const buttons = row(`gun:${key}`, title, `${voice.velocity} м/с · ${g.names.join(', ')}`)
		button(g.shot ? 'Выстрел' : 'Пуск', buttons, () => {
			if (g.rocket) audio.rocket(at())
			if (g.shot) audio.shot(voice, at())
		})
	}
}

function buildHits() {
	heading('Попадания и взрывы', 'Тоже зависят от расстояния: вдали глуше и с эхом.')
	const one = (key: string, title: string, sub: string, play: () => void) =>
		button('Играть', row(`hit:${key}`, title, sub), play)
	one('pen', 'Пробитие', 'снаряд прошёл броню', () => audio.hit(at(), true, false))
	one('bounce', 'Непробитие', 'удар по броне, звон', () => audio.hit(at(), false, false))
	one('ricochet', 'Рикошет', 'снаряд ушёл в сторону', () => audio.hit(at(), false, true))
	one('ground', 'Снаряд в землю', 'бронебойный или малый фугас', () => audio.impact(at(), false))
	one('he', 'Разрыв фугаса', 'крупный фугас, гаубица', () => audio.impact(at(), true))
	one('wreck', 'Взрыв танка', 'танк уничтожен', () => audio.explosion(at()))
	one('mortar', 'Разрыв снаряда «Штурмтигра»', 'фугас и взрыв вместе', () => {
		audio.impact(at(), true)
		audio.explosion(at())
	})
}

function buildCues() {
	heading('Сигналы экипажа', 'Слышны только в своём танке, расстояние на них не влияет.')
	const one = (key: string, title: string, sub: string, play: () => void) =>
		button('Играть', row(`cue:${key}`, title, sub), play)
	one('reloaded', 'Орудие заряжено', 'затвор закрылся', () => audio.reloaded())
	one('aimed', 'Сведение завершено', 'двойной тихий тик', () => audio.aimed())
	one('click', 'Щелчок', 'смена снаряда, орудие не готово', () => audio.click())
	one('spotted', 'Обнаружен', '«шестое чувство»', () => audio.spotted())
	one('alarm', 'Пожар', 'зуммер', () => audio.alarm())
	button('Вкл / выкл', row('cue:rain', 'Дождь', 'шум дождя на карте с дождём'), (b) => {
		audio.rain(b.classList.toggle('on') ? 0.1 : 0)
	})
}

function buildAmbience() {
	heading('Атмосфера', 'Война за краем карты и мелочи. Направление случайное, как в бою.')
	const one = (key: string, title: string, sub: string, play: () => void) =>
		button('Играть', row(`amb:${key}`, title, sub), play)
	const far = () => {
		const a = Math.random() * Math.PI * 2
		return { x: Math.sin(a) * 1200, z: Math.cos(a) * 1200 }
	}
	one('gun', 'Далёкое орудие', 'одиночный выстрел за горами', () => audio.farGun(far(), 0.16, 0))
	one('battery', 'Далёкая батарея', 'четыре орудия одно за другим', () => {
		const at = far()
		for (let i = 0; i < 4; i++) audio.farGun(at, 0.12 + Math.random() * 0.08, i * (0.25 + Math.random() * 0.3))
	})
	const guns = ['тяжёлый', 'средний', 'скорострельный']
	AMBIENCE.bursts.guns.forEach((gun, i) =>
		one(`burst${i}`, `Далёкий пулемёт: ${guns[i]}`, 'очередь за горами', () => audio.farBurst(far(), 0.04, gun)),
	)
	one('whistle', 'Свист снаряда', 'гаубичный снаряд падает в 30 м', () => {
		audio.whistle({ x: 18, z: 24 }, 1.4)
		setTimeout(() => audio.impact({ x: 18, z: 24 }, true, false, 150), 1400)
	})
	one('splash', 'Снаряд в воду', 'фугас в 40 м', () => audio.impact({ x: 20, z: 35 }, true, true))
	one('radio', 'Рация', 'щелчок и шум перед командой', () => audio.radio())
	one('repair', 'Ремкомплект', 'молоток и трещотка', () => audio.kit('repair'))
	one('medkit', 'Аптечка', 'жестянка и бинт', () => audio.kit('medkit'))
	one('ext', 'Огнетушитель', 'долгое шипение', () => audio.kit('extinguisher'))
	button('Вкл / выкл', row('amb:fire', 'Горящий танк', 'огонь в 15 м'), (b) => {
		audio.fire(b.classList.toggle('on') ? { x: 9, z: 12 } : null)
	})
	button('Вкл / выкл', row('amb:river', 'Река', 'вода в 20 м'), (b) => {
		audio.river(b.classList.toggle('on') ? { x: -12, z: 16 } : null)
	})
	one('wings', 'Птицы', 'стая взлетает из кустов в 20 м', () => audio.wings({ x: 12, z: 16 }))
	button('Вкл / выкл', row('amb:wind', 'Ветер', 'шум ветра над полем'), (b) => {
		audio.wind(b.classList.toggle('on') ? 0.05 : 0)
	})
	let flight = 0
	button('Пролёт', row('amb:flight', 'Самолёты', 'звено проходит над полем за 25 секунд'), () => {
		if (flight) return
		const since = performance.now()
		let last = 0
		flight = window.setInterval(() => {
			const t = (performance.now() - since) / 1000
			const x = -1400 + 110 * t
			const range = Math.hypot(x, 300, 450)
			audio.drone({ x, z: 300, height: 450, closing: last ? (last - range) / 0.05 : 0 })
			last = range
			if (t < 25) return
			clearInterval(flight)
			flight = 0
			audio.drone(null)
		}, 50)
	})
}

function buildEngines() {
	heading(
		'Двигатели и ходовая',
		'Двигатель своего танка. «Разгон» идёт с места до полной скорости через передачи, «Накат» сбрасывает газ на ходу, «Разворот» добавляет скрип гусениц, «Башня» гудит приводом поворота.',
	)
	for (const id of Object.keys(ENGINES) as EngineId[]) {
		const users = Object.values(TANKS).filter((t) => t.engine === id)
		if (!users.length) continue
		const e = ENGINES[id]
		const sub = `${e.cylinders} цил. · ${users.map((t) => vehicleName(t)).join(', ')}`
		const buttons = row(`engine:${id}`, id, sub)
		for (const [label, drive] of DRIVES) {
			button(label, buttons, (b) => {
				stopEngine()
				running = { id, def: users[0], drive, since: performance.now(), button: b }
				b.classList.add('on')
			})
		}
	}
}

/** The notes as a list to paste into the chat: what is wrong first, what is fine in one line after. */
function report(): string {
	const wrong: string[] = []
	const fine: string[] = []
	const untouched: string[] = []
	for (const r of rows) {
		const note = notes[r.key]
		const name = `${r.section} / ${r.title}`
		if (note.text.trim()) wrong.push(`- ${name}: ${note.text.trim()}`)
		else if (note.ok) fine.push(name)
		else untouched.push(name)
	}
	const parts = ['Замечания по звукам:', ...(wrong.length ? wrong : ['- (нет)'])]
	if (fine.length) parts.push('', `Норм: ${fine.join('; ')}`)
	if (untouched.length) parts.push('', `Не отмечено: ${untouched.join('; ')}`)
	return parts.join('\n')
}

build()
requestAnimationFrame(frame)
