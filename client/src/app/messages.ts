import {
	ARCHETYPES,
	HIT_PART_LABEL,
	HIT_ZONE_LABEL,
	HUD,
	MODE_LABEL,
	NATION_LABEL,
	SEASON_LABEL,
	WEATHER,
} from '@game/config'
import { RAD_TO_DEG } from '@game/core/math'
import type { Terrain } from '@game/world/terrain'
import type { CaptureZone } from '@game/match/capture'
import type { Match, Outcome } from '@game/match/match'
import type { Medal } from '@game/match/medals'
import type { HitResult } from '@game/combat/armor'
import type { Tank } from '@game/tank/tank'

/** Colours of the battle log (the table is `HUD.logColors`). */
export const COLOR = HUD.logColors
const ZONE: Record<string, string> = HIT_PART_LABEL
const SPOT: Record<string, string> = HIT_ZONE_LABEL

/** "башня", "нижний лист", "корпус (экран)": where a hit landed, for the log and the battle report. */
export function hitPlace(hit: HitResult): string {
	if (hit.zone === 'screen') return `${ZONE[hit.part]} (экран)`
	return hit.zone ? SPOT[hit.zone] : ZONE[hit.part]
}
const r = Math.round

/** The player's own shell struck `hit`. */
export function playerHitText(hit: HitResult): { text: string; color: string } {
	const color = hit.penetrated ? COLOR.good : hit.ricochet ? COLOR.info : COLOR.warn
	if (hit.ricochet) return { text: 'Рикошет!', color }
	if (hit.penetrated) return { text: `Пробитие: −${r(hit.damage)} (${hitPlace(hit)}, ${r(hit.effective)} мм)`, color }
	if (hit.damage > 0) return { text: `Фугас: −${r(hit.damage)}`, color }
	return { text: `Не пробил: ${r(hit.effective)} мм под ${r(hit.angle * RAD_TO_DEG)}°`, color }
}

/** The player's tank was struck by `by`. */
export function hitTakenText(hit: HitResult, by: Tank): { text: string; color: string } {
	const color = hit.penetrated ? COLOR.bad : COLOR.info
	const zone = hitPlace(hit)
	if (hit.ricochet) return { text: `Рикошет от ${zone}`, color }
	if (hit.penetrated) return { text: `Пробитие ${zone}: −${r(hit.damage)} (${by.def.name})`, color }
	return { text: `Не пробито: ${zone} (${by.def.name})`, color }
}

/** "степь · лето · туман": the map's country, season and weather for the battle intro. */
export function mapTitle(t: Terrain): string {
	return `${ARCHETYPES[t.archetype].label} · ${SEASON_LABEL[t.season]} · ${WEATHER[t.weather].label}`
}

const OUTCOME: Record<Outcome, (side: string) => string> = {
	destroyed: (side) => `${side}: все машины противника уничтожены`,
	capture: (side) => `${side}: база захвачена`,
	time: (side) => `${side}: время вышло, у них больше машин`,
	defended: (side) => `${side}: оборона выстояла`,
	left: () => 'Вы покинули бой',
	reserves: (side) => `${side}: резервы противника исчерпаны`,
	points: (side) => `${side}: время вышло, у них больше резервов`,
	broken: (side) => `${side}: оборона прорвана`,
}

/** Why nobody won. */
const DRAW: Partial<Record<Outcome, string>> = {
	destroyed: 'Все машины уничтожены',
	capture: 'Обе базы захвачены',
	reserves: 'Резервы обеих сторон исчерпаны',
	points: 'Время вышло, резервы равны',
}

/** "точки B", "нашей базы": the circle `z` as `team` sees it, in the genitive (for «Захват …»). */
export function zoneOf(z: CaptureZone, team: 0 | 1): string {
	if (z.point) return `точки ${z.label}`
	if (z.home !== null) return z.home === team ? 'нашей базы' : 'базы противника'
	return z.owner === -1 ? 'нейтральной базы' : z.owner === team ? 'нашей базы' : 'базы противника'
}

/** A circle changed hands (encounter, frontline, breakthrough): the line for the feed, as `team` sees it. */
export function takenText(z: CaptureZone, by: 0 | 1, team: 0 | 1): string {
	const ours = by === team
	if (z.point) return ours ? `Точка ${z.label} взята` : `Противник взял точку ${z.label}`
	if (z.home === team) return ours ? 'Наша база отбита' : 'Противник взял нашу базу'
	return ours ? 'База противника взята' : 'Противник отбил свою базу'
}

/** The enemy has started on a circle: the warning for the log, as `team` sees it. */
export function threatText(z: CaptureZone, team: 0 | 1): string {
	if (z.point) return `Противник захватывает точку ${z.label}!`
	if (z.home === 1 - team) return 'Противник отбивает свою базу!'
	return z.owner === -1 ? 'Противник захватывает базу!' : 'Нашу базу захватывают!'
}

