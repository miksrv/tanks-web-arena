import { jitter } from '../core/math'
import { BOT_AI, CAPTURE } from '../config'
import type { Tank, WorldRefs } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import type { Pt } from './types'

/** Steepest gradient under a hull standing at (x, z): the centre and four points 3 m out. */
export function slopeAt(t: Terrain, x: number, z: number): number {
	const h = (dx: number, dz: number) => t.height(x + dx, z + dz)
	const e = 3
	const gx = Math.max(Math.abs(h(e, 0) - h(0, 0)), Math.abs(h(0, 0) - h(-e, 0))) / e
	const gz = Math.max(Math.abs(h(0, e) - h(0, 0)), Math.abs(h(0, 0) - h(0, -e))) / e
	return Math.hypot(gx, gz)
}

/**
 * Inside a wood, off the roads and lanes through it: no place to stand (a light hull is walled in by the trunks, a
 * heavier one has to ram its way out), and where a heavier hull stops steering round the trees (`Avoidance`).
 */
export function inWoods(t: Terrain, x: number, z: number): boolean {
	const { woodsIn, woodsRoad } = BOT_AI.avoidance
	for (const f of t.forests) {
		if (Math.hypot(x - f.x, z - f.z) < f.r * woodsIn) return t.routeDist(x, z) >= woodsRoad
	}
	return false
}

function usable(t: Terrain, x: number, z: number) {
	return t.passable(x, z) && t.waterDepth(x, z) <= 0 && !t.deckAt(x, z) && !inWoods(t, x, z)
}

const crowded = (p: Pt, avoid: readonly Pt[]) =>
	avoid.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < BOT_AI.positions.crowdDist)

/**
 * The flattest open spot within `radius` of (cx, cz), nearer ones preferred; the centre itself when nothing is
 * better. Artillery needs level ground: a tilted hull eats the elevation the long arc needs.
 */
export function flatSpot(t: Terrain, cx: number, cz: number, radius: number, avoid: readonly Pt[] = []): Pt {
	let best: Pt = { x: cx, z: cz }
	let bs = usable(t, cx, cz) && !crowded(best, avoid) ? slopeAt(t, cx, cz) * BOT_AI.positions.slopeWeight : Infinity
	for (let i = 0; i < 48; i++) {
		const a = Math.random() * Math.PI * 2
		const d = Math.sqrt(Math.random()) * radius
		const p = { x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d }
		if (!usable(t, p.x, p.z) || crowded(p, avoid)) continue
		const s = slopeAt(t, p.x, p.z) * BOT_AI.positions.slopeWeight + d * 0.05
		if (s < bs) {
			bs = s
			best = p
		}
	}
	return best
}

export interface VantageOpts {
	/** Point to keep in view (an enemy, or the stretch of lane the enemy will come along). */
	watch?: { x: number; y: number; z: number } | null
	/** Bushes count extra (scouts, tank destroyers). */
	bushes?: boolean
	/** Teammates' spots to keep clear of. */
	avoid?: readonly Pt[]
	/** × the worth of height (1 by default). */
	height?: number
}

/**
 * A firing position within `radius` of `around`: higher ground is better, a view of `watch` far better, a bush helps
 * the stealthy ones; steep slopes and crowding are out.
 */
