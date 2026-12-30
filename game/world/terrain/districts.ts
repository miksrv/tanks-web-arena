import * as THREE from 'three'
import { COAST, DISTRICTS, TERRAIN_GEN, WORLD, WORLD_HALF } from '../../config'
import type { LayoutTarget } from './layoutTarget'
import { hasQuarter } from './points'
import { inHollow } from './relief'
import { WATER_LEVEL, type LanePoint, type Point, type Settlement, type Strip } from './types'

// The districts of `DISTRICTS`: where each may stand and what it does to the ground. Their streets are laid in
// `streets.ts`, their buildings in `buildings/districts.ts`. Every roll here comes from the map's `districtRnd`, a
// stream of its own, so a district never shifts the rest of a seed's map.

const { smoothstep } = THREE.MathUtils
const D = DISTRICTS

/** Distance from (x, z) to the middle line of a strip. */
export function stripDist(s: Strip, x: number, z: number): number {
	const dx = s.bx - s.ax
	const dz = s.bz - s.az
	const k = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)))
	return Math.hypot(x - (s.ax + dx * k), z - (s.az + dz * k))
}

/**
 * A road's points led round every runway: no road crosses one. Where the way from one point to the next would, the
 * road goes round the nearer end instead, `roadClear` m off, and on the far side runs along the runway toward where it
 * was going: on the yard's side that is the road before the hangars. Points on the runway or close beside the way
 * round are dropped (not a `fixed` one: the district's middle stays).
 */
export function roundRunways(settlements: readonly Settlement[], path: readonly LanePoint[]): LanePoint[] {
	let out = path.slice()
	for (const s of settlements) if (s.strip) out = roundStrip(s.strip, out)
	return out
}

function roundStrip(strip: Strip, path: LanePoint[]): LanePoint[] {
	const clear = D.airfield.roadClear
	const len = Math.hypot(strip.bx - strip.ax, strip.bz - strip.az)
	const [ux, uz] = [(strip.bx - strip.ax) / len, (strip.bz - strip.az) / len]
	const [mx, mz] = [(strip.ax + strip.bx) / 2, (strip.az + strip.bz) / 2]
	// Along the runway from its middle, and across it
	const local = (p: Point): [number, number] => [
		(p.x - mx) * ux + (p.z - mz) * uz,
		-(p.x - mx) * uz + (p.z - mz) * ux,
	]
	const world = (a: number, v: number): LanePoint => ({ x: mx + ux * a - uz * v, z: mz + uz * a + ux * v })
	const reach = len / 2 + clear + 12
	const wide = strip.half + clear + 12
	const on = ([a, v]: [number, number]) => Math.abs(a) < len / 2 + clear && Math.abs(v) < strip.half + clear
	// Beside the way round: a point there would pull the road back toward the runway's middle
	const beside = (p: LanePoint) => {
		const [a, v] = local(p)
		return !p.fixed && Math.abs(a) < reach && Math.abs(v) < wide + 60
	}
	// A point inside the way round would lead the road over a corner of the runway's ground
	const within = ([a, v]: [number, number]) => Math.abs(a) < reach && Math.abs(v) < wide
	const pts = path.filter((p) => p.fixed === true || !within(local(p)))
	const out: LanePoint[] = []
	for (let i = 0; i < pts.length; i++) {
		out.push(pts[i])
		if (i + 1 >= pts.length) break
		const [a1, v1] = local(pts[i])
		const [a2, v2] = local(pts[i + 1])
		// Where the straight way between the two comes onto the runway's ground, if it does
		const hit = Array.from({ length: 41 }, (_, k) => a1 + ((a2 - a1) * k) / 40).find((a, k) =>
			on([a, v1 + ((v2 - v1) * k) / 40]),
		)
		if (hit === undefined) continue
		while (out.length > 1 && beside(out[out.length - 1])) out.pop()
		while (i + 2 < pts.length && beside(pts[i + 1])) i++
		const end = Math.sign(hit) || 1
		// Past one corner of it where both are on one side of the runway, else round its end: the way is between the
		// points that are left, and a corner is no use to one already past that end
		const [aFrom, vFrom] = local(out[out.length - 1])
		const [aTo, vTo] = local(pts[i + 1])
		const from = vFrom > 0 || (vFrom === 0 && vTo > 0) ? 1 : -1
		const to = vTo === 0 ? from : Math.sign(vTo)
		if (to === from) out.push(world(end * reach, from * wide))
		else {
			if (aFrom * end < reach) out.push(world(end * reach, from * wide))
			if (aTo * end < reach) out.push(world(end * reach, to * wide))
		}
	}
	return out
}

