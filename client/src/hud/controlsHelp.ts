import { $ } from './dom'
import { Modal } from './modal'

/** One line of the help: the keys as key caps, then what they do. */
interface HelpRow {
	keys: string[]
	text: string
}

const GROUPS: { title: string; rows: HelpRow[] }[] = [
	{
		title: 'Движение и огонь',
		rows: [
			{ keys: ['W', 'S'], text: 'Газ и задний ход' },
			{ keys: ['A', 'D'], text: 'Поворот корпуса' },
			{ keys: ['Мышь'], text: 'Прицел: башня идёт за камерой' },
			{ keys: ['ЛКМ'], text: 'Огонь' },
			{ keys: ['ПКМ'], text: 'Удерживать: осмотреться, не сбивая наводку' },
			{ keys: ['Shift'], text: 'Снайперский или артиллерийский режим (или колесо до упора)' },
			{ keys: ['Колесо'], text: 'Зум, в артиллерийском режиме высота' },
		],
	},
	{
		title: 'Снаряды и расходники',
		rows: [
			{ keys: ['1', '2', '3'], text: 'Бронебойный, подкалиберный, фугас' },
			{ keys: ['R'], text: 'Ремкомплект: гусеница, двигатель, погон, орудие' },
			{ keys: ['E'], text: 'Аптечка: экипаж' },
			{ keys: ['F'], text: 'Огнетушитель' },
		],
	},
	{
		title: 'Интерфейс',
		rows: [
			{ keys: ['Q'], text: 'Удерживать: команды союзникам, выбрать мышью и отпустить' },
			{ keys: ['Tab'], text: 'Таблица команд' },
			{ keys: ['H'], text: 'Эта подсказка' },
			{ keys: ['M'], text: 'Звук' },
			{ keys: ['P'], text: 'Счётчик кадров' },
			{ keys: ['Пробел'], text: 'После гибели: следующий союзник' },
			{ keys: ['1–5', 'ЛКМ'], text: 'Линия фронта, после гибели: где вернуться (Пробел сворачивает карту)' },
			{ keys: ['Esc'], text: 'Пауза, там же «Завершить бой»' },
		],
	},
]

/** A tablet's controls (`client/src/touch.ts`), shown before the keyboard's. */
const TOUCH_GROUP = {
	title: 'Планшет',
	rows: [
		{ keys: ['Слева'], text: 'Джойстик: газ, задний ход, повороты' },
		{ keys: ['Справа'], text: 'Провести пальцем: прицел, башня идёт за камерой' },
		{ keys: ['Огонь'], text: 'Выстрел; не отпуская, можно вести прицел' },
		{ keys: ['Прицел'], text: 'Снайперский или артиллерийский режим' },
		{ keys: ['Команды'], text: 'Удерживать, провести к команде и отпустить' },
		{ keys: ['Снаряд', 'Расходник'], text: 'Коснуться его значка внизу экрана' },
		{ keys: ['Пауза'], text: 'Кнопка в левом верхнем углу, там же счёт и полный экран' },
	],
}

function rowHtml(r: HelpRow): string {
	const keys = r.keys.map((k) => `<kbd>${k}</kbd>`).join('')
	return `<div class="row"><span class="keys">${keys}</span><span>${r.text}</span></div>`
}

/**
 * The controls dialog: groups of rows (the first two on the left, the last one beside them), key caps on the left and the action on the right. Opened by the «?» button of
 * the garage and by H in battle; closed by H or as every modal is.
 */
export class ControlsHelp {
	private readonly modal = new Modal('help')

	/** `touch`: a tablet's controls come first. */
	constructor(touch: boolean) {
		const groups = (touch ? [TOUCH_GROUP, ...GROUPS] : GROUPS).map(
			(g) => `<section><h3>${g.title}</h3>${g.rows.map(rowHtml).join('')}</section>`,
		)
		$('helpBody').innerHTML = `<div class="groups">${groups.join('')}</div>`
		$('helpBtn').onclick = () => this.toggle()
	}

	toggle() {
		this.modal.toggle()
	}
}
