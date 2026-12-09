import { BOT_AI, COAST, RETURNS, WORLD, WORLD_HALF } from '../config'
import { holdsQuietly } from '../match/capture'
import { heldBase } from '../match/reserves'
import type { Tank, WorldRefs } from '../tank/tank'
import type { LanePoint, Terrain } from '../world/terrain'
import { flatSpot, inWoods } from './positions'
import type { Pt } from './types'

/** Route from a to b that crosses the river only over a standing bridge or through a ford (a map always has one). */
export function routeAcross(t: Terrain, from: Pt, to: Pt): Pt[] {
	const sf = t.riverSide(from.x, from.z)
	const st = t.riverSide(to.x, to.z)
	const open = t.crossings.filter((c) => !c.down)
	if (sf === 0 || st === 0 || sf === st || !open.length) return roundWoods(t, from, [to])
	let best = open[0]
	let bd = Infinity
	for (const c of open) {
		const d = Math.hypot(c.x - from.x, c.z - from.z) + Math.hypot(to.x - c.x, to.z - c.z)
		if (d < bd) {
			bd = d
			best = c
		}
	}
	return roundWoods(t, from, [...t.crossingPath(best, sf), to])
}

/**
 * The first of `path` from `wp` on that leads over a bridge brought down: −1 when none does (or no bridge is down).
 * A waypoint on its deck or on the embankment just before it counts.
 */
export function overFallenBridge(t: Terrain, path: readonly Pt[], wp: number): number {
	if (!t.crossings.some((c) => c.down)) return -1
	for (let i = wp; i < path.length; i++) {
		const p = path[i]
		for (const c of t.crossings) {
			if (!c.down) continue
			const dx = p.x - c.x
			const dz = p.z - c.z
			const along = Math.abs(dx * c.nx + dz * c.nz)
			const across = Math.abs(-dx * c.nz + dz * c.nx)
			if (along < c.half + BOT_AI.avoidance.fallenBridge && across < c.hw + 6) return i
		}
	}
	return -1
}

/**
 * The way from `from` through `path`, bent round every wood and lake a leg of it would cut through: trees stop a light
 * hull and cost a heavy one its speed, a lake's water stops everyone. A leg that starts or ends inside the wood or the
 * lake, or that follows a road or a lane through a wood, is left as it is.
 */
export function roundWoods(t: Terrain, from: Pt, path: Pt[]): Pt[] {
	const { woodsCut, woodsClear, woodsRoad, lakeReach } = BOT_AI.avoidance
	const blocks = [
		...t.forests.map((f) => ({ x: f.x, z: f.z, r: f.r, cut: woodsCut, lake: false })),
		...t.lakes.map((l) => ({ x: l.x, z: l.z, r: l.r * lakeReach, cut: 1, lake: true })),
	]
	const out: Pt[] = []
	let a = from
	for (const b of path) {
		const dx = b.x - a.x
		const dz = b.z - a.z
		const l2 = dx * dx + dz * dz
		const bends: { s: number; p: Pt }[] = []
		for (const f of blocks) {
			if (l2 < 1 || Math.hypot(a.x - f.x, a.z - f.z) < f.r || Math.hypot(b.x - f.x, b.z - f.z) < f.r) continue
			const s = ((f.x - a.x) * dx + (f.z - a.z) * dz) / l2
			if (s <= 0 || s >= 1) continue
			const cx = a.x + dx * s
			const cz = a.z + dz * s
			const off = Math.hypot(cx - f.x, cz - f.z)
			if (off > f.r * f.cut || (!f.lake && t.routeDist(cx, cz) < woodsRoad)) continue
			// Round the side the leg already passes on
			const l = Math.sqrt(l2)
			const side = Math.sign((cx - f.x) * (-dz / l) + (cz - f.z) * (dx / l)) || 1
			const p = { x: f.x + (-dz / l) * side * (f.r + woodsClear), z: f.z + (dx / l) * side * (f.r + woodsClear) }
			// Not a bend onto the other bank or into the band along the edge of the map, which the bots take for a wall
			const inside = Math.max(Math.abs(p.x), Math.abs(p.z)) < WORLD_HALF - BOT_AI.avoidance.edgeBand
			const dry = t.waterDepth(p.x, p.z) <= 0
			if (inside && dry && t.passable(p.x, p.z) && t.riverSide(p.x, p.z) === t.riverSide(a.x, a.z))
				bends.push({ s, p })
		}
		bends.sort((u, v) => u.s - v.s)
		out.push(...bends.map((u) => u.p), b)
		a = b
	}
	return out
}

/**
 * A spot to come at the circle `z` from round its flank, for a tank at `from` whose side's base is `own`: `flankWide`
 * off the circle's `side` (±1 across the way from the base to it), a little short of it. The other flank when that
 * one is off the map, out to sea, on the wrong bank or a long way round; null when neither will do or the circle is
 * near already (then the straight way is the only one).
 */