export function vantage(w: WorldRefs, around: Pt, radius: number, o: VantageOpts = {}): Pt {
	const t = w.terrain
	const h0 = t.height(around.x, around.z)
	const cands: Pt[] = [around]
	for (let i = 0; i < 18; i++) {
		const a = Math.random() * Math.PI * 2
		const d = Math.sqrt(Math.random()) * radius
		cands.push({ x: around.x + Math.cos(a) * d, z: around.z + Math.sin(a) * d })
	}
	if (o.bushes) {
		for (const b of w.props.bushes) {
			if (cands.length >= BOT_AI.positions.maxCandidates) break
			if (Math.hypot(b.x - around.x, b.z - around.z) < radius) cands.push(b)
		}
	}
	let best = around
	let bs = -Infinity
	for (const p of cands) {
		if (!usable(t, p.x, p.z) || (o.avoid && crowded(p, o.avoid))) continue
		const slope = slopeAt(t, p.x, p.z)
		if (slope > 0.3) continue
		const h = t.height(p.x, p.z)
		let s =
			(h - h0) * BOT_AI.positions.heightWeight * (o.height ?? 1) -
			slope * BOT_AI.positions.slopeWeight * 0.3 -
			Math.hypot(p.x - around.x, p.z - around.z) * 0.2
		if (o.bushes && w.props.bushAt(p.x, p.z)) s += BOT_AI.positions.bushBonus
		if (o.watch && seesPoint(w, p, h + BOT_AI.positions.eye, o.watch)) s += BOT_AI.positions.losBonus
		if (s > bs) {
			bs = s
			best = p
		}
	}
	// Nothing usable around (a lake, a bog, the sea): the nearest open spot instead
	return usable(t, best.x, best.z) ? best : t.findSpot(around.x, around.z, radius + 30)
}

function seesPoint(w: WorldRefs, p: Pt, y: number, q: { x: number; y: number; z: number }) {
	return w.terrain.lineOfSight(p.x, y, p.z, q.x, q.y, q.z) && !w.buildings.blocksLos(p.x, y, p.z, q.x, q.y, q.z)
}

/**
 * A spot close behind us (away from `threat`) where its gun cannot see our turret roof: behind a house first, else
 * down the back of a rise; the hull must fit there and the way back to it be clear of buildings. Null when there is
 * no such cover within ~25 m.
 */
export function coverFrom(w: WorldRefs, me: Tank, threat: Tank): Pt | null {
	const t = w.terrain
	const dx = me.pos.x - threat.pos.x
	const dz = me.pos.z - threat.pos.z
	const l = Math.hypot(dx, dz) || 1
	const ux = dx / l
	const uz = dz / l
	const gy = threat.pos.y + threat.view.hullTop + threat.view.gun.position.y
	const top = me.view.hullTop + me.def.shape.tH * 0.8
	const hidden = (p: Pt) =>
		!seesPoint(w, { x: threat.pos.x, z: threat.pos.z }, gy, { x: p.x, y: t.height(p.x, p.z) + top, z: p.z })
	const cands: Pt[] = []
	const b = w.buildings.nearest(me.pos.x, me.pos.z, 30)
	if (b) {
		const bx = b.box.x - threat.pos.x
		const bz = b.box.z - threat.pos.z
		const bl = Math.hypot(bx, bz) || 1
		const back = Math.max(b.box.hw, b.box.hd) + me.def.shape.hullL * 0.6 + 2
		cands.push({ x: b.box.x + (bx / bl) * back, z: b.box.z + (bz / bl) * back })
	}
	for (const d of [7, 11, 16, 22]) {
		for (const a of [0, 0.45, -0.45]) {
			const c = Math.cos(a)
			const s = Math.sin(a)
			cands.push({ x: me.pos.x + (ux * c - uz * s) * d, z: me.pos.z + (uz * c + ux * s) * d })
		}
	}
	for (const p of cands) {
		if (Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 28 || !usable(t, p.x, p.z)) continue
		if (w.props.rockAt(p.x, p.z, me.def.shape.hullW * 0.6)) continue
		if (!reachable(w, me, p)) continue
		if (hidden(p)) return p
	}
	return null
}

/**
 * A spot to hold the circle `z` from, facing an enemy coming from `from`: within `ring` of it, ahead of it or off to
 * its flanks (never behind it), behind a building when one is there (on its far side from the enemy), else on the
 * best ground. The tanks of a side spread out over such spots (`avoid`: theirs).
 */
