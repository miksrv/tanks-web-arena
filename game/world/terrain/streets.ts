import { COAST, DISTRICTS, QUARTER, STREETS } from '../../config'
import { stripDist } from './districts'
import type { LayoutTarget } from './layoutTarget'
import { besideRails, comersIn, hasQuarter, towardBase } from './points'
import type { LanePoint, Lot, Point, Settlement } from './types'

/** Offsets (along, across) in a settlement's frame → world: `along` runs with its main street. */
const frame = (s: Settlement) => {
	const c = Math.cos(s.rot)
	const n = Math.sin(s.rot)
	return (a: number, q: number): Point => ({ x: s.x + c * a - n * q, z: s.z + n * a + c * q })
}

/**
 * The way out of `s` along one of its two streets that is nearest the way to `p`: a point `r` m from its middle.
 * `railway`: it lies on the main street, whose way out is then beside the line, on the side of `p` (`besideRails`).
 */
export function streetEnd(s: Settlement, p: Point, r: number, railway: LayoutTarget['railway'] = null): LanePoint {
	const c = Math.cos(s.rot)
	const n = Math.sin(s.rot)
	const a = (p.x - s.x) * c + (p.z - s.z) * n
	const q = -(p.x - s.x) * n + (p.z - s.z) * c
	const at = frame(s)
	const out = (off: number) => at(Math.sign(a) * r, off)
	const along = Math.abs(q) > 1 ? besideRails(railway, out, Math.sign(q)) : out(0)
	return { ...(Math.abs(a) >= Math.abs(q) ? along : at(0, Math.sign(q) * r)), fixed: true }
}

/**
 * A road or a lane through the middle of the town keeps to its streets: its points next to the middle are moved to
 * where the street ends, so it runs straight between the houses; where the next one is far off, a road (`isRoad`) gets
 * one more there (a lane keeps its number of points). Not on a river (the bridge has its own line).
 */
export function alongStreets(t: LayoutTarget, path: readonly LanePoint[], isRoad = false): LanePoint[] {
	const out = path.slice()
	const town = t.settlements.find((s) => s.kind === 'town')
	if (!town || t.hasRiver) return out
	const i = out.findIndex((p) => Math.hypot(p.x - town.x, p.z - town.z) < 2)
	if (i < 0) return out
	out[i] = { x: out[i].x, z: out[i].z, fixed: true }
	for (const k of [i + 1, i - 1]) {
		const p = out.at(k)
		if (k < 0 || !p) continue
		const d = Math.hypot(p.x - town.x, p.z - town.z)
		if (d < town.r * 0.4) continue
		// An airfield has no street over its runway: the road finds its own way round (`roundRunways`)
		if (town.strip && stripDist(town.strip, p.x, p.z) < Math.hypot(p.x - town.x, p.z - town.z)) continue
		const onRails = hasQuarter(t.mode) || town.variant === 'station'
		const end = streetEnd(town, p, town.r + 5, onRails ? t.railway : null)
		if (d <= town.r * 1.4) out[k] = end
		else if (isRoad) out.splice(Math.max(k, i), 0, end)
	}
	return out
}

/** The streets of every settlement, and the lots along them. After the roads: a street is left out where one runs. */
export function layStreets(t: LayoutTarget) {
	for (const s of t.settlements) {
		if (s.variant === 'airfield') s.lots = airfield(t, s)
		else if (s.variant === 'station') s.lots = station(t, s)
		else if (s.kind === 'town') s.lots = town(t, s)
		else if (s.variant === 'village') s.lots = village(t, s)
	}
	t.streets.buildGrid()
}

/** A street from `a` to `b`: the pieces of it on dry ground, off the railway and not on a road already there. */
function street(t: LayoutTarget, a: Point, b: Point) {
	const l = Math.hypot(b.x - a.x, b.z - a.z)
	const n = Math.max(1, Math.round(l / 3))
	const free = (p: Point) =>
		(!t.railway || t.railway.dist(p.x, p.z) > 8) &&
		Math.abs(t.river.dist(p.x, p.z)) > t.riverWidth / 2 + 14 &&
		t.seaward(p.x, p.z) < COAST.start - 25 &&
		t.roads.dist(p.x, p.z) > 2
	let run: Point[] = []
	const end = () => {
		if (run.length > 3) t.streets.add(run)
		run = []
	}
	for (let i = 0; i <= n; i++) {
		const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
		if (free(p)) run.push(p)
		else end()
	}
	end()
}

/** Lots along one side of a street: evenly between the ways across it at `gaps` (offsets along), `pitch` m apart. */
function row(
	at: (a: number, q: number) => Point,
	rot: number,
	{
		q,
		side,
		half,
		gaps,
		pitch,
		empty,
	}: { q: number; side: number; half: number; gaps: number[]; pitch: number; empty: number },
): Lot[] {
	const lots: Lot[] = []
	const ends = [-half, ...gaps.filter((g) => Math.abs(g) < half).sort((a, b) => a - b), half]
	for (let i = 0; i + 1 < ends.length; i++) {
		const from = ends[i] + (i ? 5.5 : 0)
		const to = ends[i + 1] - (i + 2 < ends.length ? 5.5 : 0)
		const n = Math.floor((to - from) / pitch + 0.15)
		for (let k = 0; k < n; k++) {
			const p = at(from + ((k + 0.5) * (to - from)) / n, q)
			lots.push({ ...p, along: rot, nx: -Math.sin(rot) * side, nz: Math.cos(rot) * side, empty })
		}
	}
	return lots
}

