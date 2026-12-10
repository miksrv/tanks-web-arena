import * as THREE from 'three'
import { RAIL, ROADS, TERRAIN_GEN, WORLD, WORLD_HALF } from '../../config'
import type { RoadExit } from './roads'
import type { Point } from './types'

const { smoothstep, clamp } = THREE.MathUtils
const { railStep: STEP, railSmooth: SMOOTH, railEndFade: END_FADE } = TERRAIN_GEN
const B = RAIL.bridge
/** Samples each side of the second smoothing, which carries the line in and out of a town (±60 m). */
const TOWN_SMOOTH = 15
/** Samples each side of the last, light smoothing over what `maxBank` and `maxCut` held back (±24 m). */
const LAST_SMOOTH = 6
/** m the floor of a cutting reaches past the crown's edge on each side. */
const CUT_FLOOR = 3.5
/** m from the centre line beyond which the railway changes nothing (the widest bank: a ramp by a bridge). */
const REACH = 60

/** Where a road or a lane crosses the line: `s` along it, `sin` of the angle between them, its way (unit). */
export interface RailCrossing {
	s: number
	sin: number
	rx: number
	rz: number
	/** A painted road (not only a bots' lane). */
	road: boolean
}

/**
 * An underpass: the line crosses a way on a girder bridge. `gap`: half the opening at the ground along the line;
 * `half`: half the deck; `top`: the rail top on it; `ground`: the ground under it.
 */
export interface RailBridge {
	s: number
	sin: number
	gap: number
	half: number
	top: number
	ground: number
}

/**
 * A straight railway on the line equally far from both bases, from mountain foot to mountain foot. Its rail top
 * follows a smoothed profile of the ground plus RAIL.bank, so it runs on an embankment over the hollows and in a
 * cutting through the rises, at street level through a town. Roads and lanes cross it on ramps; one or two of them
 * pass under it, where the line climbs onto a bridge (`settle`).
 */
export class Railway {
	/** Unit direction along the track and its normal. */
	readonly dx: number
	readonly dz: number
	/** The line: s from `s0` to `s1` (s = 0 at `origin`), from portal to portal (or to the beach of a coast). */
	readonly s0: number
	readonly s1: number
	/** Each end runs into a tunnel in the mountains (false: it ends on a coast's beach). */
	readonly tunnels: readonly [boolean, boolean]
	/** Where the line leaves the open for each tunnel, as the roads' exits: the mountains are cut back along them. */
	readonly exits: RoadExit[] = []
	/** Rail top per sample (`STEP` m apart from `s0`). */
	private profile: Float32Array
	/** The ground under the centre line per sample, as it was before the railway. */
	private natural: Float32Array
	/** 0…1 per sample: how much of a level crossing's ramp the bank's sides are there. */
	private ramp: Float32Array
	crossings: RailCrossing[] = []
	bridges: RailBridge[] = []

	/**
	 * `ground` is the natural ground height the profile follows; `keep` says where track may run at all (the sea
	 * side of a coast map is not).
	 */
	constructor(
		readonly origin: Point,
		dir: Point,
		ground: (x: number, z: number) => number,
		private readonly keep: (x: number, z: number) => boolean,
	) {
		const l = Math.hypot(dir.x, dir.z) || 1
		this.dx = dir.x / l
		this.dz = dir.z / l
		// Across the map to the foot of the mountains, then on through a cutting to a tunnel's portal, as a road
		// leaves the map (a coast's sea side ends on the beach)
		const foot = WORLD_HALF - WORLD.mountainBand + 15
		const portal = WORLD_HALF - WORLD.mountainBand + ROADS.tunnel.depth
		const end = (dir: number) => {
			let s = 0
			while (this.inside(s + dir * STEP, foot)) s += dir * STEP
			const open = s
			if (!this.keep(this.at(s + dir * STEP).x, this.at(s + dir * STEP).z)) return { s, tunnel: false }
			while (this.inside(s + dir, portal)) s += dir
			const [a, b] = [this.at(open), this.at(s)]
			this.exits.push([a.x, a.z, b.x, b.z])
			return { s, tunnel: true }
		}
		const [lo, hi] = [end(-1), end(1)]
		this.s0 = lo.s
		this.s1 = hi.s
		this.tunnels = [lo.tunnel, hi.tunnel]
		const [s0, s1] = [this.s0, this.s1]
		const n = Math.round((s1 - s0) / STEP) + 1
		this.natural = this.sample(ground)
		this.profile = smooth(this.natural).map((h) => h + RAIL.bank)
		this.ramp = new Float32Array(n)
	}

