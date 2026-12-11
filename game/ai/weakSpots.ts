import type * as THREE from 'three'
import type { Tank } from '../tank/tank'

/** A spot on a target in its own frame (m forward, to its left, up from its base) and what a shell there is worth. */
export interface WeakSpot {
	along: number
	across: number
	up: number
	worth: number
}

/** Where on `t` a spot in its frame is in the world. */
export function spotPoint(t: Tank, s: WeakSpot, out: THREE.Vector3): THREE.Vector3 {
	return out.set(
		t.pos.x + t.fx * s.along + t.fz * s.across,
		t.pos.y + s.up,
		t.pos.z + t.fz * s.along - t.fx * s.across,
	)
}

/**
 * The spots a scout's gunner tries on `t`: along the hull, the lower front plate, the turret's foot and its middle,
 * and the driver's hatch where the target's model has one.
 */
export function weakSpots(t: Tank): WeakSpot[] {
	const s = t.def.shape
	const top = t.view.hullTop
	// The turret's centre along the hull (a casemate's sits where its box is)
	const tAlong = (t.turretBox.x - t.pos.x) * t.fx + (t.turretBox.z - t.pos.z) * t.fz
	const spots: WeakSpot[] = [
		{ along: s.hullL * 0.3, across: 0, up: top * 0.6, worth: 0 },
		{ along: 0, across: 0, up: top * 0.6, worth: 0 },
		{ along: -s.hullL * 0.35, across: 0, up: top * 0.6, worth: 0 },
		{ along: s.hullL * 0.4, across: 0, up: top * 0.3, worth: 0 },
		// The ring's own band at the turret's foot (`ZONES.ringBand`)
		{ along: tAlong, across: 0, up: top + s.tH * 0.1, worth: 0 },
		{ along: tAlong, across: 0, up: top + s.tH * 0.5, worth: 0 },
	]
	// The driver's hatch or visor, where the target's model has one
	const visor = t.view.spots.hull.find((v) => v.zone === 'visor')
	if (visor)
		spots.push({
			along: s.hullL * 0.5,
			across: (visor.a0 + visor.a1) / 2,
			up: (visor.b0 + visor.b1) / 2,
			worth: 0,
		})
	return spots
}