export function holdSpot(
	w: WorldRefs,
	me: Tank,
	z: Pt & { radius?: number },
	from: Pt,
	ring: number,
	avoid: readonly Pt[],
): Pt {
	const t = w.terrain
	const edge = z.radius ?? CAPTURE.radius
	const facing = Math.atan2(from.x - z.x, from.z - z.z)
	let best: Pt | null = null
	let bs = -Infinity
	for (let i = 0; i < 12; i++) {
		// Within 100° either way of the enemy's direction, past the circle's edge
		const a = facing + (Math.random() - 0.5) * 3.5
		const d = edge + 8 + Math.random() * Math.max(0, ring - edge - 8)
		let p = { x: z.x + Math.sin(a) * d, z: z.z + Math.cos(a) * d }
		const b = w.buildings.nearest(p.x, p.z, 30)
		if (b) {
			const bx = b.box.x - from.x
			const bz = b.box.z - from.z
			const bl = Math.hypot(bx, bz) || 1
			const back = Math.max(b.box.hw, b.box.hd) + me.def.shape.hullL * 0.6 + 2
			p = { x: b.box.x + (bx / bl) * back, z: b.box.z + (bz / bl) * back }
		}
		if (!usable(t, p.x, p.z) || crowded(p, avoid) || slopeAt(t, p.x, p.z) > 0.3) continue
		if (w.buildings.collideCircle(p.x, p.z, me.radius + 1, pushTmp)) continue
		const off = Math.hypot(p.x - z.x, p.z - z.z)
		if (off > ring + 20) continue
		const s = (b ? 10 : 0) + (t.height(p.x, p.z) - t.height(z.x, z.z)) * 0.3 - Math.abs(off - ring * 0.6) * 0.05
		if (s > bs) {
			bs = s
			best = p
		}
	}
	return best ?? vantage(w, z, ring, { bushes: true, avoid })
}

const pushTmp = { x: 0, z: 0 }

/** A spot to wait at within `radius` of `around`, out of sight from `from` (behind a rise or a building) if there is one. */
export function shelter(w: WorldRefs, me: Tank, around: Pt, radius: number, from: Pt, avoid: readonly Pt[]): Pt {
	const t = w.terrain
	const eye = { x: from.x, y: t.height(from.x, from.z) + BOT_AI.positions.eye, z: from.z }
	const top = me.view.hullTop + me.def.shape.tH * 0.8
	let best: Pt | null = null
	let bs = -Infinity
	for (let i = 0; i < 16; i++) {
		const a = Math.random() * Math.PI * 2
		const d = Math.sqrt(Math.random()) * radius
		const p = { x: around.x + Math.cos(a) * d, z: around.z + Math.sin(a) * d }
		if (!usable(t, p.x, p.z) || crowded(p, avoid) || slopeAt(t, p.x, p.z) > 0.3) continue
		if (w.buildings.collideCircle(p.x, p.z, me.radius + 1, pushTmp)) continue
		const s = (seesPoint(w, p, t.height(p.x, p.z) + top, eye) ? 0 : 60) - d * 0.3
		if (s > bs) {
			bs = s
			best = p
		}
	}
	return best ?? t.findSpot(around.x, around.z, radius)
}

/**
 * The hull fits on `p` clear of the buildings, and the straight way back to it (the hull's width, a metre over the
 * ground) runs past them: a bot reversing into cover must not back into a wall.
 */
function reachable(w: WorldRefs, me: Tank, p: Pt): boolean {
	if (w.buildings.collideCircle(p.x, p.z, me.radius + 1, pushTmp)) return false
	const dx = p.x - me.pos.x
	const dz = p.z - me.pos.z
	const l = Math.hypot(dx, dz) || 1
	const half = me.def.shape.hullW / 2 + 0.3
	const y0 = me.pos.y + 1
	const y1 = w.terrain.height(p.x, p.z) + 1
	for (const k of [-1, 0, 1]) {
		const ox = (-dz / l) * half * k
		const oz = (dx / l) * half * k
		if (w.buildings.raySegment(me.pos.x + ox, y0, me.pos.z + oz, p.x + ox, y1, p.z + oz) >= 0) return false
	}
	return true
}

/** Random usable point near (x, z), kept inside the map. */
export function scatterNear(t: Terrain, x: number, z: number, spread: number, half: number): Pt {
	for (let i = 0; i < 20; i++) {
		const p = { x: clampTo(x + jitter(spread), half), z: clampTo(z + jitter(spread), half) }
		if (usable(t, p.x, p.z)) return p
	}
	return t.findSpot(clampTo(x, half), clampTo(z, half), spread)
}

const clampTo = (v: number, half: number) => Math.max(-half, Math.min(half, v))
