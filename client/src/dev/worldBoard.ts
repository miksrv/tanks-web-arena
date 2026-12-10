import { AMBIENCE, birdsongShare } from '@game/config'
import type { Audio } from '../fx/audio'
import type { BoardUi } from './squeakBoard'

// The sound board's sections of the player's cues made anew and of the old sounds kept (`SOUND_REBUILD.kept`).

type Ui = Pick<BoardUi, 'heading' | 'row' | 'button'>

/** The player's cues made anew from recordings. */
export function buildCuesNew({ heading, row, button }: Ui, audio: Audio) {
	heading('Сигналы', 'Звуки в своём танке, расстояние на них не влияет.')
	button(
		'Играть',
		row('cue:radio', 'Рация', 'быстрая команда (Q): своя или союзника; подряд не чаще раза в 0.6 с'),
		() => audio.radio(),
	)
	button(
		'Играть',
		row(
			'cue:reloaded',
			'Орудие заряжено',
			'конец перезарядки своего орудия (кроме автопушек, у которых она короче 2 с)',
		),
		() => audio.reloaded(),
	)
}

/** The old sounds kept (`SOUND_REBUILD.kept`): played as they are with the old sounds off. */
/** Shells striking armour and buildings, a tree falling, a fire: the user's recordings (2026-12-10). */
export function buildWorldHits({ heading, row, button }: Ui, audio: Audio) {
	heading(
		'Попадания и разрушения',
		'Пробитие танка снарядом танка или ПТ-САУ (у САУ, РСЗО и «Штурмтигра» только их разрыв), попадание в здание любым снарядом, падение дерева, огонь, дождь, зима и птицы. 76 мм: высота записи, крупнее ниже. При пробитии разрыв не звучит, при непробитии и у здания звучит поверх.',
	)
	const one = (key: string, title: string, sub: string, play: () => void) =>
		button('Играть', row(`world:${key}`, title, sub), play)
	const at = { x: 12, z: 16 }
	one('ap', 'Пробитие: ББ или подкалиберный', '76 мм в 20 м', () => audio.hit(at, true, false, 76, false))
	one('ap122', 'Пробитие: ББ 122 мм', 'в 20 м', () => audio.hit(at, true, false, 122, false))
	one('he', 'Пробитие: фугас', '76 мм в 20 м', () => audio.hit(at, true, false, 76, true))
	one('he152', 'Пробитие: фугас 152 мм', 'в 20 м', () => audio.hit(at, true, false, 152, true))
	one('held', 'Непробитие', '76 мм в 20 м: звон из рикошетов', () => audio.hit(at, false, false, 76, false))
	one('blast', 'Взрыв танка: средний', 'в 30 м', () => audio.tankBlast({ x: 18, z: 24 }, 1, false))
	one('blastLight', 'Взрыв танка: лёгкий', 'в 30 м', () => audio.tankBlast({ x: 18, z: 24 }, 0.6, false))
	one('blastHeavy', 'Взрыв танка: тяжёлый', 'в 30 м', () => audio.tankBlast({ x: 18, z: 24 }, 1.6, false))
	one('rack', 'Подрыв боеукладки', 'средний танк в 30 м', () => audio.tankBlast({ x: 18, z: 24 }, 1, true))
	one('wall', 'Здание', '76 мм в 30 м, любой снаряд', () => audio.buildingHit(76, { x: 18, z: 24 }))
	one('wall150', 'Здание: 150 мм', 'в 30 м', () => audio.buildingHit(150, { x: 18, z: 24 }))
	one('water', 'Снаряд в воду', '76 мм в 40 м', () => audio.waterHit(76, { x: 20, z: 35 }))
	one('water152', 'Снаряд в воду: 152 мм', 'в 40 м', () => audio.waterHit(152, { x: 20, z: 35 }))
	one('tree', 'Дерево или столб падает', 'в 25 м', () => audio.treeFall({ x: -15, z: 20 }, 1))
	button('Вкл / выкл', row('world:fire', 'Горящий танк', 'огонь в 15 м'), (b) => {
		audio.fire(b.classList.toggle('on') ? { x: 9, z: 12 } : null)
	})
	// The weather's beds lay their next recording when called: called here as the frames would
	const bed = (key: string, title: string, sub: string, set: (on: boolean) => void) => {
		let timer = 0
		button('Вкл / выкл', row(`world:${key}`, title, sub), (b) => {
			const on = b.classList.toggle('on')
			clearInterval(timer)
			set(on)
			if (on) timer = window.setInterval(() => set(true), 100)
		})
	}
	bed('rain', 'Дождь', 'на карте с дождём: записи по очереди, случайно', (on) => audio.rain(on ? 0.1 : 0))
	bed('winter', 'Зима', 'на зимней карте, в любую погоду', (on) => audio.winter(on))
	bed('birds', 'Птицы поют', 'весна, лето, осень без дождя и снега; в тумане реже и тише', (on) =>
		audio.birds(on ? 1 : 0),
	)
	bed('birdsFog', 'Птицы в тумане', 'реже и тише', (on) => audio.birds(on ? birdsongShare('summer', 'fog') : 0))
}

export function buildKept({ heading, row, button }: Ui, audio: Audio) {
	heading(
		'Атмосфера (старые звуки, оставлены)',
		'Война за краем карты, птицы и самолёты: старые процедурные звуки, оставленные при переделке. Направление случайное, как в бою.',
	)
	const one = (key: string, title: string, sub: string, play: () => void) =>
		button('Играть', row(`kept:${key}`, title, sub), play)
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
	one('wings', 'Птицы', 'стая взлетает из кустов в 20 м', () => audio.wings({ x: 12, z: 16 }))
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
