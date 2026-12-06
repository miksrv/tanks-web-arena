import * as THREE from 'three'
import { BREAKTHROUGH, FRONTLINE, POINTS } from '../../config'
import { shuffled } from '../../core/math'
import type { LayoutTarget } from './layout'
import type { NeutralPoint, Point, PointPlace } from './types'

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
 * A breakthrough's sector points: evenly spaced on the line from bases[0] to bases[1], as the map's neutral circles.
 * The town stands at the middle one (the middle lane runs through it); every other is a place of its own kind.
 * Returns the point the town stands at.
 */
export function layBreakthrough(t: LayoutTarget): Point {
	const [W, E] = t.bases
	const n = BREAKTHROUGH.sectors
	const kinds = shuffled([...FLANK_PLACES], t.flankRnd)
	const mid = (n - 1) >> 1
	for (let k = 0; k < n; k++) {
		const f = (k + 1) / (n + 1)
		const p: Point & { place?: PointPlace; lift?: number } = { x: W.x + (E.x - W.x) * f, z: W.z + (E.z - W.z) * f }
		const kind = k === mid ? -1 : kinds.findIndex((it) => !t.railway || it !== 'height')
		p.place = k === mid ? 'town' : kind < 0 ? 'open' : kinds.splice(kind, 1)[0]
		if (p.place === 'grove') t.forests.push({ x: p.x, z: p.z, r: POINTS.grove })
		if (p.place === 'height') p.lift = POINTS.lift
		t.neutrals[k] = p
	}
	t.anchors[1] = { ...t.neutrals[mid], fixed: true }
	return t.neutrals[mid]
}
