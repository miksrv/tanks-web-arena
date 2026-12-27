import * as THREE from 'three'
import { RELIEF, TERRAIN_RES, WORLD, WORLD_HALF } from '../../config'
import type { Simplex2D } from '../../core/noise'
import type { LayoutAxis, Relief } from './types'

const { smoothstep } = THREE.MathUtils

/** m between heightmap samples on the current map. */
export const cellSize = () => (WORLD_HALF * 2) / (TERRAIN_RES - 1)

/**
 * Knolls (kurgans) on a plain: at most one per `knollCell`, its place, size and height from the noise. Each is a low
 * rounded mound a tank can sit hull-down behind.
 */
function knolls(n: Simplex2D, x: number, z: number): number {
	const { knollCell: cell, knollRadius, knollHeight } = RELIEF
	const ci = Math.floor(x / cell)
	const cj = Math.floor(z / cell)
	let h = 0
	for (let j = cj - 1; j <= cj + 1; j++) {
		for (let i = ci - 1; i <= ci + 1; i++) {
			if (n.noise(i * 5.13 + 9, j * 4.37 - 2) < RELIEF.knollCut) continue
			const kx = (i + 0.5 + 0.35 * n.noise(i * 7.31 + 1, j * 3.17)) * cell
			const kz = (j + 0.5 + 0.35 * n.noise(i * 2.71 - 4, j * 9.13 + 2)) * cell
			const size = 0.5 + 0.5 * n.noise(i * 3.3 + 20, j * 6.1 - 11)
			const r = knollRadius[0] + (knollRadius[1] - knollRadius[0]) * size
			const top = knollHeight[0] + (knollHeight[1] - knollHeight[0]) * size
			h = Math.max(h, top * (1 - smoothstep(Math.hypot(x - kx, z - kz), r * 0.2, r)))
		}
	}
	return h
}

/** Height of the base relief at (x, z) for each relief style, before erosion. `side`: the flank of the heights. */
function reliefNoise(
	style: Relief,
	n: Simplex2D,
	hills: number,
	axis: LayoutAxis,
	rc: number,
	rs: number,
	side: number,
	x: number,
	z: number,
): number {
	const bumps = () => WORLD.detail * n.noise(x * 0.03, z * 0.03)
	switch (style) {
		case 'plains': // wide, low swells and softer bumps
			return hills * 0.4 * n.fbm(x * 0.0028, z * 0.0028, 3) + WORLD.detail * 0.6 * n.noise(x * 0.03, z * 0.03)
		case 'ridges': {
			// long crests in a random direction: ridged noise stretched 3:1
			const u = x * rc + z * rs
			const v = -x * rs + z * rc
			const ridge = 1 - Math.abs(n.noise(u * 0.0022 + 5, v * 0.0066 - 3))
			return hills * (0.9 * ridge * ridge - 0.35) + hills * 0.35 * n.fbm(x * 0.0038, z * 0.0038, 3) + bumps()
		}
		case 'valley': {
			// a lowland along the base-to-base axis, ground climbing toward both flanks
			const p = Math.abs(x * axis.px + z * axis.pz)
			return hills * 0.6 * n.fbm(x * 0.0038, z * 0.0038, 4) + 16 * smoothstep(p, 110, 420) + bumps()
		}
		case 'steppe': {
			// Nearly flat, cut by long meandering gullies along the zero lines of a low-frequency noise
			const ridged = 1 - Math.abs(n.noise(x * 0.0042 + 17, z * 0.0042 - 9))
			const gully = smoothstep(ridged, RELIEF.gullyEdge[0], RELIEF.gullyEdge[1]) * RELIEF.gullyDepth
			return (
				hills * 0.22 * n.fbm(x * 0.0025, z * 0.0025, 3) +
				WORLD.detail * 0.5 * n.noise(x * 0.03, z * 0.03) -
				gully
			)
		}
		case 'pass': {
			// A ridge across the base axis, low saddles where the lanes cross it
			const u = Math.abs(x * axis.dx + z * axis.dz)
			const p = x * axis.px + z * axis.pz
			const saddle = Math.max(
				...RELIEF.saddles.map((v) => 1 - smoothstep(Math.abs(p - v), ...RELIEF.saddleWidth)),
			)
			const ridge = RELIEF.ridgeHeight * (1 - smoothstep(u, ...RELIEF.ridgeSpan)) * (1 - 0.85 * saddle)
			return hills * 0.5 * n.fbm(x * 0.0038, z * 0.0038, 4) + ridge + bumps()
		}
		case 'heights': {
			// One broad hill on a flank, on the line between the two sides, and a lowland on the other flank: the hill
			// overlooks the middle of the map, so the flank is worth a fight
			const u = x * axis.dx + z * axis.dz
			const p = x * axis.px + z * axis.pz
			const [r0, r1] = RELIEF.heightsRadius
			const hill = 1 - smoothstep(Math.hypot(u / 1.25, p - side * RELIEF.heightsAt), r0, r1)
			const low = 1 - smoothstep(Math.hypot(u / 1.25, p + side * RELIEF.heightsAt), r0, r1 * 1.15)
			const ground = hills * 0.35 * n.fbm(x * 0.0038, z * 0.0038, 3)
			return ground + RELIEF.heightsTop * hill - RELIEF.heightsLow * low + bumps()
		}
		case 'knolls':
			return hills * 0.3 * n.fbm(x * 0.0028, z * 0.0028, 3) + knolls(n, x, z) + 0.6 * bumps()
		default:
			// Long swells under the hills: the ground rises and falls over half the map, not only from hill to hill
			return (
				hills * 0.8 * n.fbm(x * 0.0038, z * 0.0038, 4) +
				hills * RELIEF.swell * n.noise(x * 0.0016 + 31, z * 0.0016 - 17) +
				bumps()
			)
	}
}