/** Offsets (along, across) in a district's frame → world: `along` runs with its runway or its railway. */
export function districtFrame(s: Pick<Settlement, 'x' | 'z' | 'rot'>) {
	const c = Math.cos(s.rot)
	const n = Math.sin(s.rot)
	return (a: number, q: number): Point => ({ x: s.x + c * a - n * q, z: s.z + n * a + c * q })
}

const place = (x: number, z: number, rot: number) => ({
	kind: 'town' as const,
	x,
	z,
	r: TERRAIN_GEN.townRadius,
	rot,
	church: false,
	walls: false,
	orchard: false,
})

/**
 * The district that stands in the centre at (x, z) in place of the town, or null when the map gets its town. A station
 * needs the railway through the centre (`movable`: nothing holds the centre where it is, and it moves onto the line);
 * an airfield needs a map without a railway or a river, and room for its runway.
 */
export function centreDistrict(t: LayoutTarget, x: number, z: number, movable: boolean): Settlement | null {
	const r = t.districtRnd
	// Every roll is made on every map
	const roll = r()
	const turn = (r() - 0.5) * 2 * D.airfield.turn
	const side = r() < 0.5 ? 1 : -1
	const odds = hasQuarter(t.mode) ? D.atPoint : D.centre
	const wants = (kind: 'airfield' | 'station') => (t.place ? t.place === kind : roll < odds[kind])
	const rw = t.railway
	if (rw) {
		if (!wants('station')) return null
		const off = rw.dist(x, z)
		if (off > (movable ? TERRAIN_GEN.townRadius : D.station.reach)) return null
		// On the line itself, also where a point holds the centre a little off it: its yard is laid from the rails
		const on = rw.at(rw.along(x, z))
		return { ...place(on.x, on.z, Math.atan2(rw.dz, rw.dx)), variant: 'station', side }
	}
	if (t.hasRiver || t.relief_ === 'pass' || !wants('airfield')) return null
	// Across the map, a little off that line: whoever drives from base to base has the open runway to cross
	const across = Math.atan2(t.axis.pz, t.axis.px)
	for (const rot of [across + turn, across, across - turn]) {
		for (const s of [side, -side]) {
			const strip = runway(x, z, rot, s)
			if (runwayFits(t, strip, x, z)) return { ...place(x, z, rot), variant: 'airfield', side: s, strip }
		}
	}
	return null
}

/** The runway of an airfield at (x, z): along `rot`, `aside` m to the `side` of the district's middle. */
function runway(x: number, z: number, rot: number, side: number): Strip {
	const at = districtFrame({ x, z, rot })
	const a = at(-D.airfield.runway / 2, side * D.airfield.aside)
	const b = at(D.airfield.runway / 2, side * D.airfield.aside)
	return { ax: a.x, az: a.z, bx: b.x, bz: b.z, half: D.airfield.half }
}

/** The whole runway lies in the open: off the mountains, the sea, the bases and the other points of the battle. */
function runwayFits(t: LayoutTarget, s: Strip, cx: number, cz: number): boolean {
	const inner = WORLD_HALF - WORLD.mountainBand - D.airfield.edge - s.half
	for (let k = 0; k <= 16; k++) {
		const x = s.ax + ((s.bx - s.ax) * k) / 16
		const z = s.az + ((s.bz - s.az) * k) / 16
		if (Math.abs(x) > inner || Math.abs(z) > inner) return false
		if (t.seaward(x, z) > COAST.start - 30 - s.half) return false
		if (t.bases.some((b) => Math.hypot(b.x - x, b.z - z) < D.airfield.baseClear)) return false
		const others = t.neutrals.filter((n) => Math.hypot(n.x - cx, n.z - cz) > 30)
		if (others.some((n) => Math.hypot(n.x - x, n.z - z) < 70 + s.half)) return false
	}
	return true
}

/**
 * The districts off in the country: a quarry and a fortified position, each on some maps. `free(x, z, rr)`: a circle
 * of `rr` m there is clear of everything laid so far. The quarry is laid here (a lane is led to it); the position by
 * the function returned, to be called after the roads and lanes.
 */
