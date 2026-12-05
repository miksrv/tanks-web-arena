import type { RespawnTicket, SpawnOption } from '@game/match/reserves'

/**
 * The caption over the enlarged map while the player waits to come back: the seconds left, the place chosen, and
 * every place with its key (a closed one is dimmed: an enemy is in its circle, its capture is past half, or it is not
 * ours).
 */
const place = (o: SpawnOption) => {
	if (o.start) return 'исходная позиция'
	if (!o.zone) return `база ${o.label}`.trim()
	return o.zone.home !== null ? `база противника ${o.label}` : `точка ${o.label}`
}
const short = (o: SpawnOption) => (o.start ? 'старт' : o.label || 'база')
const NOWHERE = 'все точки потеряны: ждём, пока союзники возьмут хоть одну'
const BLOCKED = 'противник в круге: ждём, пока союзники его выбьют'
const when = (pick: RespawnTicket) => {
	if (pick.nowhere) return pick.blocked ? BLOCKED : NOWHERE
	const at = pick.options[pick.chosen]
	return `возвращение через ${Math.ceil(pick.timer)} с${at ? `: <b>${place(at)}</b>` : ''}`
}

export function respawnPickHtml(pick: RespawnTicket): string {
	const keys = pick.options
		.map((o, i) => {
			const cls = !o.open ? 'off' : i === pick.chosen ? 'sel' : ''
			return `<span class="${cls}" data-key="Digit${i + 1}"><kbd>${i + 1}</kbd> ${short(o)}</span>`
		})
		.join('')
	return (
		`<b>Танк подбит</b> · ${when(pick)}` +
		`<div class="keys">${keys}</div>` +
		'<small class="keys">Мышь или цифра — выбрать · Пробел — свернуть карту · Enter — завершить бой</small>'
	)
}

/** The slim lines while the map is folded and the player watches the battle. */
export function respawnFoldedHtml(pick: RespawnTicket): string {
	const line = when(pick)
	return (
		`<small>${line[0].toUpperCase()}${line.slice(1)}</small>` +
		`<small class="keys">Клик или 1–${pick.options.length} — карта выбора · Пробел — следующий союзник</small>` +
		'<small class="keys">Enter — завершить бой</small>'
	)
}
