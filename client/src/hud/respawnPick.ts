import type { RespawnTicket, SpawnOption } from '@game/match/frontline'

/**
 * The caption over the enlarged map while the player waits to come back in a frontline: the seconds left, the place
 * chosen, and every place with its key (a closed one is dimmed: the enemy is near it or taking it, or it is not ours).
 */
const place = (o: SpawnOption) =>
	!o.zone ? `база ${o.label}` : o.zone.home !== null ? `база противника ${o.label}` : `точка ${o.label}`
const short = (o: SpawnOption) => o.label || 'база'
const NOWHERE = 'все точки потеряны: ждём, пока союзники возьмут хоть одну'
const when = (pick: RespawnTicket) =>
	pick.nowhere ? NOWHERE : `возвращение через ${Math.ceil(pick.timer)} с: <b>${place(pick.options[pick.chosen])}</b>`

export function respawnPickHtml(pick: RespawnTicket): string {
	const keys = pick.options
		.map((o, i) => {
			const cls = !o.open ? 'off' : i === pick.chosen ? 'sel' : ''
			return `<span class="${cls}"><kbd>${i + 1}</kbd> ${short(o)}</span>`
		})
		.join('')
	return (
		`<b>Танк подбит</b> · ${when(pick)}` +
		`<div class="keys">${keys}</div>` +
		'<small>Мышь или цифра — выбрать · Пробел — свернуть карту · Enter — завершить бой</small>'
	)
}

/** The slim lines while the map is folded and the player watches the battle. */
export function respawnFoldedHtml(pick: RespawnTicket): string {
	const line = when(pick)
	return (
		`<small>${line[0].toUpperCase()}${line.slice(1)}</small>` +
		`<small>Клик или 1–${pick.options.length} — карта выбора · Пробел — следующий союзник</small>` +
		'<small>Enter — завершить бой</small>'
	)
}