export function countryDistricts(t: LayoutTarget, free: (x: number, z: number, rr: number) => boolean) {
	const r = t.districtRnd
	const playable = WORLD_HALF - WORLD.mountainBand
	const tries = TERRAIN_GEN.placeTries
	const spot = (inset: number): Point => ({
		x: (r() * 2 - 1) * (playable - inset),
		z: (r() * 2 - 1) * (playable - inset),
	})
	const rolls = { quarry: r(), fort: r() }
	const wanted = (kind: 'quarry' | 'fort') => (t.place ? t.place === kind : rolls[kind] < D.country[kind])
	const base = { kind: 'village' as const, church: false, walls: false, orchard: false }

	const flood = r() < D.quarry.flooded
	const q = D.quarry
	for (let k = 0; wanted('quarry') && k < tries; k++) {
		const { x, z } = spot(q.r + 30)
		const rot = r() * Math.PI * 2
		// The ground is lowered well past it: a railway's bank there would stand over it like a wall
		if (!free(x, z, q.r) || (t.railway && t.railway.dist(x, z) < q.r * 1.7 + 10)) continue
		const ground = 8 + t.reliefAt(x, z)
		// In water only where the ground is low, as a lake is; after half the tries it is a dry one
		const wet = flood && k < tries / 2
		if (wet && !inHollow(t.reliefAt.bind(t), x, z, q.r * 0.6)) continue
		if (!wet && ground - q.depth < WATER_LEVEL + 1.5) continue
		const level = wet ? WATER_LEVEL + q.bank : undefined
		t.settlements.push({
			...base,
			x,
			z,
			r: q.r,
			rot,
			variant: 'quarry',
			pit: wet ? q.bank + q.water : q.depth,
			flooded: wet,
			level,
		})
		break
	}

	return () => fortifiedPosition(t, free, wanted('fort'), spot)
}

/** The fortified position, laid once the roads and lanes are: none of its pillboxes stands on a way. */
function fortifiedPosition(
	t: LayoutTarget,
	free: (x: number, z: number, rr: number) => boolean,
	wanted: boolean,
	spot: (inset: number) => Point,
) {
	const r = t.districtRnd
	const base = { kind: 'village' as const, church: false, walls: false, orchard: false }
	const f = D.fort
	for (let k = 0; wanted && k < TERRAIN_GEN.placeTries; k++) {
		const { x, z } = spot(f.r + 30)
		const lean = (r() - 0.5) * 0.7
		if (!free(x, z, f.r) || 8 + t.reliefAt(x, z) < WATER_LEVEL + 3) continue
		if (t.forests.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 20)) continue
		// It looks at the enemy of whoever holds that half of the map, a little off the straight way
		const { dx, dz } = t.axis
		const sign = x * dx + z * dz < 0 ? 1 : -1
		const c = Math.cos(lean)
		const n = Math.sin(lean)
		const face = { x: (dx * c - dz * n) * sign, z: (dz * c + dx * n) * sign }
		const s: Settlement = { ...base, x, z, r: f.r, rot: Math.atan2(face.z, face.x), variant: 'fort', face }
		const boxes = fortPillboxes(s)
		if (boxes.some((b) => t.routeDist(b.x, b.z) < f.routeClear)) continue
		t.settlements.push(s)
		for (const b of boxes) t.bunkers.push({ ...b, ground: 0 })
		break
	}
}

/** The pillboxes of a fortified position: in an arc across its front, each looking a little outward. */
export function fortPillboxes(s: Settlement): { x: number; z: number; rot: number }[] {
	const f = s.face ?? { x: 1, z: 0 }
	const n = DISTRICTS.fort.pillboxes
	return Array.from({ length: n }, (_, i) => {
		const k = i - (n - 1) / 2
		const ahead = 14 - Math.abs(k) * 7
		return {
			x: s.x + f.x * ahead + f.z * k * D.fort.arc,
			z: s.z + f.z * ahead - f.x * k * D.fort.arc,
			rot: Math.atan2(f.x, f.z) + k * 0.3,
		}
	})
}

/** The height a settlement's level ground lies at. */
export function levelOf(s: Settlement, relief: (x: number, z: number) => number): number {
	return s.level ?? Math.max(WATER_LEVEL + 3, 8 + relief(s.x, s.z))
}

/**
 * The ground at (x, z) with a district's own shape cut into `h`: an airfield's runway level with its yard, a quarry's
 * pit with a level floor.
 */
export function districtGround(s: Settlement, level: number, h: number, x: number, z: number): number {
	if (s.strip) {
		const d = stripDist(s.strip, x, z) - s.strip.half
		return d < D.airfield.blend ? level + (h - level) * smoothstep(d, 3, D.airfield.blend) : h
	}
	if (s.pit) {
		const d = Math.hypot(x - s.x, z - s.z) / s.r
		if (d < D.quarry.rim) h += (level - s.pit - h) * (1 - smoothstep(d, D.quarry.floor, D.quarry.rim))
	}
	return h
}
