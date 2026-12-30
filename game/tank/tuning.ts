import { DRIVE } from '../config'
import { AXIS_IDS, TUNING, type AxisEnd, type AxisId, type Build, type TunedStat } from '../config/progress'
import type { TankDef } from '../config/types'

/** What a step of `axis` does toward the end `step` points at (its sign: over 0 the first end, `plus`). */
export const endOf = (axis: AxisId, step: number): AxisEnd => TUNING.axes[axis][step > 0 ? 'plus' : 'minus']

/** × each tuned number of a vehicle with this build (1: as built). */
export function tuningOf(build: Build): Record<TunedStat, number> {
	const m: Record<TunedStat, number> = {
		aimTime: 1,
		dispersion: 1,
		aimSpread: 1,
		turretTurn: 1,
		reload: 1,
		crit: 1,
		speed: 1,
		accel: 1,
		hullTurn: 1,
		shift: 1,
		viewRange: 1,
		camo: 1,
	}
	for (const axis of AXIS_IDS) {
		const steps = build[axis] ?? 0
		if (!steps) continue
		const effects = endOf(axis, steps)
		for (const stat of Object.keys(effects) as TunedStat[]) m[stat] *= 1 + (effects[stat] ?? 0) * Math.abs(steps)
	}
	return m
}

/**
 * The vehicle with a build laid on it: a `TankDef` of its own, which the simulation drives as any other (the
 * browser's and the ranked server's alike). A build of no steps is the vehicle itself.
 */
export function tuned(def: TankDef, build: Build | null | undefined): TankDef {
	if (!build || !AXIS_IDS.some((a) => build[a])) return def
	const m = tuningOf(build)
	return {
		...def,
		build,
		speed: def.speed * m.speed,
		reverse: def.reverse * m.speed,
		accel: def.accel * m.accel,
		hullTurn: def.hullTurn * m.hullTurn,
		turretTurn: def.turretTurn * m.turretTurn,
		viewRange: def.viewRange * m.viewRange,
		camo: Math.min(1, def.camo * m.camo),
		aimSpread: (def.aimSpread ?? DRIVE.aimSpread[def.role]) * m.aimSpread,
		crit: m.crit,
		shift: m.shift,
		gun: {
			...def.gun,
			reload: def.gun.reload * m.reload,
			dispersion: def.gun.dispersion * m.dispersion,
			aimTime: def.gun.aimTime * m.aimTime,
		},
	}
}