export function flankVia(t: Terrain, from: Pt, own: Pt, z: Pt, side: number): Pt | null {
	const { flankWide, flankBack, flankFrom } = BOT_AI.front
	const direct = Math.hypot(z.x - from.x, z.z - from.z)
	if (!side || direct < flankFrom) return null
	const l = Math.hypot(z.x - own.x, z.z - own.z) || 1
	const fx = (z.x - own.x) / l
	const fz = (z.z - own.z) / l
	const half = WORLD_HALF - WORLD.mountainBand - 30
	// On the circle's bank (our own, for a circle on the river): the way in from the spot must not cross it again
	const bank = t.riverSide(z.x, z.z) || t.riverSide(from.x, from.z)
	for (const s of [side, -side]) {
		const x = z.x - fz * s * flankWide - fx * flankBack
		const zz = z.z + fx * s * flankWide - fz * flankBack
		if (Math.max(Math.abs(x), Math.abs(zz)) > half || t.seaward(x, zz) > COAST.start - 60) continue
		if (Math.hypot(x - from.x, zz - from.z) > direct + 60) continue
		const p = t.findSpot(x, zz, 40)
		// Not in a wood (the way round woods leaves alone a leg that ends in one) nor on a lake's shore
		if (!t.passable(p.x, p.z) || t.waterDepth(p.x, p.z) > 0 || inWoods(t, p.x, p.z)) continue
		if (t.inLake(p.x, p.z, BOT_AI.avoidance.lakeProbe)) continue
		if (bank && t.riverSide(p.x, p.z) !== bank) continue
		return p
	}
	return null
}

/** Point `ahead` metres toward the enemy base of `team` and `side` metres across the lane axis from (x, z). */
export function offsetOnAxis(t: Terrain, team: 0 | 1, x: number, z: number, ahead: number, side: number): Pt {
	const { dx, dz, px, pz } = t.axis
	const f = team === 0 ? 1 : -1
	return { x: x + dx * f * ahead + px * side, z: z + dz * f * ahead + pz * side }
}

/**
 * Index of the first point of the lane's middle (the near end of the crossing, or the open-ground anchor): lanes run
 * base, gate, two bends, the middle points, two bends, gate, base.
 */
export const CENTRE_INDEX = 4

/** Lane `index` (a random one when null) from our base toward the enemy base (copied: the plan may bend it). */
export function pickLane(w: WorldRefs, team: 0 | 1, index: number | null): LanePoint[] {
	const lanes = w.terrain.lanes
	const lane = lanes[index ?? Math.floor(Math.random() * lanes.length)].map((p) => ({ ...p }))
	return team === 1 ? lane.slice().reverse() : lane
}

/** A point lifted to eye height above the ground: what a hidden tank should keep in view. */
export function watchPoint(t: Terrain, p: Pt) {
	return { x: p.x, y: t.height(p.x, p.z) + 1.5, z: p.z }
}

/**
 * The lane without its first point: that is our base centre, the middle of the spawn formation, and steering every
 * tank there first makes the whole row converge on one spot. The lane gate is the first point to head for.
 */
export function leaveBase(lane: LanePoint[]): LanePoint[] {
	return lane.slice(1)
}

/** Where `me` restocks and is repaired: the working supply station of its side nearest to it; null when there is none. */
export function restockOf(w: WorldRefs, me: Tank): Pt | null {
	return w.stations?.nearest(me.team, me.pos) ?? null
}

const nearest = <T extends Pt>(list: readonly T[], to: Pt): T | null =>
	list.reduce<T | null>(
		(a, b) => (!a || Math.hypot(b.x - to.x, b.z - to.z) < Math.hypot(a.x - to.x, a.z - to.z) ? b : a),
		null,
	)

/**
 * Where `me` goes for shells (`restockOf`); artillery with an empty rack and no working station of its side waits at
 * the nearest one of its side being rebuilt, else drives into the fight: onto the nearest circle not ours (there it is
 * knocked out and comes back with a full rack), or with none toward the enemy's start.
 */
export function whereToRestock(w: WorldRefs, me: Tank): Pt | null {
	const rear = restockOf(w, me)
	// A skirmish brings nobody back: an empty gun there is done
	if (rear || !me.def.gun.howitzer || me.ammoShare > 0 || w.terrain.mode === 'skirmish') return rear
	const st = w.stations
	const rebuilt = st
		? nearest(
				st.list.filter((s) => s.up && st.owner(s) === me.team),
				me.pos,
			)
		: null
	return (
		rebuilt ??
		nearest(
			w.zones.filter((z) => !z.locked && z.owner !== me.team),
			me.pos,
		) ??
		w.terrain.bases[1 - me.team]
	)
}

/**
 * Where `me` falls back to: its base while its side holds it, else (a frontline's lost base) the circle it holds
 * nearest that base, else its side's start. Never forward onto a point in the fight (an encounter's).
 */
export function rearOf(w: WorldRefs, me: Tank): Pt {
	const home = w.terrain.bases[me.team]
	const back = RETURNS.pointSpawn.includes(w.terrain.mode) ? w.zones.filter((z) => holdsQuietly(z, me.team)) : []
	return heldBase(w.terrain, me.team, w.zones) ?? nearest(back, home) ?? home
}

/** Fall back toward our own base, behind the nearest building on the way if there is one (artillery: level ground). */
export function planRetreat(w: WorldRefs, me: Tank): { path: Pt[]; holdSpot: Pt } {
	const own = rearOf(w, me)
	const dx = own.x - me.pos.x
	const dz = own.z - me.pos.z
	const l = Math.hypot(dx, dz) || 1
	// No farther than the rear itself: a tank already there stays, it does not drive on through its base and back
	const leg = Math.min(120, l)
	const probe = Math.min(60, l)
	const cover = w.buildings.nearest(me.pos.x + (dx / l) * probe, me.pos.z + (dz / l) * probe, 80, true)
	const goal = cover
		? { x: cover.box.x + (dx / l) * 14, z: cover.box.z + (dz / l) * 14 }
		: { x: me.pos.x + (dx / l) * leg, z: me.pos.z + (dz / l) * leg }
	const spot = me.def.gun.howitzer ? flatSpot(w.terrain, goal.x, goal.z, 30) : w.terrain.findSpot(goal.x, goal.z, 14)
	return { path: routeAcross(w.terrain, { x: me.pos.x, z: me.pos.z }, spot), holdSpot: spot }
}