/** The line that opens a battle: its number, mode and country. */
export function introHtml(m: Match, t: Terrain): string {
	return `Бой ${m.round}: ${MODE_LABEL[t.mode]} · ${mapTitle(t)}`
}

/**
 * A breakthrough: what `team` is to do, with the sectors in the order they are fought over ('' in the other modes).
 */
function taskOf(m: Match, team: 0 | 1): string {
	const b = m.breakthrough
	if (!b) return ''
	const order = m.capture.zones.map((z) => z.label)
	if (b.attacker === 1) order.reverse()
	const sectors = order.join(' → ')
	return team === b.attacker
		? `<small>Атака: возьмите секторы ${sectors}</small><small>Потерянная машина стоит резервов</small>`
		: `<small>Оборона: удержите секторы ${sectors}</small><small>До конца времени или резервов противника</small>`
}

/** The score of a mode with reserves for the result screen (null in the other modes). */
export function scoreLine(m: Match): string | null {
	const ceil = Math.ceil
	if (m.reserves) {
		const [a, b] = m.reserves.reserves
		return `Резервы: ${NATION_LABEL.ussr} ${ceil(a)} · ${NATION_LABEL.germany} ${ceil(b)}`
	}
	const b = m.breakthrough
	if (!b) return null
	return `Взято секторов: ${b.taken} из ${b.sectors} · резервы атакующих: ${ceil(b.reserves[b.attacker])}`
}

/**
 * Result screen for the finished round: who won and why, the player's numbers and medals. A mode with reserves adds
 * its score (`score`) and the vehicles the player lost.
 */
export function resultHtml(
	winner: 0 | 1 | -1 | null,
	outcome: Outcome,
	player: Tank,
	medals: Medal[],
	score: string | null = null,
): string {
	const title = winner === -1 ? 'Ничья' : winner === player.team ? 'Победа!' : 'Поражение'
	const reason =
		winner === -1 || winner === null
			? (DRAW[outcome] ?? 'Время вышло')
			: OUTCOME[outcome](NATION_LABEL[winner === 0 ? 'ussr' : 'germany'])
	const s = player.stats
	const parts = [
		`урон ${r(player.damageDealt)}`,
		`по засвету ${r(s.assist)}`,
		`заблокировано ${r(s.blocked)}`,
		`уничтожено ${player.kills}`,
		`обнаружено ${player.spots}`,
	]
	if (score) parts.push(`потеряно машин ${player.deaths}`)
	const stats = parts.join(' · ')
	const scored = score ? `<small>${score}</small>` : ''
	const list = medals.map((m) => `<span class="medal"><b>${m.name}</b>${m.why}</span>`).join('')
	return (
		`${title}<small>${reason}</small>${scored}<small>${stats}</small>` +
		(list ? `<div class="medals">${list}</div>` : '') +
		`<small>Возврат в гараж через несколько секунд</small>`
	)
}

/** The count before a battle, with the side's task in a mode that has one. */
export function countdownHtml(m: Match, player: Tank): string {
	const hint = player.def.gun.howitzer ? '<small>Колесо вперёд или Shift — артиллерийский вид</small>' : ''
	return `${Math.ceil(m.timer)}<small>Приготовиться</small>${taskOf(m, player.team)}${hint}`
}

/** The player's tank is knocked out: the camera stays on the wreck for `timer` more seconds. */
export function wreckHtml(timer: number): string {
	return `Танк подбит<small>Наблюдение за боем через ${Math.ceil(timer)} с</small><small>Enter — завершить бой</small>`
}

/**
 * A mode with returns and no choice of the place: the player's tank is knocked out and will be back at the base in
 * `timer` seconds, or waits for it to be freed (`blocked`: an enemy is in the circle).
 */
export function respawnHtml(timer: number, slim: boolean, blocked = false): string {
	const back =
		blocked && timer <= 0
			? '<small>Противник в круге базы: возвращение, когда союзники его выбьют</small>'
			: `<small>Возвращение через ${Math.ceil(timer)} с</small>`
	const leave = '<small>Enter — завершить бой</small>'
	return slim ? `${back}<small>Пробел — следующий союзник</small>${leave}` : `Танк подбит${back}${leave}`
}

/** The slim lines low on the screen while the dead player watches a teammate: one thing per line. */
export const SPECTATE_HTML =
	'<small>Наблюдение</small><small>Пробел — следующий союзник</small><small>Enter — завершить бой</small>'

export function killHtml(t: Tank, by: Tank | null): string {
	const who = by ? `<b>${by.name}</b> (${by.def.name})` : 'Кто-то'
	const how = t.detonated ? ' · боеукладка' : ''
	return `${who} уничтожил ${t.name} <small>(${t.def.name}${how})</small>`
}
