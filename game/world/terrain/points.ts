import * as THREE from 'three'
import { ASSAULT, BREAKTHROUGH, COAST, FRONTLINE, POINTS, STREETS, type BattleMode } from '../../config'
import { shuffled } from '../../core/math'
import { breakthroughCorner } from './bases'
import type { LayoutTarget } from './layoutTarget'
import type { LanePoint, NeutralPoint, Point, PointPlace } from './types'

/**
 * m a height's hill adds to the ground at (x, z): `lift` at the point, falling off to nothing at `POINTS.hill`, with
 * no flat top of its own (the flag's pad is levelled on it). 0 for a point that is not a height.
 */
export function hillAt(n: NeutralPoint, x: number, z: number): number {
	if (!n.lift) return 0
	return n.lift * (1 - THREE.MathUtils.smoothstep(Math.hypot(x - n.x, z - n.z), 0, POINTS.hill))
}

/** Inside the circle of a point in a grove: a clearing, the wood stands round it, so a tank can drive up to the flag. */
export const inGroveCircle = (neutrals: readonly NeutralPoint[], x: number, z: number) =>
	neutrals.some((n) => n.place === 'grove' && Math.hypot(x - n.x, z - n.z) < POINTS.radius)

/** What a flank point can be (the middle one, when the town is not on it, is open ground or a height). */
const FLANK_PLACES: readonly PointPlace[] = ['hamlet', 'church', 'yard', 'height', 'grove']

/**
 * A frontline's three middle points, from one flank to the other, as the map's neutral circles and lane anchors.
 * `onLine(v)`: the point `v` metres along the line equally far from both bases. On half of the maps the flank points
 * leave that line, one toward each base: each side then has a near point to hold and a far one to take. The town
 * stands at the middle point or, on some maps, at a flank one; every other point is a place of its own kind, so no
 * two are fought over the same way. Returns the point the town stands at.
 */
export function layFrontline(t: LayoutTarget, onLine: (v: number) => Point): Point {
	const r = t.flankRnd
	const { dx, dz } = t.axis
	const pass = t.relief_ === 'pass'
	const spread = pass || t.seaward(0, 0) !== -Infinity ? FRONTLINE.spreadTight : FRONTLINE.spread
	// Every roll is made on every map, so one choice never shifts the others
	const staggered = r() < POINTS.staggerChance
	const lean = r() < 0.5 ? 1 : -1
	const townOut = r() < POINTS.townFlankChance
	const coin = r() < 0.5
	const middle: PointPlace = r() < 0.5 ? 'height' : 'open'
	const kinds = shuffled([...FLANK_PLACES], r)
	// A pass has its saddles on the line: the points stay in them
	const k = staggered && !pass ? lean * POINTS.stagger : 0
	;[-1, 0, 1].forEach((side, i) => {
		const p = onLine(side * spread)
		t.neutrals[i] = { x: p.x - dx * side * k, z: p.z - dz * side * k }
		t.anchors[i] = { ...t.neutrals[i], fixed: true }
	})
	// The town moves to the flank away from any sea
	const [a, , b] = t.neutrals
	const sea = t.seaward(a.x, a.z) - t.seaward(b.x, b.z)
	const flank = sea === 0 || Number.isNaN(sea) ? (coin ? 0 : 2) : sea < 0 ? 0 : 2
	const townAt = townOut ? flank : 1
	// No height where a railway would have to cut through it
	const fits = (p: Point, place: PointPlace) =>
		place !== 'height' || !t.railway || t.railway.dist(p.x, p.z) > POINTS.railClear
	// The middle point first: a flank never repeats it
	for (const i of [1, 0, 2]) {
		const p = t.neutrals[i]
		if (i === townAt) p.place = 'town'
		else if (i === 1) p.place = fits(p, middle) ? middle : 'open'
		else p.place = kinds.find((kind) => fits(p, kind) && !t.neutrals.some((o) => o.place === kind))
		if (p.place === 'grove') t.forests.push({ x: p.x, z: p.z, r: POINTS.grove })
		if (p.place === 'height') p.lift = POINTS.lift
	}
	return t.neutrals[townAt]
}

/**
 * An assault's point: on the way between the bases, `ASSAULT.shift` m from `middle` (the point between them nearest
 * the map's centre) toward the defenders' start.
 */
export function assaultPoint(t: LayoutTarget, middle: Point): Point {
	const [W, E] = t.bases
	const k = ((t.defender === 0 ? -1 : 1) * ASSAULT.shift) / (Math.hypot(E.x - W.x, E.z - W.z) || 1)
	return { x: middle.x + (E.x - W.x) * k, z: middle.z + (E.z - W.z) * k }
}

/** A mode fought for one point in the middle, hidden by a quarter of buildings (`QUARTER`). */
export const hasQuarter = (mode: BattleMode) => mode === 'assault' || mode === 'encounter'

