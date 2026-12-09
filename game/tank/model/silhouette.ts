import { outlineTopAt, roofRun, type HullDims } from './builder'
import { trackOutline } from './tracks'
import type { TrackRun } from './wheels'

/** How many heights the hull's top line is sampled at, nose to tail. */
const SAMPLES = 96

/**
 * The hull as a shell meets it, seen from the side: the ends of its hit box along the hull and, between them, how
 * high it stands at each point (`tops`, evenly spaced from `z0` to `z1`; null for a lorry or a half-track's lorry
 * front, whose box stays a plain one). The box alone would be full of air over a low nose or a stepped front deck.
 */
export interface HullSilhouette {
	z0: number
	z1: number
	tops: Float32Array | null
}

/**
 * The hit box runs from the hull's rear to its nose and out to the ends of the tracks where they reach past it
 * (`ShapeDef.hullZ` sets it by hand). Its top line: the fender line everywhere (the tracks and fenders run the whole
 * length), the upper hull's outline over it, and up to the roof under whatever stands on the hull down to there (a
 * driver's cab, machine-gun turrets, a casemate built down to the fenders, a launcher's pedestal).
 */
export function hullSilhouette(d: HullDims, track: TrackRun | null): HullSilhouette {
	const s = d.shape
	let z0 = -s.hullL / 2
	let z1 = s.hullL / 2
	if (s.hullZ) [z0, z1] = s.hullZ
	else if (track && s.running.kind === 'tracks') {
		const zs = trackOutline(track).map(([z]) => z)
		z0 = Math.min(z0, ...zs)
		z1 = Math.max(z1, ...zs)
	}
	if (s.running.kind === 'truck' || s.hullLook.bonnet) return { z0, z1, tops: null }
	const look = s.hullLook
	const roofFront = roofRun(d.outline)[1]
	const mg = look.mgTurrets
	const mgTop = mg ? outlineTopAt(d.outline, mg.z) + mg.h : 0
	const casemate = !s.turret && !s.launcher && s.turretLook?.toFenders
	const tops = new Float32Array(SAMPLES)
	for (let i = 0; i < SAMPLES; i++) {
		const z = z0 + ((z1 - z0) * i) / (SAMPLES - 1)
		let h = Math.max(d.y0, outlineTopAt(d.outline, z))
		if (look.cab && z >= roofFront && z <= roofFront + look.cab.len) h = d.top
		if (mg && Math.abs(z - mg.z) <= mg.r) h = Math.max(h, mgTop)
		if (casemate && Math.abs(z - s.tZ) <= s.tL / 2) h = d.top
		if (s.launcher && Math.abs(z - s.tZ) <= 0.3) h = d.top
		tops[i] = Math.min(d.top, h)
	}
	return { z0, z1, tops }
}

/** Height of the silhouette's top line at z (m along the hull from its origin), over the hull's own ground. */
export function silhouetteTop(h: HullSilhouette, top: number, z: number): number {
	if (!h.tops) return top
	const k = ((z - h.z0) / (h.z1 - h.z0)) * (SAMPLES - 1)
	if (k <= 0) return h.tops[0]
	if (k >= SAMPLES - 1) return h.tops[SAMPLES - 1]
	const i = Math.floor(k)
	return h.tops[i] + (h.tops[i + 1] - h.tops[i]) * (k - i)
}
