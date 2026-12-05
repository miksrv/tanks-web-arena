import { BOT_AI, RETURNS, WORLD_HALF } from '../config'
import { restocksAt } from '../match/capture'
import { restockBase } from '../match/reserves'
import type { Tank, WorldRefs } from '../tank/tank'
import type { LanePoint, Terrain } from '../world/terrain'
import { flatSpot } from './positions'
import type { Pt } from './types'

/** Route from a to b that crosses the river only over a bridge or through a ford. */
export function routeAcross(t: Terrain, from: Pt, to: Pt): Pt[] {
	const sf = t.riverSide(from.x, from.z)
	const st = t.riverSide(to.x, to.z)
	if (sf === 0 || st === 0 || sf === st || !t.crossings.length) return roundWoods(t, from, [to])
	let best = t.crossings[0]
	let bd = Infinity
	for (const c of t.crossings) {
		const d = Math.hypot(c.x - from.x, c.z - from.z) + Math.hypot(to.x - c.x, to.z - c.z)
		if (d < bd) {
			bd = d
			best = c
		}
	}
	return roundWoods(t, from, [...t.crossingPath(best, sf), to])
}

/**
 * The way from `from` through `path`, bent round every wood a leg of it would cut through: trees stop a light hull
 * and cost a heavy one its speed. A leg that starts or ends inside the wood, or that follows a road or a lane through
 * it, is left as it is.
 */
export function roundWoods(t: Terrain, from: Pt, path: Pt[]): Pt[] {
	const { woodsCut, woodsClear, woodsRoad } = BOT_AI.avoidance
	const out: Pt[] = []
	let a = from
	for (const b of path) {
		const dx = b.x - a.x
		const dz = b.z - a.z
		const l2 = dx * dx + dz * dz
		const bends: { s: number; p: Pt }[] = []
		for (const f of t.forests) {
			if (l2 < 1 || Math.hypot(a.x - f.x, a.z - f.z) < f.r || Math.hypot(b.x - f.x, b.z - f.z) < f.r) continue
			const s = ((f.x - a.x) * dx + (f.z - a.z) * dz) / l2
			if (s <= 0 || s >= 1) continue
			const cx = a.x + dx * s
			const cz = a.z + dz * s
			const off = Math.hypot(cx - f.x, cz - f.z)
			if (off > f.r * woodsCut || t.routeDist(cx, cz) < woodsRoad) continue
			// Round the side the leg already passes on
			const l = Math.sqrt(l2)
			const side = Math.sign((cx - f.x) * (-dz / l) + (cz - f.z) * (dx / l)) || 1
			const p = { x: f.x + (-dz / l) * side * (f.r + woodsClear), z: f.z + (dx / l) * side * (f.r + woodsClear) }
			// Not a bend onto the other bank or into the band along the edge of the map, which the bots take for a wall
			const inside = Math.max(Math.abs(p.x), Math.abs(p.z)) < WORLD_HALF - BOT_AI.avoidance.edgeBand
			if (inside && t.passable(p.x, p.z) && t.riverSide(p.x, p.z) === t.riverSide(a.x, a.z)) bends.push({ s, p })
		}
		bends.sort((u, v) => u.s - v.s)
		out.push(...bends.map((u) => u.p), b)
		a = b
	}
	return out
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

/**
 * Where `me` restocks shells: its side's base, if it has one in this mode and holds it, else the circle its side
 * holds nearest to `me` (shells come on any held circle nobody is taking); null when there is none.
 */
export function restockOf(w: WorldRefs, me: Tank): Pt | null {
	const base = restockBase(w.terrain, me.team, w.zones)
	if (base) return base
	return nearest(
		w.zones.filter((z) => restocksAt(z, me.team)),
		me.pos,
	)
}

const nearest = <T extends Pt>(list: readonly T[], to: Pt): T | null =>
	list.reduce<T | null>(
		(a, b) => (!a || Math.hypot(b.x - to.x, b.z - to.z) < Math.hypot(a.x - to.x, a.z - to.z) ? b : a),
		null,
	)

/**
 * Where `me` goes for shells (`restockOf`); artillery with an empty rack and nowhere to restock drives into the fight
 * instead: onto the nearest circle (ours restocks it; at the enemy's it is knocked out and comes back with a full
 * rack), or with no circle at all toward the enemy's start.
 */
export function whereToRestock(w: WorldRefs, me: Tank): Pt | null {
	const rear = restockOf(w, me)
	// A skirmish brings nobody back: an empty gun there is done
	if (rear || !me.def.gun.howitzer || me.ammoShare > 0 || w.terrain.mode === 'skirmish') return rear
	return (
		nearest(
			w.zones.filter((z) => !z.locked),
			me.pos,
		) ?? w.terrain.bases[1 - me.team]
	)
}

/**
 * Where `me` falls back to: its base while its side holds it, else (a frontline's lost base) the circle it holds
 * nearest that base, else its side's start. Never forward onto a point in the fight (an encounter's).
 */
export function rearOf(w: WorldRefs, me: Tank): Pt {
	const home = w.terrain.bases[me.team]
	const back = RETURNS.pointSpawn.includes(w.terrain.mode) ? w.zones.filter((z) => restocksAt(z, me.team)) : []
	return restockBase(w.terrain, me.team, w.zones) ?? nearest(back, home) ?? home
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