/**
 * Thermal erosion: grain slides off every slope steeper than `WORLD.maxSlope` until none is left. Gauss–Seidel:
 * each neighbour pair is settled in place, so a pass never overshoots; ~30 passes reach a fixed point.
 */
function erode(g: Float32Array) {
	settleSlopes(g, WORLD.maxSlope, RELIEF.erosionPasses)
}

/**
 * The erosion itself, on any heightmap-sized grid: no slope steeper than `slope` (rise per metre) is left after
 * `passes`. A cell marked in `fixed` keeps its height (its neighbour gives way alone); between two fixed cells
 * nothing moves. It stops early once a pass has moved nothing: the rest would not either.
 */
export function settleSlopes(g: Float32Array, slope: number, passes: number, fixed?: Uint8Array) {
	const r = TERRAIN_RES
	const lim = slope * cellSize()
	const limD = lim * Math.SQRT2
	let moved = true
	const settle = (a: number, b: number, l: number) => {
		const d = g[a] - g[b]
		const over = Math.abs(d) - l
		if (over <= 0) return
		const fa = fixed ? fixed[a] : 0
		const fb = fixed ? fixed[b] : 0
		if (fa && fb) return
		// The share each cell gives way by: half each, or all of it when the other one is fixed
		const s = Math.sign(d) * over
		const ha = g[a]
		const hb = g[b]
		g[a] -= s * (fa ? 0 : fb ? 1 : 0.5)
		g[b] += s * (fb ? 0 : fa ? 1 : 0.5)
		// As stored (32 bits): a step too small to be kept is no move
		if (g[a] !== ha || g[b] !== hb) moved = true
	}
	for (let pass = 0; pass < passes && moved; pass++) {
		moved = false
		for (let j = 0; j < r - 1; j++) {
			for (let i = 0; i < r - 1; i++) {
				const k = j * r + i
				settle(k, k + 1, lim)
				settle(k, k + r, lim)
				settle(k, k + r + 1, limD)
				if (i > 0) settle(k, k + r - 1, limD)
			}
		}
	}
}

