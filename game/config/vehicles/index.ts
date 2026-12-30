import { TUNING } from '../progress'
import type { Nation, Role, TankDef } from '../types'
// [air] import { PLANES } from './air'
import { GERMANY_TANKS } from './germany'
import { USSR_TANKS } from './ussr'

// One file per vehicle (`ussr/t34_85.ts`, `germany/tiger.ts`, …) holds its numbers and its silhouette. To add a
// vehicle, copy the closest one, give it a new id and list it in its nation's `index.ts` where the garage should show it.

// A vehicle as built is a little short of what its file gives (`TUNING.stock`): tuning takes it there and beyond
const LIST = [...USSR_TANKS, ...GERMANY_TANKS].map((d): TankDef => ({
	...d,
	turretTurn: d.turretTurn * TUNING.stock.turretTurn,
}))

// [no-air] begin
export const TANKS: Record<string, TankDef> = Object.fromEntries(LIST.map((d) => [d.id, d]))
// [no-air] end
// [air] export { PLANES } from './air'
// [air]
// [air] // The aircraft are vehicles too (looked up by id, online as well), but no list of the garage's has them
// [air] export const TANKS: Record<string, TankDef> = Object.fromEntries(
// [air] 	[...LIST, ...Object.values(PLANES)].map((d) => [d.id, d]),
// [air] )

/** Classes in garage order: tanks from light to heavy, then tank destroyers, then artillery. */
const ROLE_ORDER: Role[] = ['light', 'medium', 'heavy', 'td', 'spg']

/** Every vehicle id by class and, within a class, in the order of its nation's list (families together). */
const TANK_IDS = LIST.slice()
	.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || LIST.indexOf(a) - LIST.indexOf(b))
	.map((d) => d.id)
/** A nation's vehicles in garage order (none hidden: `TankDef.hidden`). */
export const tanksOf = (n: Nation) => TANK_IDS.filter((id) => TANKS[id].nation === n && !TANKS[id].hidden)
/** A vehicle the game offers: one it has, and not hidden. */
export const offered = (id: string) => Object.hasOwn(TANKS, id) && !TANKS[id].hidden

/** The vehicle the garage opens on for each nation. */
export const DEFAULT_TANK: Record<Nation, string> = { ussr: 't34_85', germany: 'pz4h' }
