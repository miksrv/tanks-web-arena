import type { ShapeDef } from '../types'

// Vehicles of one family are put together from shared parts, each defined once in its nation's folder and spread into
// the vehicle's `shape`: a chassis (`ussr/t34Hull.ts`, `germany/pz4Chassis.ts`, …), what stands on it
// (`ussr/casemate152.ts`), and the gun's numbers (`GUNS` in `../guns.ts`). A vehicle's own file then holds only what
// is its own. A variant of a vehicle (Pz. IV J, StuG III F, KV-1 753(r)) spreads the whole vehicle it comes from.

/** The lower part: the hull box's footprint, the height of the running gear and the running gear itself. */
export type Chassis = Pick<ShapeDef, 'hullL' | 'hullW' | 'trackH' | 'running'>

/** A chassis with its upper hull: everything under the turret ring. */
export type Hull = Chassis & Pick<ShapeDef, 'hullH' | 'hullLook'>

/** What stands on the hull: the turret or casemate box and its look. */
export type Superstructure = Pick<ShapeDef, 'turret' | 'tW' | 'tL' | 'tH' | 'tZ' | 'openTop' | 'turretLook'>