/**
 * Rounds what the erosion leaves: it caps every slope at one gradient, so a hill's side meets its top and its foot
 * in a crease. A few passes of a 1-2-1 blur along both axes turn the creases into curves (and only ever make a
 * slope gentler).
 */
function smooth(g: Float32Array) {
	const r = TERRAIN_RES
	const tmp = new Float32Array(g.length)
	const at = (i: number) => Math.min(r - 1, Math.max(0, i))
	for (let pass = 0; pass < RELIEF.smoothPasses; pass++) {
		for (let j = 0; j < r; j++)
			for (let i = 0; i < r; i++)
				tmp[j * r + i] = (g[j * r + at(i - 1)] + 2 * g[j * r + i] + g[j * r + at(i + 1)]) / 4
		for (let j = 0; j < r; j++)
			for (let i = 0; i < r; i++)
				g[j * r + i] = (tmp[at(j - 1) * r + i] + 2 * tmp[j * r + i] + tmp[at(j + 1) * r + i]) / 4
	}
}

/**
 * The rolling base relief on the heightmap grid: fbm hills plus small bumps, then thermal erosion and a smoothing.
 * Hilly maps keep their valleys and crests but lose the cliffs: tall hills turn into rounded plateaus with climbable
 * sides, hollows into basins. `ridgeAngle` orients the ridges style, `side` (±1) is the flank of the heights style.
 */
export function bakeRelief(
	style: Relief,
	n: Simplex2D,
	hills: number,
	axis: LayoutAxis,
	ridgeAngle: number,
	side: number,
) {
	const g = new Float32Array(TERRAIN_RES * TERRAIN_RES)
	const rc = Math.cos(ridgeAngle)
	const rs = Math.sin(ridgeAngle)
	const CELL_SIZE = cellSize()
	for (let j = 0; j < TERRAIN_RES; j++) {
		for (let i = 0; i < TERRAIN_RES; i++) {
			const x = -WORLD_HALF + i * CELL_SIZE
			const z = -WORLD_HALF + j * CELL_SIZE
			g[j * TERRAIN_RES + i] = reliefNoise(style, n, hills, axis, rc, rs, side, x, z)
		}
	}
	erode(g)
	smooth(g)
	// The lowest ground settles into a flat-bottomed lowland just above the water, never a flood
	const [low, deep] = RELIEF.floor
	for (let i = 0; i < g.length; i++) if (g[i] < low) g[i] = low - deep * Math.tanh((low - g[i]) / deep)
	return g
}

/** Bilinear sample of a heightmap-sized grid, clamped at the world edge. */
export function sampleClamped(g: Float32Array, x: number, z: number): number {
	const n = TERRAIN_RES - 1
	const r = TERRAIN_RES
	const fx = THREE.MathUtils.clamp(((x + WORLD_HALF) / (WORLD_HALF * 2)) * n, 0, n - 1e-6)
	const fz = THREE.MathUtils.clamp(((z + WORLD_HALF) / (WORLD_HALF * 2)) * n, 0, n - 1e-6)
	const i = Math.floor(fx)
	const j = Math.floor(fz)
	const tx = fx - i
	const tz = fz - j
	return (
		(g[j * r + i] * (1 - tx) + g[j * r + i + 1] * tx) * (1 - tz) +
		(g[(j + 1) * r + i] * (1 - tx) + g[(j + 1) * r + i + 1] * tx) * tz
	)
}

/** Lakes sit in hollows: the centre and a ring at 2.5 r must all be low ground (`relief`: the baked relief's sampler). */
export function inHollow(relief: (x: number, z: number) => number, x: number, z: number, rr: number): boolean {
	if (8 + relief(x, z) > 13) return false
	for (let a = 0; a < 8; a++) {
		const h = 8 + relief(x + Math.cos(a * 0.785) * rr * 2.5, z + Math.sin(a * 0.785) * rr * 2.5)
		if (h > 15) return false
	}
	return true
}
