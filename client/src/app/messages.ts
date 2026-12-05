import {
	ARCHETYPES,
	HIT_PART_LABEL,
	HIT_ZONE_LABEL,
	HUD,
	MODE_GOAL,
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
import { scoreOf, supportOf } from '@game/match/score'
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

/**
 * A breakthrough's sector is taken and the clock has `seconds` more: the line every player is shown, as `team` sees it.
 */
export function sectorText(z: CaptureZone | undefined, attacker: 0 | 1, team: 0 | 1, seconds: number): string {
	const sector = z?.label ? `Сектор ${z.label}` : 'Сектор'
	const time = `+${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`
	return `${sector} ${team === attacker ? 'взят' : 'потерян'} · время ${time}`
}

/** The enemy has started on a circle: the warning for the log, as `team` sees it. */
export function threatText(z: CaptureZone, team: 0 | 1): string {
	if (z.point) return `Противник захватывает точку ${z.label}!`
	if (z.home === 1 - team) return 'Противник отбивает свою базу!'
	return z.owner === -1 ? 'Противник захватывает базу!' : 'Нашу базу захватывают!'
}

/** A breakthrough: the sectors in the order they are fought over, and what else counts ('' in the other modes). */
function taskOf(m: Match, team: 0 | 1): string {
	const b = m.breakthrough
	if (!b) return ''
	const order = m.capture.zones.map((z) => z.label)
	if (b.attacker === 1) order.reverse()
	const note = team === b.attacker ? 'Потерянная машина стоит резервов' : 'Или пока у противника не кончатся резервы'
	return `<small>Секторы ${order.join(' → ')} · ${note}</small>`
}

/** What the player's battle score is made of (the support as one number, as in Battlefield V), for the report. */
export function scoreParts(player: Tank): string {
	const s = player.stats
	const parts = [
		`урон ${r(player.damageDealt)}`,
		`по засвету ${r(s.assist)}`,
		`пробитий ${s.pens}`,
		`уничтожено ${player.kills}`,
		`помощь ${r(supportOf(player))}`,
	]
	return `Очки ${r(scoreOf(player))}: ${parts.join(' · ')}`
}

/**
 * Result screen for the finished round: the outcome in big letters, why in one line, the player's score and what
 * counts most, and the medals. The detail is in the battle report.
 */
export function resultHtml(winner: 0 | 1 | -1 | null, outcome: Outcome, player: Tank, medals: Medal[]): string {
	const won = winner !== null && winner !== -1 && winner === player.team
	const draw = winner === -1 || winner === null
	const title = draw ? 'Ничья' : won ? 'Победа' : 'Поражение'
	const reason = draw
		? (DRAW[outcome] ?? 'Время вышло')
		: OUTCOME[outcome](NATION_LABEL[winner === 0 ? 'ussr' : 'germany'])
	const numbers = `Очки ${r(scoreOf(player))} · уничтожено ${player.kills} · урон ${r(player.damageDealt)}`
	const list = medals.map((m) => `<span class="medal"><b>${m.name}</b>${m.why}</span>`).join('')
	return (
		`<span class="outcome ${draw ? 'draw' : won ? 'win' : 'loss'}">${title}</span>` +
		`<small>${reason}</small><span class="numbers">${numbers}</span>` +
		(list ? `<div class="medals">${list}</div>` : '')
	)
}

/** What `team` is to do in this battle, in one line. */
function goalOf(m: Match, team: 0 | 1): string {
	const goal = MODE_GOAL[m.mode]
	if (typeof goal === 'string') return goal
	const attacker = m.breakthrough ? m.breakthrough.attacker : 1 - m.defender
	return goal[team === attacker ? 0 : 1]
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * The card in the middle before a battle, and for a moment on joining one under way: the mode, what the player's side
 * is to do, the map in small letters and `when` (the count, or the time left). A player who left everything random
 * learns here what fell out, without a word about the rules.
 */
function briefHtml(m: Match, t: Terrain, player: Tank, when: string, more = '', kind = ''): string {
	return (
		`<div class="brief${kind}"><span class="kicker">${mapTitle(t)}</span>` +
		`<span class="mode">${cap(MODE_LABEL[m.mode])}</span><span class="goal">${goalOf(m, player.team)}</span>` +
		`${taskOf(m, player.team)}${when}${more}</div>`
	)
}

/**
 * The room before an online battle: the same card, over the list of people. No count in it: the list says when the
 * battle begins, and the card keeps its height so the list stays right under it.
 */
export function roomCardHtml(m: Match, t: Terrain, player: Tank): string {
	return briefHtml(m, t, player, '', '', ' room')
}

/** The count before a battle. */
export function countdownHtml(m: Match, t: Terrain, player: Tank): string {
	const hint = player.def.gun.howitzer
		? '<small class="keys">Колесо вперёд или Shift — артиллерийский вид</small>'
		: ''
	return briefHtml(m, t, player, `<span class="count">${Math.ceil(m.timer)}</span>`, hint)
}

/** Joining an online battle under way: the same card, with the time the battle has left. */
export function joinedHtml(m: Match, t: Terrain, player: Tank, roundLeft: number): string {
	const left = Math.max(0, Math.round(roundLeft))
	const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
	return briefHtml(m, t, player, `<span class="when">Бой идёт · осталось <b>${clock}</b></span>`)
}

const LEAVE = '<small class="keys">Enter — завершить бой</small>'

/** The player's tank is knocked out: the camera stays on the wreck for `timer` more seconds. */
export function wreckHtml(timer: number): string {
	return (
		'<div class="brief"><span class="mode bad">Танк подбит</span><small>Наблюдение за боем через</small>' +
		`<span class="count">${Math.ceil(timer)}</span>${LEAVE}</div>`
	)
}

/**
 * A mode with returns and no choice of the place: the player's tank is knocked out and will be back at the base in
 * `timer` seconds, or waits for it to be freed (`blocked`: an enemy is in the circle). `slim`: one line low on the
 * screen, the battle in view.
 */
export function respawnHtml(timer: number, slim: boolean, blocked = false): string {
	const wait = blocked && timer <= 0
	const held = '<small>Противник в круге базы: возвращение, когда союзники его выбьют</small>'
	if (slim) {
		const back = wait ? held : `<small>Возвращение через <b>${Math.ceil(timer)}</b> с</small>`
		return `${back}<small class="keys">Пробел — следующий союзник</small>${LEAVE}`
	}
	const back = wait ? held : `<small>Возвращение через</small><span class="count">${Math.ceil(timer)}</span>`
	return `<div class="brief"><span class="mode bad">Танк подбит</span>${back}${LEAVE}</div>`
}

/** The slim lines low on the screen while the dead player watches a teammate: one thing per line. */
export const SPECTATE_HTML =
	'<small>Наблюдение</small><small class="keys">Пробел — следующий союзник</small><small class="keys">Enter — завершить бой</small>'

export function killHtml(t: Tank, by: Tank | null): string {
	const who = by ? `<b>${by.name}</b> (${by.def.name})` : 'Кто-то'
	const how = t.detonated ? ' · боеукладка' : ''
	return `${who} уничтожил ${t.name} <small>(${t.def.name}${how})</small>`
}
