import * as THREE from 'three'
import { TERRAIN_GEN, WORLD } from '../../config'
import type { Simplex2D } from '../../core/noise'
import type { LayoutTarget } from './layoutTarget'
import { WATER_LEVEL, type Crossing, type LanePoint, type Rnd } from './types'

const { smoothstep } = THREE.MathUtils

interface RiverParams {
	cos: number
	sin: number
	off: number
	amp: number
	freq: number
	phase: number
	noise: number
}

/**
 * The meandering river, in its own frame: `u` across the river (positive toward bases[1]), `v` along it.
 * The random parameters are drawn in the constructor (part of the map's RNG sequence).
 */
export class River {
	private readonly p: RiverParams

	constructor(
		readonly present: boolean,
		readonly width: number,
		rot: number,
		r: Rnd,
		private readonly noise: Simplex2D,
	) {
		this.p = {
			cos: Math.cos(rot),
			sin: Math.sin(rot),
			off: (r() - 0.5) * 200,
			amp: 20 + r() * 40,
			freq: 0.006 + r() * 0.006,
			phase: r() * 6.28,
			noise: 15 + r() * 20,
		}
	}

	private toUV(x: number, z: number): [number, number] {
		const { cos, sin } = this.p
		return [x * cos + z * sin, -x * sin + z * cos]
	}
	private toWorld(u: number, v: number): [number, number] {
		const { cos, sin } = this.p
		return [u * cos - v * sin, u * sin + v * cos]
	}
	/** River centre `u` for a given `v`: a slow meander plus noise. */
	private centreU(v: number): number {
		const p = this.p
		return p.off + p.amp * Math.sin(v * p.freq + p.phase) + p.noise * this.noise.noise(v * 0.004, 7.3)
	}

	/** Signed distance across the river axis (negative on the bases[0] side); +∞ when the map has no river. */
	dist(x: number, z: number): number {
		if (!this.present) return Infinity
		const [u, v] = this.toUV(x, z)
		return u - this.centreU(v)
	}

	/** −1 / +1 for the two banks, 0 when there is no river. */
	side(x: number, z: number): -1 | 0 | 1 {
		return this.present ? (Math.sign(this.dist(x, z)) as -1 | 0 | 1) : 0
	}

	/**
	 * River valley: the bed, a low bank up to the floodplain a couple of metres above the water, then the valley side
	 * climbing gently back to the surrounding ground; fords raise the bed.
	 */
	valley(h: number, crossings: readonly Crossing[], x: number, z: number): number {
		const rd = Math.abs(this.dist(x, z))
		const w = this.width / 2
		const plain = Math.min(h, WATER_LEVEL + TERRAIN_GEN.floodplain)
		// The valley side is wider where the surrounding ground is higher (slope ≤ ~0.15)
		const sideW = 90 + Math.max(0, h - plain - 6) * 8
		if (rd >= w + TERRAIN_GEN.riverBank + sideW) return h
		const ground =
			plain + (h - plain) * smoothstep(rd, w + TERRAIN_GEN.riverBank, w + TERRAIN_GEN.riverBank + sideW)
		let fordK = 0
		for (const c of crossings) {
			if (c.kind !== 'ford') continue
			const along = Math.abs(-(x - c.x) * c.nz + (z - c.z) * c.nx)
			fordK = Math.max(fordK, 1 - smoothstep(along, 10, c.half))
		}
		const bed = WATER_LEVEL - 2.4 + fordK * 1.9 + 0.4 * this.noise.noise(x * 0.1, z * 0.1)
		const k = smoothstep(rd, w, w + TERRAIN_GEN.riverBank)
		return rd < w ? bed : bed + (Math.max(ground, bed + 1) - bed) * k
	}

	/** A bridge or ford at river coordinate `v`, square to the local flow. Bridges draw their style from `r`. */
	crossing(v: number, kind: Crossing['kind'], r: Rnd): Crossing {
		const u = this.centreU(v)
		const s = (this.centreU(v + 2) - this.centreU(v - 2)) / 4
		const inv = 1 / Math.hypot(1, s)
		const { cos, sin } = this.p
		const [x, z] = this.toWorld(u, v)
		// Normal (1, −s) in the river frame, expressed in world space
		const nx = (cos + s * sin) * inv
		const nz = (sin - s * cos) * inv
		const w = this.width / 2
		if (kind === 'ford') return { kind, x, z, nx, nz, half: 26, hw: w + 20, h: 0, ramp: 0, style: 'stone' }
		const style = r() < 0.5 ? 'stone' : 'wood'
		return { kind, x, z, nx, nz, half: w + 22, hw: WORLD.bridgeWidth / 2, h: 0, ramp: WORLD.bridgeRamp[0], style }
	}
}

