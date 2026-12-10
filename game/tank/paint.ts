import { TANK_PAINT, type PaintId, type PaintSeason, type TankDef } from '../config'

// Which paint a vehicle wears while players cannot choose one: the rules of `TANK_PAINT.byNation`.

/** The paint the garage shows a vehicle in: its own, or its nation's. */
export function defaultPaint(def: TankDef): PaintId {
	return def.paint ?? TANK_PAINT.byNation[def.nation].default
}

/** The paint a vehicle goes into a battle in on a map of that season. */
export function battlePaint(def: TankDef, season: PaintSeason): PaintId {
	const rules = TANK_PAINT.byNation[def.nation]
	return def.paint ?? rules[season] ?? rules.default
}
