import type { Nation, Role, TankDef } from '../types'
import { GERMANY_TANKS } from './germany'
import { USSR_TANKS } from './ussr'

// One file per vehicle (`ussr/t34_85.ts`, `germany/tiger.ts`, …) holds its numbers and its silhouette. To add a
// vehicle, copy the closest one, give it a new id and list it in its nation's `index.ts` where the garage should show it.

const LIST = [...USSR_TANKS, ...GERMANY_TANKS]

export const TANKS: Record<string, TankDef> = Object.fromEntries(LIST.map((d) => [d.id, d]))

/** Classes in garage order: tanks from light to heavy, then tank destroyers, then artillery. */
export const ROLE_ORDER: Role[] = ['light', 'medium', 'heavy', 'td', 'spg']

/** Every vehicle id by class and, within a class, in the order of its nation's list (families together). */
export const TANK_IDS = LIST.slice()
	.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || LIST.indexOf(a) - LIST.indexOf(b))
	.map((d) => d.id)
/** A nation's vehicles in garage order. */
export const tanksOf = (n: Nation) => TANK_IDS.filter((id) => TANKS[id].nation === n)

/** The vehicle the garage opens on for each nation. */
export const DEFAULT_TANK: Record<Nation, string> = { ussr: 't34_85', germany: 'pz4h' }
