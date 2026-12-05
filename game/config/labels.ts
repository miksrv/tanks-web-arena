import type { BattleMode } from './match'
import type { Nation, Role } from './types'

export const NATION_LABEL: Record<Nation, string> = { ussr: 'СССР', germany: 'Германия' }
export const ROLE_LABEL: Record<Role, string> = {
	light: 'лёгкий',
	medium: 'средний',
	heavy: 'тяжёлый',
	td: 'ПТ-САУ',
	spg: 'САУ',
}

/** What a vehicle class is for: the line under the vehicle's name in the garage. */
export const ROLE_NOTE: Record<Role, string> = {
	light: 'Быстрая и незаметная разведка: находит противника для своих и не ввязывается в размен.',
	medium: 'Универсальная машина: подвижность, броня и орудие в равновесии. Хороша и на фланге, и в поддержке.',
	heavy: 'Толстая броня и мощное орудие: идёт первым, держит направление и принимает удар на себя.',
	td: 'Мощное орудие и низкий силуэт: бьёт издалека из засады, в ближнем бою уязвима.',
	spg: 'Артиллерия: навесной огонь через всю карту по разведанным целям. Вблизи беззащитна.',
}

/** Armour zone names in the aim readout. */
export const ARMOR_ZONE_LABEL = { lower: 'нижний лист', mantlet: 'маска', cupola: 'башенка', screen: 'экран' } as const
/** Battle mode descriptions on the mode cards of the garage. */
export const MODE_NOTE: Record<BattleMode, string> = {
	skirmish:
		'Бой на выбывание: без баз, без ремонта и пополнения. Команды начинают на разных концах карты, побеждает последняя.',
	standard:
		'У каждой команды своя база: её нельзя захватить, но враг в круге не даёт возрождаться. На базе пополнение. Побеждает тот, у кого больше резервов.',
	encounter:
		'Баз нет, команды начинают на разных концах карты. Бой за точку в центре: кто её держит, пополняется на ней, а у противника быстрее тают резервы.',
	assault: 'Одна команда обороняет базу, другая её штурмует. У атакующих больше резервов, у обороны база и время.',
	frontline:
		'Пять точек: две базы и три в центре. Кто держит меньше, теряет резервы. Возрождение на базе или на своей точке.',
	breakthrough:
		'Прототип. Одна команда берёт секторы один за другим, другая их держит. Взятая точка становится базой, фронт сдвигается. Потери атакующих стоят резервов.',
}
/**
 * What a side is to do, in one line, on the card before the battle: `[attack, defence]` where the two sides' tasks
 * differ (an assault; a breakthrough's lines are made with its sectors), else one for both.
 */
export const MODE_GOAL: Record<BattleMode, string | readonly [string, string]> = {
	skirmish: 'Уничтожьте все машины противника',
	standard: 'Выбивайте противника: у кого раньше кончатся резервы, тот проиграл',
	encounter: 'Захватите точку в центре и удержите её',
	assault: ['Захватите базу противника', 'Удержите базу до конца времени'],
	frontline: 'Держите больше точек, чем противник',
	breakthrough: ['Возьмите секторы один за другим', 'Удержите секторы до конца времени'],
}
/** Where a hit landed, for the battle log and the report: the struck part, or the special zone on it. */
export const HIT_PART_LABEL = { hull: 'корпус', turret: 'башня', tracks: 'гусеница' }
export const HIT_ZONE_LABEL = {
	lower: 'нижний лист',
	mantlet: 'маска орудия',
	cupola: 'командирская башенка',
	screen: 'экран',
}
export const SEASON_LABEL = { spring: 'весна', summer: 'лето', autumn: 'осень', winter: 'зима' } as const
/** The Tab table: the battle score (`scoreOf`), enemies knocked out, times knocked out. The detail is on the result screen. */
export const SCOREBOARD_HEADER = ['Команда', 'Танкист', 'Машина', 'Очки', 'Уничтожил', 'Потери']