/** Waypoints through a crossing, starting on the bank `fromSide` (−1 / +1) and ending on the far bank. */
export function crossingPath(c: Crossing, fromSide: number): LanePoint[] {
	const at = (d: number): LanePoint => ({ x: c.x + c.nx * d, z: c.z + c.nz * d, fixed: true })
	if (c.kind === 'ford') return [at(fromSide * 30), at(0), at(-fromSide * 30)]
	const near = c.half + 8
	const far = c.half + c.ramp + 12
	return [at(fromSide * far), at(fromSide * near), at(0), at(-fromSide * near), at(-fromSide * far)]
}

/**
 * (x, z) is on a crossing's own ground: a bridge's deck and embankment with their shoulders, or a ford's shallow bed
 * and the banks down to it.
 */
export function nearCrossing(crossings: readonly Crossing[], x: number, z: number): boolean {
	for (const c of crossings) {
		const dx = x - c.x
		const dz = z - c.z
		const across = Math.abs(dx * c.nx + dz * c.nz) // across the river, along the crossing
		const along = Math.abs(-dx * c.nz + dz * c.nx) // along the river
		if (c.kind === 'bridge' && across < c.half + c.ramp + 4 && along < c.hw + 25) return true
		if (c.kind === 'ford' && across < c.hw + 10 && along < c.half + 10) return true
	}
	return false
}

/** The standing bridge whose deck covers (x, z), if any. */
export function deckAt(crossings: readonly Crossing[], x: number, z: number): Crossing | null {
	for (const c of crossings) {
		if (c.kind !== 'bridge' || c.down) continue
		const dx = x - c.x
		const dz = z - c.z
		const reach = c.half + c.hw
		if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
		if (Math.abs(dx * c.nx + dz * c.nz) <= c.half && Math.abs(-dx * c.nz + dz * c.nx) <= c.hw) return c
	}
	return null
}

/** On the embankment road of a bridge: from under the deck's end out to the end of its ramp. */
export function onBridgeRamp(crossings: readonly Crossing[], x: number, z: number): boolean {
	for (const c of crossings) {
		if (c.kind !== 'bridge') continue
		const dx = x - c.x
		const dz = z - c.z
		const reach = c.half + c.ramp + 12
		if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue
		const along = Math.abs(dx * c.nx + dz * c.nz)
		const across = Math.abs(-dx * c.nz + dz * c.nx)
		if (along >= c.half - 3 && along <= c.half + c.ramp && across <= c.hw + 1) return true
	}
	return false
}

/** Bridge decks: a little below the lower bank, always above the water; the ramp grows with the higher bank. */
export function setBridgeDecks(t: Pick<LayoutTarget, 'crossings' | 'heightAnalytic'>) {
	for (const c of t.crossings) {
		if (c.kind !== 'bridge') continue
		const reach = c.half + WORLD.bridgeRamp[0]
		const g = [-1, 1].map((s) => t.heightAnalytic(c.x + c.nx * s * reach, c.z + c.nz * s * reach, false))
		c.h = THREE.MathUtils.clamp(Math.min(g[0], g[1]) - 2, WATER_LEVEL + 2.5, WATER_LEVEL + 6)
		c.ramp = THREE.MathUtils.clamp((Math.max(g[0], g[1]) - c.h) / 0.22, WORLD.bridgeRamp[0], WORLD.bridgeRamp[1])
	}
}

/** Bridge embankments: flat at deck height past each deck end, then rising to the natural ground over the ramp. */
export function withEmbankment(h: number, c: Crossing, x: number, z: number): number {
	const dx = x - c.x
	const dz = z - c.z
	const reach = c.half + c.ramp + 24
	if (Math.abs(dx) > reach || Math.abs(dz) > reach) return h
	const along = Math.abs(dx * c.nx + dz * c.nz)
	const across = Math.abs(-dx * c.nz + dz * c.nx)
	if (along < c.half - 12 || along > c.half + c.ramp || across > c.hw + 22) return h
	// Under the last metres of the deck the bank is cut so it never pokes through; past the end, the embankment
	// climbs linearly: the gentlest climb for a given ramp
	const ramp = THREE.MathUtils.clamp((along - c.half - 2) / (c.ramp - 2), 0, 1)
	const emb = along < c.half - 3 ? Math.min(h, c.h - 0.2) : c.h + (Math.max(h, WATER_LEVEL + 1.2) - c.h) * ramp
	// Side slopes no steeper than ~0.33: the shoulder widens with the embankment's height
	return h + (emb - h) * (1 - smoothstep(across, c.hw, c.hw + Math.max(4, Math.abs(emb - h) * 3)))
}
