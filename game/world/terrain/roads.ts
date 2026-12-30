import { COAST, DISTRICTS, ROADS, STREETS, WORLD, WORLD_HALF } from '../../config'
import { roundRunways } from './districts'
import type { LayoutTarget } from './layoutTarget'
import { smoothPath } from './smoothPath'
import { alongStreets, streetEnd } from './streets'
import type { LanePoint, Point } from './types'

/** Where a road leaves the map: from its last point in the open to the tunnel portal in the mountains. */
export type RoadExit = [ax: number, az: number, bx: number, bz: number]

/** Distance to the nearest of the `exits` (the mountains are cut back along a road on its way to the tunnel). */
export function exitDist(exits: readonly RoadExit[], x: number, z: number): number {
	let best = Infinity
	for (const [ax, az, bx, bz] of exits) {
		const dx = bx - ax
		const dz = bz - az
		const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
		best = Math.min(best, Math.hypot(x - (ax + dx * k), z - (az + dz * k)))
	}
	return best
}

/**
 * The highway's points: from one end of the map to the other past both bases, `main` being the lane through the town.
 * Not so where a quarter hides the point from whoever drives in: no road runs from their start straight into it.
 * An assault's comes from the defenders' end only; an encounter has none where the road across (`joined`) or the railway along the street serves.
 */
function highway(
	t: LayoutTarget,
	main: readonly LanePoint[],
	byW: Point,
	byE: Point,
	joined: boolean,
	out: (p: Point, ux: number, uz: number) => Point,
): Point[] | null {
	const { dx, dz } = t.axis
	if (t.mode === 'encounter' && (joined || t.railway)) return null
	if (t.mode !== 'assault') return [out(byW, -dx, -dz), byW, ...main.slice(2, -2), byE, out(byE, dx, dz)]
	const town = t.settlements[0]
	const k = Math.floor(main.length / 2)
	const f = t.defender === 0 ? -1 : 1
	const rear = f > 0 ? main.slice(k, -2) : main.slice(2, k + 1).reverse()
	const start = f > 0 ? byE : byW
	const way = [...rear, start, out(start, dx * f, dz * f)]
	// It joins the road across; without one a ridge is in the way (a pass) and it ends in the town, or a railway
	// runs along the main street: over it to the street on its other side, and no farther
	if (joined || !t.railway) return way
	return [streetEnd({ ...town, r: 0 }, { x: town.x - dx * f, z: town.z - dz * f }, STREETS.rail), ...way]
}

/**
 * The roads of a map. They are the country's, not the battle's: a highway through the town that comes in over the
 * edge of the map and leaves over the other, a road across it from flank to flank on a map without a river or a
 * railway, a road to every other bridge, and a lane from each village to the nearest of them. The bots' lanes
 * (`tracks`) run base to base on their own and are not painted.
 */
