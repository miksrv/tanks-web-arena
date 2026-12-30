import * as THREE from 'three'
import { POINTS, STRUCTURES } from '../../config'
import type { Terrain } from '../terrain'
import { frameAt, type BuildContext } from './builder'

const { front: FRONT, side: SIDE, thick: THICK, height: HEIGHT, routeClear: ROUTE_CLEAR } = STRUCTURES.revetment
const earth = new THREE.Color(STRUCTURES.revetment.earth)
const sandbag = new THREE.Color(STRUCTURES.revetment.sandbag)

/** May a revetment stand here: open, level, dry ground clear of buildings. */
export function revetmentFits(ctx: BuildContext, x: number, z: number): boolean {
	const t = ctx.t
	if (STRUCTURES.revetment.badGround.includes(t.biome(x, z)) || !t.passable(x, z) || t.waterDepth(x, z) > 0)
		return false
	// Off the bots' routes: a tank driving along a lane must not blunder into the U
	if (t.routeDist(x, z) < ROUTE_CLEAR) return false
	if (t.lanes.some((lane) => lane.some((p) => Math.hypot(p.x - x, p.z - z) < ROUTE_CLEAR))) return false
	const h = t.height(x, z)
	for (const [dx, dz] of [
		[6, 0],
		[-6, 0],
		[0, 6],
		[0, -6],
	])
		if (Math.abs(t.height(x + dx, z + dz) - h) > 1.2) return false
	return ctx.list.every((b) => Math.hypot(b.box.x - x, b.box.z - z) > 18)
}

/** Facing: toward the enemy side of the map for whoever would use it (the base axis, sign by the half it is on). */
function facing(t: Terrain, x: number, z: number): number {
	const { dx, dz } = t.axis
	const sign = x * dx + z * dz < 0 ? 1 : -1
	return Math.atan2(dx * sign, dz * sign)
}

/** An earth U open at the back: a front berm and two side berms with a row of sandbags on top. */
export function revetment(ctx: BuildContext, x: number, z: number, face: number) {
	const { t, b } = ctx
	const y = t.height(x, z) - 0.25
	// Builder frame: local x along the facing, local z across it
	const rot = Math.atan2(-Math.cos(face), Math.sin(face))
	const at = frameAt(x, z, -rot)
	const parts: [number, number, number, number][] = [
		[FRONT / 2 - THICK / 2 + 2, 0, THICK, FRONT],
		[0.5, FRONT / 2 - THICK / 2, SIDE, THICK],
		[0.5, -(FRONT / 2 - THICK / 2), SIDE, THICK],
	]
	for (const [a, s, w, d] of parts) {
		const [px, pz] = at(a, s)
		const py = Math.min(y, t.height(px, pz) - 0.25)
		b.box(w, HEIGHT, d, earth, px, py + HEIGHT / 2, pz, rot)
		b.box(w * 0.92, 0.28, d * 0.92, sandbag, px, py + HEIGHT + 0.12, pz, rot)
		ctx.place('wall', px, pz, w, d, rot, py, HEIGHT + 0.25)
	}
}

/**
 * Tank revetments. Always: two or three beyond the bank of each base, facing the enemy, and one or two on each
 * side's approach to every neutral circle (cover for whoever comes to take it). With `features.revetments`: one more
 * on the highest open ground of each flank in each half of the map, where it overlooks the middle. Spots are drawn
 * from the map's RNG and kept only on open, level ground.
 */
export function revetments(ctx: BuildContext) {
	const { t, rnd } = ctx
	const { dx, dz, px, pz } = t.axis
	const cfg = STRUCTURES.revetment
	const spots: { x: number; z: number }[] = []
	const span = (r: readonly [number, number]) => r[0] + rnd() * (r[1] - r[0])
	const put = (x: number, z: number, clear: number, face = facing(t, x, z)): boolean => {
		if (!revetmentFits(ctx, x, z) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < clear)) return false
		spots.push({ x, z })
		revetment(ctx, x, z, face)
		return true
	}
	for (const [i, base] of t.bases.entries()) {
		const f = i === 0 ? 1 : -1
		const n = 2 + Math.floor(rnd() * 2)
		for (let k = 0, tries = 0; k < n && tries < 40; tries++) {
			const ahead = span(cfg.baseAhead)
			const across = (rnd() - 0.5) * cfg.baseAcross
			if (put(base.x + dx * f * ahead + px * across, base.z + dz * f * ahead + pz * across, 20)) k++
		}
	}
	// A neutral circle: each side finds cover on its own approach, just outside the ring
	for (const p of t.neutrals) {
		for (const f of [-1, 1]) {
			const n = p.place === 'height' ? POINTS.heightRevetments : 1 + Math.floor(rnd() * 2)
			// It faces across the point, whichever half of the map the point lies in
			const face = Math.atan2(-dx * f, -dz * f)
			for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
				const back = span(cfg.pointBack)
				const across = (rnd() < 0.5 ? -1 : 1) * span(cfg.pointAcross)
				if (put(p.x + dx * f * back + px * across, p.z + dz * f * back + pz * across, 22, face)) k++
			}
		}
	}
	if (!t.features.revetments) return
	// Flank heights: the highest of a few candidates on each flank of each half
	for (const f of [-1, 1]) {
		for (const side of [-1, 1]) {
			let best: { x: number; z: number; h: number } | null = null
			for (let c = 0; c < 30; c++) {
				const u = f * span(cfg.flankAlong)
				const v = side * span(cfg.flankAcross)
				const x = dx * u + px * v
				const z = dz * u + pz * v
				if (!revetmentFits(ctx, x, z) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 40)) continue
				const h = t.height(x, z)
				if (!best || h > best.h) best = { x, z, h }
			}
			if (best) put(best.x, best.z, 0)
		}
	}
}
