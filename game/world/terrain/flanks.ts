import { COAST, FLANKS } from '../../config'
import type { LayoutTarget } from './layoutTarget'
import type { LanePoint, Patch } from './types'

/**
 * Middle points of the outer roads of a map without a river: one more lane on each flank, well outside the three, so
 * a side can go round and the ground by the edge of the map is fought over. None in a frontline (its flank points are
 * already wide), over a pass (its saddles are the only ways across) or on the flank a sea takes.
 */
export function outerLanePoints(t: LayoutTarget): LanePoint[] {
	const r = t.flankRnd
	const { dx, dz, px, pz } = t.axis
	const points: LanePoint[] = []
	for (const s of [-1, 1]) {
		const v = s * (FLANKS.lane[0] + r() * (FLANKS.lane[1] - FLANKS.lane[0]))
		const u = (r() - 0.5) * FLANKS.laneAlong
		if (t.mode === 'frontline' || t.mode === 'breakthrough' || t.relief_ === 'pass') continue
		const p = { x: u * dx + v * px, z: u * dz + v * pz, fixed: true }
		if (t.seaward(p.x, p.z) <= COAST.start - FLANKS.coastClear) points.push(p)
	}
	return points
}

/** A wood at the middle of each outer lane: the way round is a hidden one. */
export function groves(t: LayoutTarget, outer: readonly LanePoint[]): Patch[] {
	const [r0, r1] = FLANKS.grove
	return outer.map((o) => ({ x: o.x, z: o.z, r: r0 + t.flankRnd() * (r1 - r0) }))
}