export function layRoads(t: LayoutTarget) {
	const r = t.flankRnd
	const { dx, dz, px, pz } = t.axis
	const [W, E] = t.bases
	const across = (p: Point) => p.x * px + p.z * pz
	const plain = (p: Point): Point => ({ x: p.x, z: p.z })
	/** The point where the way from `p` along (ux, uz) meets its tunnel in the mountains; the leg is kept as an exit. */
	const out = (p: Point, ux: number, uz: number): Point => {
		const reach = WORLD_HALF - WORLD.mountainBand + ROADS.tunnel.depth
		const k = Math.min(
			ux ? (reach - Math.sign(ux) * p.x) / Math.abs(ux) : Infinity,
			uz ? (reach - Math.sign(uz) * p.z) / Math.abs(uz) : Infinity,
		)
		const e = { x: p.x + ux * k, z: p.z + uz * k }
		t.roadExits.push([p.x, p.z, e.x, e.z])
		return e
	}

	// The highway: along the lane through the town (the middle one when the town stands aside), past both bases
	const town = t.settlements.find((s) => s.kind === 'town')
	const mid = (lane: LanePoint[]) => lane[Math.floor(lane.length / 2)]
	const off = (lane: LanePoint[]) =>
		town ? Math.min(...lane.map((p) => Math.hypot(p.x - town.x, p.z - town.z))) : Math.abs(across(mid(lane)))
	const main = t.lanes.reduce((a, b) => (off(b) < off(a) ? b : a))
	const side = r() < 0.5 ? 1 : -1
	const by = (b: Point): Point => ({ x: b.x + px * side * ROADS.bypass, z: b.z + pz * side * ROADS.bypass })
	const byW = by(W)
	const byE = by(E)
	const over = !t.railway && t.relief_ !== 'pass' // a road across the map, below
	const joined = over && !t.hasRiver
	const way = highway(t, main, byW, byE, joined, out)
	const round = (path: LanePoint[]) => roundRunways(t.settlements, path)
	if (way) t.roads.add(smoothPath(round(alongStreets(t, way, true)), 12))

	/** The nearest point of the roads laid so far on the same bank as `p`, and how far it is. */
	const nearest = (p: Point): { at: Point | null; d: number } => {
		let at: Point | null = null
		let d = Infinity
		for (const path of t.roads.paths) {
			for (const q of path) {
				const dd = Math.hypot(q.x - p.x, q.z - p.z)
				if (dd < d && t.river.side(q.x, q.z) === t.river.side(p.x, p.z)) [at, d] = [q, dd]
			}
		}
		return { at, d }
	}

	if (t.hasRiver) {
		// Every other bridge, the nearest to the highway first: a road from the nearest road on one bank to the nearest
		// on the other
		const bridges = t.lanes.filter((l, i) => l !== main && t.crossings[i].kind === 'bridge')
		for (const lane of bridges.sort((a, b) => off(a) - off(b))) {
			const span = lane.slice(3, -3)
			const from = nearest(span[0]).at
			const to = nearest(span[span.length - 1]).at
			t.roads.add(smoothPath([...(from ? [from] : []), ...span, ...(to ? [to] : [])], 12))
		}
	} else if (over) {
		// The road across: through the middle of every lane, from one flank over the edge of the map to the other
		const mids = t.lanes.map((l) => plain(mid(l))).sort((a, b) => across(a) - across(b))
		const cross: Point[] = []
		mids.forEach((p, i) => {
			if (i > 0) {
				const q = mids[i - 1]
				const bend = (r() - 0.5) * ROADS.wander
				cross.push({ x: (p.x + q.x) / 2 + dx * bend, z: (p.z + q.z) / 2 + dz * bend })
			}
			cross.push(p)
		})
		// A flank that runs into the sea: the road ends on the beach
		const end = (p: Point, s: number): Point => {
			const sea = t.seaward(p.x + px * s, p.z + pz * s) > t.seaward(p.x, p.z)
			if (!sea) return out(p, px * s, pz * s)
			const k = COAST.start + ROADS.beach - t.seaward(p.x, p.z)
			return { x: p.x + px * s * k, z: p.z + pz * s * k }
		}
		const flanks = [end(mids[0], -1), ...cross, end(mids[mids.length - 1], 1)]
		t.roads.add(smoothPath(round(alongStreets(t, flanks, true)), 12))
	}

	// Village lanes: to the nearest road, when one is near and no base, circle or river lies between
	for (const v of t.settlements) {
		// …and from a quarry: its stone was carted out
		if (v.kind !== 'village' || (v.variant !== 'village' && v.variant !== 'quarry')) continue
		const { at: near, d } = nearest(v)
		if (!near || d < v.r * 0.8 || d > ROADS.villageReach) continue
		const at = (k: number): Point => ({ x: v.x + (near.x - v.x) * k, z: v.z + (near.z - v.z) * k })
		const steps = [0.2, 0.4, 0.6, 0.8].map(at)
		// A bend of the river between the two (they are on one bank, the straight line may not be)
		const bank = t.river.side(v.x, v.z)
		if (t.hasRiver && steps.some((p) => t.river.side(p.x, p.z) !== bank)) continue
		if (
			steps.some((p) =>
				[...t.bases, ...t.neutrals].some((b) => Math.hypot(b.x - p.x, b.z - p.z) < ROADS.baseClear),
			)
		)
			continue
		const bend = (r() - 0.5) * d * 0.3
		const m = at(0.5)
		// Out of the village along its street
		// …a quarry's ends at its rim
		const lane: LanePoint[] = [
			...(v.variant === 'quarry' ? [] : [{ ...plain(v), fixed: true }]),
			streetEnd(v, near, v.variant === 'quarry' ? v.r * DISTRICTS.quarry.rim : v.r),
			{ x: m.x - ((near.z - v.z) / d) * bend, z: m.z + ((near.x - v.x) / d) * bend },
			near,
		]
		t.roads.add(smoothPath(round(lane), 12))
	}
	t.roads.buildGrid()
}