	/**
	 * Lays the line over the finished map. `ground`: the map's ground without the railway; `outside`: 0 in a town, 1
	 * well clear of it; `roads` and `lanes`: the ways that cross the line, the painted ones and the bots';
	 * `points`: the bases and the points of the battle, which no bridge stands near.
	 */
	settle(
		ground: (x: number, z: number) => number,
		outside: (x: number, z: number) => number,
		ways: { roads: readonly Point[][]; lanes: readonly Point[][]; points: readonly Point[] },
		rnd: () => number,
	) {
		const { roads, lanes, points } = ways
		const raw = this.sample(ground)
		const out = this.sample(outside)
		const sm = smooth(raw)
		// Through a town the line keeps to the street level (the ground itself, no bank), smoothed again so it
		// never climbs steeply out of the town's levelled ground
		// No higher over the ground (nor deeper under it) than `maxBank` (`maxCut`): over a hollow the line comes down
		// into it rather than crossing it on a high, wide bank
		this.natural = raw
		const hold = (a: Float32Array) =>
			a.map((h, i) => Math.min(raw[i] + RAIL.maxBank, Math.max(raw[i] - RAIL.maxCut, h)))
		const laid = smooth(hold(raw.map((h, i) => h + (sm[i] - h) * out[i] + RAIL.bank * out[i])), TOWN_SMOOTH)
		this.profile = smooth(hold(laid), LAST_SMOOTH)
		this.crossings = []
		for (const path of roads) this.cross(path, true)
		for (const path of lanes) this.cross(path, false)
		this.layBridges(ground, out, rnd, points)
		const bridged = (c: RailCrossing) => this.bridges.some((b) => Math.abs(b.s - c.s) < b.half)
		const ramps = this.crossings.filter((c) => !bridged(c))
		const [c0, c1] = RAIL.crossing
		this.ramp = this.profile.map((_, i) => {
			const s = this.s0 + i * STEP
			return Math.max(0, ...ramps.map((c) => 1 - smoothstep(Math.abs(s - c.s) * c.sin, c0, c1)))
		})
	}

	/** Where `path` crosses the centre line (two crossings closer than 25 m are one). */
	private cross(path: readonly Point[], road: boolean) {
		const side = (p: Point) => -(p.x - this.origin.x) * this.dz + (p.z - this.origin.z) * this.dx
		for (let j = 0; j + 1 < path.length; j++) {
			const a = path[j]
			const b = path[j + 1]
			const da = side(a)
			const db = side(b)
			if (da === db || da * db > 0) continue
			const k = da / (da - db)
			const s = this.along(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)
			if (s < this.s0 || s > this.s1) continue
			const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
			const sin = Math.abs(this.dx * (b.z - a.z) - this.dz * (b.x - a.x)) / l
			const near = this.crossings.find((c) => Math.abs(c.s - s) < 25)
			if (near) near.road ||= road
			else this.crossings.push({ s, sin, road, rx: (b.x - a.x) / l, rz: (b.z - a.z) / l })
		}
	}

