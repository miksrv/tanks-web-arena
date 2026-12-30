import { COAST, ENCOUNTER, TERRAIN_GEN, WORLD_HALF } from '../../config'
import type { LayoutTarget } from './layoutTarget'
import { wayIn } from './points'
import type { LanePoint, Patch, Point } from './types'

/** An encounter's two screening woods (the first on the USSR's side) and the side its centre lane passes them. */
export interface Screens {
	woods: [Patch, Patch]
	side: 1 | -1
}

/**
 * An encounter: a wood on the straight way from each start to the point, just outside the town, the two mirrored
 * through the point so neither side has the better approach; they are added to the map's forests. Null in another
 * mode, or when either does not fit (by a base, in the sea, at the map's edge).
 */
export function encounterScreens(t: LayoutTarget): Screens | null {
	const n = t.neutrals[0]
	if (t.mode !== 'encounter' || !n) return null
	const {
		gap,
		r: [r0, r1],
	} = ENCOUNTER.screen
	const rr = r0 + t.rnd() * (r1 - r0)
	const d = TERRAIN_GEN.townRadius + 20 + gap + rr
	const woods = t.bases.map((b) => {
		const l = Math.hypot(b.x - n.x, b.z - n.z) || 1
		return { x: n.x + ((b.x - n.x) / l) * d, z: n.z + ((b.z - n.z) / l) * d, r: rr }
	}) as [Patch, Patch]
	const edge = WORLD_HALF - rr - 60
	const fits = (p: Patch) =>
		t.bases.every((b) => Math.hypot(b.x - p.x, b.z - p.z) > p.r + 90) &&
		t.seaward(p.x, p.z) < COAST.start - p.r - 30 &&
		Math.abs(p.x) < edge &&
		Math.abs(p.z) < edge
	if (!woods.every(fits)) return null
	t.forests.push(...woods)
	return { woods, side: t.rnd() < 0.5 ? 1 : -1 }
}

/**
 * Where the centre lane coming from `from` passes `wood`: off its side, the same side for both woods, so the two
 * ways in are mirrored through the point.
 */
function pastScreen(sc: Screens, wood: Patch, from: Point): Point {
	const dx = wood.x - from.x
	const dz = wood.z - from.z
	const l = Math.hypot(dx, dz) || 1
	const off = (wood.r + ENCOUNTER.screen.detour) * sc.side
	return { x: wood.x - (dz / l) * off, z: wood.z + (dx / l) * off }
}

/**
 * The encounter's centre lane (the one through the point, `mid`) bent round both woods: base, gate, past the wood,
 * in from the flank, the point, and the same way out. Null for any other lane, or with no woods.
 */
export function screenedLane(
	sc: Screens | null,
	t: LayoutTarget,
	mid: readonly LanePoint[],
	gW: Point,
	gE: Point,
): LanePoint[] | null {
	const n = t.neutrals.at(0)
	if (!sc || mid[0].x !== n?.x || mid[0].z !== n.z) return null
	const [W, E] = t.bases
	// Past the wood, then in along the street, clear of the quarter round the point. `wayIn` looks from the point back
	const near = (team: 0 | 1) => wayIn(t, team, -sc.side)[1]
	return [W, gW, pastScreen(sc, sc.woods[0], W), near(0), ...mid, near(1), pastScreen(sc, sc.woods[1], E), gE, E]
}