/**
 * A town, a factory or the village of a point: streets along the main one, `STREETS[variant].block` m apart, with
 * staggered lanes across. Toward the start of whoever drives into a point it is deeper and stands full (`QUARTER`).
 */
function town(t: LayoutTarget, s: Settlement): Lot[] {
	const r = t.flankRnd
	const { edge } = STREETS
	const { block, front, pitch, cross, empty } =
		STREETS[s.variant === 'ruins' || s.variant === 'factory' ? s.variant : 'village']
	const at = frame(s)
	const quarter = hasQuarter(t.mode)
	// Which sides of the main street look toward a start
	const across = { x: -Math.sin(s.rot), z: Math.cos(s.rot) }
	const starts = quarter
		? comersIn(t).map((c) => {
				const u = towardBase(t, c)
				return Math.sign(u.x * across.x + u.z * across.z)
			})
		: []
	// The railway runs along the main street of a point's town: a street on each side of it instead
	const first = quarter && t.railway ? STREETS.rail : 0
	const reach = (q: number) => (quarter ? QUARTER.half : Math.sqrt(Math.max(0, (s.r - 4) ** 2 - q * q)))
	const lots: Lot[] = []
	for (const side of [1, -1]) {
		const hides = starts.includes(side)
		const blocks = hides && t.mode === 'assault' ? QUARTER.blocks.assault : QUARTER.blocks.encounter
		const share = hides ? QUARTER.empty : empty
		const shift = (r() - 0.5) * 8
		/** The lanes across block `k` (1: the one on the main street): the next block's end at the middle of its houses. */
		const lanes = (k: number) => (k % 2 ? [-0.5, 0.5] : [-0.75, 0.25, 1.25]).map((g) => g * cross + shift)
		for (let k = 0; k <= blocks; k++) {
			const q = side * (first + k * block)
			const half = reach(q)
			if (k > 0 || first || side > 0) street(t, at(-half, q), at(half, q))
			/** The ways across the row at `fq`: the block's lanes, and a road that cuts through. */
			const gaps = (own: number[], fq: number) => {
				const mid = at(0, fq)
				return t.roads.dist(mid.x, mid.z) < 8 && !own.some((g) => Math.abs(g) < 9) ? [...own, 0] : own
			}
			if (k > 0) {
				const from = side * (first + (k - 1) * block)
				const inside = lanes(k).filter((g) => Math.abs(g) < half - 4)
				for (const g of inside) street(t, at(g, from), at(g, q))
				const fq = q - side * front
				lots.push(...row(at, s.rot, { q: fq, side: -side, half, gaps: gaps(inside, fq), pitch, empty: share }))
			}
			// Past the last street of an assault's quarter there is the open field
			if (k === blocks && blocks > 1) continue
			const fq = q + side * front
			const next = k < blocks ? lanes(k + 1) : []
			const outer = k < blocks ? half : Math.min(half, reach(fq + side * 10))
			lots.push(
				...row(at, s.rot, {
					q: fq,
					side,
					half: outer,
					gaps: gaps(next, fq),
					pitch,
					empty: k < blocks ? share : Math.max(share, edge),
				}),
			)
		}
	}
	return lots
}

/** An airfield: the road along the front of its hangars, and one from it back to the barracks. None to the runway. */
function airfield(t: LayoutTarget, s: Settlement): Lot[] {
	const at = frame(s)
	const side = s.side ?? 1
	street(t, at(-s.r, 0), at(s.r, 0))
	street(t, at(0, 0), at(0, -side * (s.r - 8)))
	return []
}

/** A station: a street behind the station building with houses along its far side, and a way across the lines. */
function station(t: LayoutTarget, s: Settlement): Lot[] {
	const at = frame(s)
	const side = s.side ?? 1
	const { street: back, track, lines } = DISTRICTS.station
	const { front, pitch } = STREETS.village
	const half = s.r - 15
	street(t, at(-half, -side * back), at(half, -side * back))
	street(t, at(0, -side * back), at(0, side * (track * lines[1] + 22)))
	return row(at, s.rot, { q: -side * (back + front), side: -side, half, gaps: [0], pitch, empty: 0.4 })
}

/** A village off in the country: two streets that cross in its middle, lots on both sides of each. */
function village(t: LayoutTarget, s: Settlement): Lot[] {
	const { front, pitch } = STREETS.village
	const lots: Lot[] = []
	STREETS.villageHalf.forEach((half, i) => {
		const rot = s.rot + (i * Math.PI) / 2
		const at = frame({ ...s, rot })
		street(t, at(-half, 0), at(half, 0))
		for (const side of [1, -1]) {
			// The corner lots are the longer street's
			const gaps = i ? [-15, 0, 15] : [0]
			lots.push(...row(at, rot, { q: side * front, side, half, gaps, pitch, empty: 0 }))
		}
	})
	return lots
}
