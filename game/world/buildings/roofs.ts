import * as THREE from 'three'
import { C, STATE_BIT, type BuildContext } from './builder'
import { tilted } from './houses'

// Roof shapes besides the plain gable: a profile across the roof (its two feet first, then over the top from the right
// one to the left), drawn along the building's depth, and the charred frame such a roof leaves when it burns.

export type Profile = readonly (readonly [number, number])[]
type At = (lx: number, lz: number) => [number, number]

export const gable = (w: number, h: number): Profile => [
	[-w / 2, 0],
	[w / 2, 0],
	[0, h],
]

/** A gambrel: steep from the eaves, flatter to the ridge. */
export const gambrel = (w: number, h: number): Profile => [
	[-w / 2, 0],
	[w / 2, 0],
	[w * 0.34, h * 0.66],
	[0, h],
	[-w * 0.34, h * 0.66],
]

/** A round barrel roof. */
export const arch = (w: number, h: number): Profile => {
	const n = 8
	return [
		[-w / 2, 0],
		...Array.from({ length: n }, (_, i): [number, number] => {
			const a = (i / n) * Math.PI
			return [(Math.cos(a) * w) / 2, Math.sin(a) * h]
		}),
	]
}

/** The end walls under a roof of profile `p`, `d` long, its feet at `y0`: the profile a little smaller, in the wall's colour. */
export function ends(ctx: BuildContext, at: At, rot: number, color: THREE.Color, y0: number, p: Profile, d: number) {
	const small = p.map(([x, y]): [number, number] => [x * 0.88, y * 0.88])
	for (const end of [1, -1]) {
		const [x, z] = at(0, end * (d / 2 + 0.01))
		ctx.b.profile(small, 0.08, color, x, y0 + 0.02, z, rot)
	}
}

const CHAR = C.timber.clone().multiplyScalar(0.5)

/**
 * The frame of a burnt roof, drawn in state 3 only: charred rafters along the profile, some fallen, some broken off
 * half way. For a building whose walls state 3 leaves standing (one storey: `DESTRUCTION.cut`), else they would hang
 * in the air.
 */
export function rafters(ctx: BuildContext, at: At, rot: number, y0: number, p: Profile, d: number) {
	const { b, look } = ctx
	const n = Math.max(3, Math.round(d / 2.6))
	b.mask = STATE_BIT[3]
	for (let k = 0; k < n; k++) {
		const fate = look()
		if (fate < 0.25) continue
		const lz = ((k + 0.5) / n - 0.5) * d * 0.92
		const spans = p.length - 1
		const left = fate < 0.55 ? Math.ceil(spans / 2) : spans
		for (let i = 0; i < left; i++) {
			const [x0, h0] = p[i + 1]
			const [x1, h1] = p[(i + 2) % p.length]
			const [x, z] = at((x0 + x1) / 2, lz)
			const bar = new THREE.BoxGeometry(Math.hypot(x1 - x0, h1 - h0) + 0.1, 0.18, 0.18)
			b.shape(bar, CHAR, tilted(x, y0 + (h0 + h1) / 2, z, rot, Math.atan2(h1 - h0, x1 - x0)))
		}
	}
	b.mask = null
}
