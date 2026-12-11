import * as THREE from 'three'
import { DRIVE, SIGHT, SPOTTING, type TankDef } from '../config'
import type { Tank } from './tank'

// The gun sight of a vehicle: how many steps it has and what each magnifies (`TankDef.sight`, `SIGHT`), what the crew
// sees looking through it, and how fine a tank destroyer lying in wait is laid.

/** Steps of the vehicle's gun sight: one for a tank, more for a tank destroyer, none with an artillery view. */
export const sightSteps = (def: TankDef) => (def.sight ? SIGHT.steps[def.role] : 0)

/** Magnification of step `step` (from 1) of the vehicle's sight. */
export const sightZoom = (def: TankDef, step: number) => (def.sight ?? 1) * SIGHT.zoom[step - 1]

/** The strongest magnification the vehicle has; 0 with no sight. */
export const sightTop = (def: TankDef) => (def.sight ? sightZoom(def, sightSteps(def)) : 0)

/** What looking through the sight does to the view: the number of `by` for the tank's step, 1 out of the sight. */
const through = (by: readonly number[], me: Tank) => (me.sightStep ? by[me.sightStep - 1] : 1)

/**
 * View range now: the vehicle's, the weather's share of it, farther through the gun sight, no farther than the haze,
 * less with the commander wounded.
 */
export function viewRange(me: Tank): number {
	return Math.min(me.def.viewRange * me.viewMult * through(SIGHT.range, me), me.viewCap) * me.crew.view
}

/** Half of the view sector now, rad: the vehicle's, narrower through the gun sight. */
export function viewHalf(me: Tank): number {
	const sector = me.def.viewSector ?? SPOTTING.sector[me.def.role]
	return ((sector * Math.PI) / 360) * through(SIGHT.sector, me)
}

/**
 * The gun's dispersion fully aimed, m at 100 m: the gun's own, and a little finer for a tank destroyer lying in wait,
 * once its hull has not moved for a while (`DRIVE.tdStill`).
 */
export function laid(me: Tank): number {
	const { dispersion } = me.def.gun
	if (me.def.role !== 'td') return dispersion
	const { time, dispersion: still } = DRIVE.tdStill
	return dispersion * (1 - (1 - still) * THREE.MathUtils.smoothstep(me.stillTime, time[0], time[1]))
}