/** The sides that drive into the point of such a mode: an assault's attack, both of an encounter. */
export const comersIn = (t: Pick<LayoutTarget, 'mode' | 'defender'>): (0 | 1)[] =>
	t.mode === 'assault' ? [t.defender === 0 ? 1 : 0] : [0, 1]

/** Unit vector from the point toward the base of `team`. */
export function towardBase(t: Pick<LayoutTarget, 'bases' | 'neutrals'>, team: 0 | 1): Point {
	const n = t.neutrals[0]
	const b = t.bases[team]
	const l = Math.hypot(b.x - n.x, b.z - n.z) || 1
	return { x: (b.x - n.x) / l, z: (b.z - n.z) / l }
}

/**
 * A point of a way that would lie on a railway along a street: the first of `at(q)`, `q` m to the `sign` side of the
 * street, that is `STREETS.rail` m clear of the line (the line is not quite straight). `at(0)` without a railway.
 */
export function besideRails(
	railway: { dist(x: number, z: number): number } | null,
	at: (q: number) => Point,
	sign: number,
): Point {
	if (!railway || !sign) return at(0)
	const { rail } = STREETS
	for (let q = rail; q < rail * 4; q += rail / 2) {
		const p = at(sign * q)
		if (railway.dist(p.x, p.z) >= rail - 1) return p
	}
	return at(sign * rail * 4)
}

/**
 * The way of `team`'s half of the centre lane into such a point: round to a flank of it and in along the street there
 * (`side`: ±1 across), not through the quarter that hides it, nor along the rails. With the same `side` the two halves mirror each other.
 */
export function wayIn(t: LayoutTarget, team: 0 | 1, side: number): [Point, Point] {
	const n = t.neutrals[0]
	const u = towardBase(t, team)
	const at = (ahead: number, off: number): Point => ({
		x: n.x + u.x * ahead - u.z * off * side,
		z: n.z + u.z * ahead + u.x * off * side,
	})
	// A railway runs along the street through the point: in beside it, on the comer's side
	return [at(120, 150), besideRails(t.railway, (ahead) => at(ahead, 115), 1)]
}

/** The centre lane comes into a point behind a quarter from a flank (away from a sea), on the half of whoever drives in. */
export function enterFromFlank(t: LayoutTarget, lane: LanePoint[]) {
	const roll = t.flankRnd() < 0.5 ? 1 : -1
	const dry = (p: Point) => t.seaward(p.x, p.z) < COAST.start - 40
	const comers = comersIn(t)
	const side = [roll, -roll].find((s) => comers.every((c) => wayIn(t, c, s).every(dry))) ?? roll
	for (const c of comers) {
		const [far, near] = wayIn(t, c, side)
		if (c === 0) lane.splice(2, 2, far, near)
		else lane.splice(-4, 2, near, far)
	}
}

/**
 * A breakthrough's sector points, as the map's neutral circles in the order from bases[0]: the bases stand in opposite
 * corners, the points in one of the other two corners, the middle of the map and the last corner, so the front runs
 * in an N (along an edge, across the middle, along the next edge). Which of the free corners comes first is rolled:
 * with the corner the attackers start from, that makes eight ways round. The town stands at the middle one; each
 * corner point is a place of its own kind. The three lanes run through the three points. Returns the town's point.
 */
export function layBreakthrough(t: LayoutTarget): Point {
	const [W, E] = t.bases
	const r = t.flankRnd
	const kinds = shuffled([...FLANK_PLACES], r)
	// The free corners: W's x with E's z, and E's x with W's z
	const first = r() < 0.5
	const sx = Math.sign(first ? W.x : E.x)
	const sz = Math.sign(first ? E.z : W.z)
	const shift = BREAKTHROUGH.middleShift
	const sites: Point[] = [
		breakthroughCorner(sx, sz, r),
		{ x: (r() - 0.5) * shift, z: (r() - 0.5) * shift },
		breakthroughCorner(-sx, -sz, r),
	]
	sites.forEach((site, k) => {
		const p: Point & { place?: PointPlace; lift?: number } = site
		const kind = k === 1 ? -1 : kinds.findIndex((it) => !t.railway || it !== 'height')
		p.place = k === 1 ? 'town' : kind < 0 ? 'open' : kinds.splice(kind, 1)[0]
		if (p.place === 'grove') t.forests.push({ x: p.x, z: p.z, r: POINTS.grove })
		if (p.place === 'height') p.lift = POINTS.lift
		t.neutrals[k] = p
		// The lane anchors lie across the axis in order (the first on its negative side)
		const across = p.x * t.axis.px + p.z * t.axis.pz
		t.anchors[k === 1 ? 1 : across < 0 ? 0 : 2] = { x: p.x, z: p.z, fixed: true }
	})
	return t.neutrals[1]
}