	/** One or two crossings away from the town and the ends become underpasses; the line climbs to each. */
	private layBridges(
		ground: (x: number, z: number) => number,
		out: Float32Array,
		rnd: () => number,
		points: readonly Point[],
	) {
		this.bridges = []
		const outAt = (s: number) => out[Math.round((s - this.s0) / STEP)] ?? 0
		const fit = this.crossings
			.filter((c) => c.sin >= B.minSin && outAt(c.s) > 0.999)
			.map((c) => ({ c, key: (c.road ? 0 : 1) + rnd() }))
			.sort((a, b) => a.key - b.key)
		const want = B.count[0] + Math.floor(rnd() * (B.count[1] - B.count[0] + 1))
		for (const { c } of fit) {
			if (this.bridges.length >= want) break
			if (this.bridges.some((b) => Math.abs(b.s - c.s) < B.apart)) continue
			const p = this.at(c.s)
			// Not at a base or a point of the battle (a frontline's flank points lie on the line itself)
			if (points.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < B.pointClear)) continue
			const g = ground(p.x, p.z)
			const top0 = this.railTop(c.s)
			const lift = B.clear - (top0 - g)
			if (lift > B.maxLift) continue // a cutting: the way would go over the line, not under it
			const top = top0 + Math.max(0, lift)
			const gap = B.gap / c.sin
			const half = gap + (top - g) / B.cone
			// Level over the bridge and a little beyond (clear of the ends and of a town), then back to the line's
			// own profile no steeper than `maxGrade`
			const flat = half + B.plateau
			if (c.s - flat < this.s0 + END_FADE * 2 || c.s + flat > this.s1 - END_FADE * 2) continue
			let level = true
			for (let s = c.s - flat; s <= c.s + flat; s += STEP) level &&= outAt(s) > 0.999
			if (!level) continue
			const lay = (climb: number) =>
				this.profile.map((h, i) => {
					const ds = Math.abs(this.s0 + i * STEP - c.s)
					return top + (h - top) * smoothstep(ds, flat, flat + climb)
				})
			let laid: Float32Array | null = null
			for (let climb = B.climb; climb <= B.climb * 3; climb += 50) {
				const p = lay(climb)
				// …and hardly higher over the ground anywhere on the approach than over the way under the bridge
				const high = p.some((h, i) => h - this.natural[i] > Math.max(top - g, RAIL.maxBank) + 1.5)
				if (high) break
				if (maxGrade(p) <= Math.max(B.maxGrade, maxGrade(this.profile))) {
					laid = p
					break
				}
			}
			if (!laid) continue
			this.profile = laid
			this.bridges.push({ s: c.s, sin: c.sin, gap, half, top, ground: g })
		}
	}

	private sample(f: (x: number, z: number) => number): Float32Array {
		const n = Math.round((this.s1 - this.s0) / STEP) + 1
		const a = new Float32Array(n)
		for (let i = 0; i < n; i++) {
			const p = this.at(this.s0 + i * STEP)
			a[i] = f(p.x, p.z)
		}
		return a
	}

	private inside(s: number, inner: number) {
		const p = this.at(s)
		return Math.abs(p.x) < inner && Math.abs(p.z) < inner && this.keep(p.x, p.z)
	}

	/** Where the track is laid: from portal to portal, or short of a coast end, where the bank tapers out. */
	get first(): number {
		return this.tunnels[0] ? this.s0 + 1 : this.s0 + END_FADE
	}
	get last(): number {
		return this.tunnels[1] ? this.s1 - 1 : this.s1 - END_FADE
	}

	/** Point on the track at distance `s`. */
	at(s: number): Point {
		return { x: this.origin.x + this.dx * s, z: this.origin.z + this.dz * s }
	}

	/** Distance along the track of the point's foot. */
	along(x: number, z: number): number {
		return (x - this.origin.x) * this.dx + (z - this.origin.z) * this.dz
	}

	/** Unsigned distance from the track centre line. */
	dist(x: number, z: number): number {
		return Math.abs(-(x - this.origin.x) * this.dz + (z - this.origin.z) * this.dx)
	}

	private lerp(a: Float32Array, s: number): number {
		const f = clamp((s - this.s0) / STEP, 0, a.length - 1)
		const i = Math.min(Math.floor(f), a.length - 2)
		const k = f - i
		return a[i] * (1 - k) + a[i + 1] * k
	}

	/** Rail top height at `s`: the top of the crown the sleepers lie on. */
	railTop(s: number): number {
		return this.lerp(this.profile, s)
	}

	/** The bank's side slope at `s`: gentle ramps where a way crosses on the level. */
	slopeAt(s: number): number {
		return RAIL.slope + (RAIL.ramp - RAIL.slope) * this.lerp(this.ramp, s)
	}

	/** The underpass whose deck spans `s`, if any. */
	bridgeAt(s: number, pad = 0): RailBridge | null {
		// A plain loop: every look at the ground near the line comes through here
		for (const b of this.bridges) if (Math.abs(s - b.s) < b.half + pad) return b
		return null
	}

	/** The deck's top at (x, z) for a vehicle whose hull is at `y`: only one up on the bridge, not one under it. */
	deck(x: number, z: number, y: number): number | null {
		if (!this.bridges.length || this.dist(x, z) > B.deck) return null
		const b = this.bridgeAt(this.along(x, z))
		return b && y > b.top - 2.5 ? b.top : null
	}

	/** 0 past the ends, 1 along the usable stretch. */
	fade(s: number): number {
		const a = this.tunnels[0] ? Number(s >= this.s0) : smoothstep(s, this.s0, this.s0 + END_FADE)
		const b = this.tunnels[1] ? Number(s <= this.s1) : 1 - smoothstep(s, this.s1 - END_FADE, this.s1)
		return a * b
	}

	/** How far out from the centre line the bank (or the cutting) reaches at `s` (not its ramps: they are the ground's). */
	width(s: number): number {
		return Math.min(
			REACH,
			RAIL.top + CUT_FLOOR + Math.abs(this.railTop(s) - this.lerp(this.natural, s)) / RAIL.slope,
		)
	}

	/** The highest the bank's own surface can be at (x, z): its crown, its sides, its ends under a bridge. */
	private envelope(s: number, d: number): number {
		let e = this.railTop(s) - Math.max(0, d - RAIL.top) * this.slopeAt(s)
		const b = this.bridgeAt(s, 2)
		if (b) e = Math.min(e, b.ground + Math.max(0, Math.abs(s - b.s) - b.gap) * B.cone)
		return e
	}

	/**
	 * Ground height with the railway cut in: the crown flat at the rail top, the sides sloping back to the natural
	 * ground (bank or cutting), gentle ramps where a way crosses, and the bank's ends sloping down under a bridge.
	 */
	shape(h: number, x: number, z: number): number {
		const d = this.dist(x, z)
		if (d > REACH) return h
		const s = this.along(x, z)
		const f = this.fade(s)
		if (f <= 0) return h
		const e = this.envelope(s, d)
		if (e >= h) return h + (e - h) * f
		// Below the ground: a cutting with a floor wider than the crown (the ground's cells are coarse), its sides as
		// steep as a bank's
		const cut = this.railTop(s) + Math.max(0, d - RAIL.top - CUT_FLOOR) * this.slopeAt(s)
		return h + (Math.min(h, cut) - h) * f
	}

	/**
	 * The bank's exact surface at (x, z), for the ground the game drives on: the height grid is too coarse for its
	 * crisp edges (−∞ off it). The grid's own ground stands where it is higher (a cutting, the foot of the bank).
	 */
	surface(x: number, z: number): number {
		const d = this.dist(x, z)
		if (d > REACH) return -Infinity
		const s = this.along(x, z)
		if (this.fade(s) < 1) return -Infinity
		return this.envelope(s, d)
	}

	/** On the crown (the rail biome: the bank's sides are its own mesh, the ground under them keeps its colour). */
	onCrown(x: number, z: number): boolean {
		const s = this.along(x, z)
		const b = this.bridgeAt(s)
		return this.dist(x, z) < RAIL.top - 0.5 && this.fade(s) > 0.5 && !(b && Math.abs(s - b.s) < b.gap)
	}

	/** On the bank or in the cutting: what the last pass over the ground keeps as it is. */
	covers(x: number, z: number): boolean {
		const s = this.along(x, z)
		if (this.fade(s) < 0.5) return false
		const b = this.bridgeAt(s)
		if (b && Math.abs(s - b.s) < b.gap - 1) return false
		return this.dist(x, z) < this.width(s)
	}
}

/** The steepest rise between two samples of a profile, per metre. */
function maxGrade(a: Float32Array): number {
	let g = 0
	for (let i = 1; i < a.length; i++) g = Math.max(g, Math.abs(a[i] - a[i - 1]))
	return g / STEP
}

/** The profile smoothed: a box filter of ±`r` samples, three times. */
function smooth(a: Float32Array, r = SMOOTH): Float32Array {
	let out = a
	for (let pass = 0; pass < 3; pass++) out = boxFilter(out, r)
	return out
}

function boxFilter(a: Float32Array, r: number): Float32Array {
	const out = new Float32Array(a.length)
	for (let i = 0; i < a.length; i++) {
		let sum = 0
		let n = 0
		for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) {
			sum += a[j]
			n++
		}
		out[i] = sum / n
	}
	return out
}
