import { MEDALS } from '../config'
import type { Tank } from '../tank/tank'
import type { Match } from './match'

export interface Medal {
	name: string
	/** What it was for, shown under the name. */
	why: string
}

/** Battle medals for the player, WoT-style, from the battle's stats (scaled to 7 × 7). */
export function awardMedals(player: Tank, tanks: readonly Tank[], match: Match): Medal[] {
	const s = player.stats
	const won = match.winner === player.team
	const top = Math.max(...tanks.map((t) => t.damageDealt))
	const out: Medal[] = []
	const add = (on: boolean, name: string, why: string) => on && out.push({ name, why })
	// A frontline's tanks come back and so do their targets: every count there is worth half
	const front = match.mode === 'frontline' || match.mode === 'breakthrough'
	const k = front ? MEDALS.frontlineScale : 1
	const stand = match.lastStand(player)
	add(won && stand >= 3, 'Медаль Колобанова', `победа в одиночку против ${stand}`)
	add(player.kills >= 3 * k, 'Воин', `уничтожено ${player.kills}`)
	add(player.damageDealt >= 1000 * k && player.damageDealt >= top, 'Основной калибр', 'больше всех урона в бою')
	add(s.longPens >= 4 * k, 'Снайпер', `${s.longPens} пробитий с 250 м и дальше`)
	add(player.spots >= 4 * k, 'Разведчик', `обнаружено ${player.spots}`)
	add(s.assist >= 800 * k, 'Поддержка', `урон по засвету ${Math.round(s.assist)}`)
	add(s.blocked >= 1200 * k && s.blockedHits >= 6 * k, 'Стальная стена', `заблокировано ${Math.round(s.blocked)}`)
	if (front) add(s.capture >= MEDALS.frontlineCapture && won, 'Захватчик', `очков захвата ${Math.round(s.capture)}`)
	else add(s.capture >= 50 && won && match.outcome === 'capture', 'Захватчик', 'база взята')
	add(s.defense >= 40 * k, 'Защитник', `сбито очков захвата ${Math.round(s.defense)}`)
	add(s.crits >= 4 * k, 'Мастер критов', `критических попаданий ${s.crits}`)
	add(front && won && player.deaths === 0 && player.damageDealt > 0, 'Несокрушимый', 'победа без единой потери')
	return out
}
