import type { RespawnTicket, SpawnOption } from '@game/match/reserves'
import { cap, t } from '../i18n'

/**
 * The caption over the enlarged map while the player waits to come back: the seconds left, the place chosen, and
 * every place with its key (a closed one is dimmed: an enemy is in its circle, its capture is past half, or it is not
 * ours).
 */
const place = (o: SpawnOption) => {
	if (o.start) return t('hud.respawn.start')
	if (!o.zone) return o.label ? t('hud.respawn.baseNamed', { label: o.label }) : t('hud.respawn.base')
	return o.zone.home !== null
		? t('hud.respawn.enemyBase', { label: o.label })
		: t('hud.respawn.point', { label: o.label })
}
const short = (o: SpawnOption) => (o.start ? t('hud.respawn.shortStart') : o.label || t('hud.respawn.shortBase'))
const when = (pick: RespawnTicket) => {
	if (pick.nowhere) return pick.blocked ? t('hud.respawn.blocked') : t('hud.respawn.nowhere')
	const at = pick.options[pick.chosen]
	const s = Math.ceil(pick.timer)
	return at ? t('hud.respawn.backAt', { s, place: place(at) }) : t('hud.respawn.back', { s })
}

export function respawnPickHtml(pick: RespawnTicket): string {
	const keys = pick.options
		.map((o, i) => {
			const cls = !o.open ? 'off' : i === pick.chosen ? 'sel' : ''
			return `<span class="${cls}" data-key="Digit${i + 1}"><kbd>${i + 1}</kbd> ${short(o)}</span>`
		})
		.join('')
	return (
		`<b>${t('hud.respawn.destroyed')}</b> · ${when(pick)}` +
		`<div class="keys">${keys}</div>` +
		`<small class="keys">${t('hud.respawn.keys')}</small>`
	)
}

/** The slim lines while the map is folded and the player watches the battle. */
export function respawnFoldedHtml(pick: RespawnTicket): string {
	const line = when(pick)
	return (
		`<small>${cap(line)}</small>` +
		`<small class="keys">${t('hud.respawn.foldedKeys', { n: pick.options.length })}</small>` +
		`<small class="keys">${t('hud.respawn.end')}</small>`
	)
}
