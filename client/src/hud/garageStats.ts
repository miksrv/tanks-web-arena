import { DEFAULT_TANK, HUD, TANKS, tanksOf, type Nation, type TankDef } from '@game/config'
import { sightTop } from '@game/tank/sight'
import { t } from '../i18n'

/**
 * The selected vehicle's numbers as bars: [label, value, the value of a full bar, the number shown]. The last is the
 * gun sight at its strongest (a tank destroyer's last step), shown as «×3,8»; 0 for a vehicle with none, whose row
 * is hidden.
 */
export function statRows(d: TankDef): [string, number, number, number][] {
	const max = HUD.garage.statMax
	const dmg = d.gun.dmg * (d.gun.salvo ?? 1)
	const sight = sightTop(d)
	return [
		[t('garage.stats.hp'), d.hp, max.hp, d.hp],
		[t('garage.stats.speed'), d.speed, max.speed, Math.round(d.speed * 3.6)],
		[t('garage.stats.pen'), d.gun.pen, max.pen, d.gun.pen],
		[t('garage.stats.dmg'), dmg, max.dmg, dmg],
		[t('garage.stats.armor'), d.armor.front, max.armor, d.armor.front],
		[t('garage.stats.sight'), sight, max.sight, sight],
	]
}

/** The row of the gun sight among `statRows`. */
export const SIGHT_ROW = 5

/** How long a bar and its number take to reach a newly selected vehicle's value, s (the bar's transition in CSS too). */
export const STAT_TWEEN = 0.35

/** How long a closed vehicle's card lies turned over, ms. */
export const GARAGE_FLIP_MS = 5000

/**
 * The vehicle the garage opens a nation on: the usual one if the player has it (`opened`), else their first medium
 * tank, else the first vehicle they have.
 */
export function homeVehicle(nation: Nation, opened: (id: string) => boolean): string {
	const mine = tanksOf(nation).filter(opened)
	const usual = DEFAULT_TANK[nation]
	return mine.includes(usual) ? usual : (mine.find((id) => TANKS[id].role === 'medium') ?? mine[0] ?? usual)
}
