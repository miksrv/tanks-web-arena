import * as THREE from 'three'
import { TANK_LOOK, TANK_PAINT, ZONES, type OutlinePoint, type PaintSeason, type ShapeDef } from '../../config'
import { IDENTITY } from '../../core/math'
import { MergedGeometryBuilder, placeEuler, type Painter } from '../../core/geometryBuilder'
import { markEdges } from './shading'

// Local frame: forward = +z, up = +y, +x = the vehicle's left side; origin on the ground under the hull centre.

/** A track's width where the chassis gives none (`RunningGear.trackW`), m. */
export const TRACK_W = 0.55

/** Tank palette. `paint` is the tint of painted parts: their colour comes from the nation's paint texture. */
export const C = {
	paint: new THREE.Color('#ffffff'),
	track: new THREE.Color('#3f3b36'),
	rubber: new THREE.Color('#45423d'),
	steel: new THREE.Color('#3a3a3a'),
	white: new THREE.Color('#e8e8e8'),
	red: new THREE.Color('#c62828'),
	window: new THREE.Color('#2a2a30'),
	wood: new THREE.Color('#6b5a3c'),
	interior: new THREE.Color('#3b3a30'),
	grille: new THREE.Color('#15140f'),
	canvas: new THREE.Color('#6d6648'),
}

/** A side outline in metres: [z, y] pairs. */
export type Outline = [number, number][]

/** Scale a normalised outline to a part `len` long and `h` high, centred on `z0` along z and standing on `y0`. */
export function scaleOutline(o: readonly OutlinePoint[], len: number, h: number, z0 = 0, y0 = 0): Outline {
	return o.map(([z, y]) => [z0 + (z - 0.5) * len, y0 + y * h])
}

/** Front-most (dir 1) or rear-most (dir −1) point of an outline at height y. */
export function outlineEdgeAt(o: Outline, y: number, dir: 1 | -1): number {
	let best = -Infinity
	for (let i = 0; i < o.length; i++) {
		const [za, ya] = o[i]
		const [zb, yb] = o[(i + 1) % o.length]
		if ((y < ya && y < yb) || (y > ya && y > yb) || ya === yb) continue
		best = Math.max(best, dir * (za + ((y - ya) / (yb - ya)) * (zb - za)))
	}
	return best === -Infinity ? 0 : dir * best
}

/** Height of an outline's top edge at z (the roof, or a sloped deck). */
export function outlineTopAt(o: Outline, z: number): number {
	let best = -Infinity
	for (let i = 0; i < o.length; i++) {
		const [za, ya] = o[i]
		const [zb, yb] = o[(i + 1) % o.length]
		if ((z < za && z < zb) || (z > za && z > zb) || za === zb) continue
		best = Math.max(best, ya + ((z - za) / (zb - za)) * (yb - ya))
	}
	return best
}

/**
 * Rear end of the deck: from the back of the flat roof along the top edge while it falls gently (a deck sloping down
 * to the tail, as on the Sherman); the flat roof's rear end when the rear plate follows at once.
 */
export function deckRear(o: Outline): number {
	const top = Math.max(...o.map(([, y]) => y))
	let i = o.findIndex(([z, y]) => y > top - 1e-3 && z === roofRun(o)[0])
	for (const _ of o) {
		const [z, y] = o[i]
		const next = [o[(i + 1) % o.length], o[(i + o.length - 1) % o.length]].find(([nz]) => nz < z)
		if (!next || y - next[1] > (z - next[0]) * 0.3) return z
		i = o.indexOf(next)
	}
	return o[i][0]
}

/** Front-most (dir 1) or rear-most (dir −1) plate of an outline at height y: where it is and how it leans. */
export function plateAt(o: Outline, y: number, dir: 1 | -1) {
	const d = 0.04
	const z = outlineEdgeAt(o, y, dir)
	const dz = outlineEdgeAt(o, y + d, dir) - outlineEdgeAt(o, y - d, dir)
	/** Rotation about x that lays a part's up axis along the plate. */
	const lean = Math.atan2(dz, 2 * d)
	return { z, lean, ny: -Math.sin(lean) * dir, nz: Math.cos(lean) * dir }
}

/** Ends of the flat roof run of an outline: [rear, front]. */
export function roofRun(o: Outline): [number, number] {
	const top = Math.max(...o.map(([, y]) => y))
	const zs = o.filter(([, y]) => y > top - 1e-3).map(([z]) => z)
	return [Math.min(...zs), Math.max(...zs)]
}

/**
 * Weathering of the painted parts: a faint brightness wave from plate to plate, and the dust or mud of the season
 * on everything near the ground. `yBase` is the height of the part's frame above the ground.
 */
export function weatherPainter(season: PaintSeason, seed: number, yBase = 0): Painter {
	const [r, g, b] = TANK_PAINT.dirt[season]
	const { dirtTop, dirtStrength } = TANK_PAINT
	return (x, y, z, base, out) => {
		const n = Math.sin(x * 2.1 + seed) * Math.cos(z * 1.7 - seed * 0.3) + Math.sin(y * 3.3 + z * 0.9 + seed)
		const k = dirtStrength * Math.min(1, Math.max(0, 1 - (y + yBase) / dirtTop)) ** 2
		const light = 0.97 + 0.03 * n
		out.setRGB(
			base.r * light * (1 + (r - 1) * k),
			base.g * light * (1 + (g - 1) * k),
			base.b * light * (1 + (b - 1) * k),
		)
	}
}

/** A detail drawn on a plate that the armour knows too (`ZONES`): the driver's hatch, the bow machine gun, spare track links, the engine deck. */
export type SpotZone = 'visor' | 'mg' | 'links' | 'deck'

/**
 * Where such a detail lies on a face of its part's hit box, in the part's own frame (m): `a` and `b` are across and
 * up on the front and the rear, along and up on a side, across and along on the roof. `side`: which side plate
 * (+1 = the left), both when left out.
 */
export interface ArmorSpot {
	zone: SpotZone
	face: 'front' | 'rear' | 'side' | 'top'
	side?: 1 | -1
	a0: number
	a1: number
	b0: number
	b1: number
}

/**
 * Merged-geometry builder with the primitives a tank is made of. `camo` marks a painted part: it takes the paint
 * texture and the weathering; the rest keeps its plain colour.
 */
export class TankBuilder extends MergedGeometryBuilder {
	/** The details drawn so far that the armour knows too: what is drawn is what is hit. */
	readonly spots: ArmorSpot[] = []

	constructor(paint?: Painter) {
		super(paint, { boxUv: true, paintMask: true })
	}

	/**
	 * A detail of `zone` on `face`, centred at (`a`, `b`) and `da` × `db` in size (see `ArmorSpot` for the axes), no
	 * smaller than `ZONES.spotMin` either way: a slit is drawn thinner than a shell can be aimed.
	 */
	spot(zone: SpotZone, face: ArmorSpot['face'], a: number, b: number, da: number, db: number, side?: 1 | -1) {
		const ha = Math.max(da, ZONES.spotMin) / 2
		const hb = Math.max(db, ZONES.spotMin) / 2
		this.spots.push({ zone, face, side, a0: a - ha, a1: a + ha, b0: b - hb, b1: b + hb })
	}

	box(
		w: number,
		h: number,
		d: number,
		color: THREE.Color,
		x: number,
		y: number,
		z: number,
		camo = false,
		rotY = 0,
		rotX = 0,
		rotZ = 0,
	) {
		this.addTemp(new THREE.BoxGeometry(w, h, d), color, placeEuler(x, y, z, rotX, rotY, rotZ), camo)
	}

	cyl(
		rTop: number,
		rBot: number,
		h: number,
		seg: number,
		color: THREE.Color,
		x: number,
		y: number,
		z: number,
		camo = false,
		rotX = 0,
		rotZ = 0,
	) {
		this.addTemp(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, placeEuler(x, y, z, rotX, 0, rotZ), camo)
	}

	/**
	 * Side outline (z, y) extruded across x around `x0`: `wBot` wide at its lowest point, narrowing linearly to `wTop`
	 * at its highest (sloped side plates). `inner` makes an open-topped compartment: no roof (nor a gently falling top
	 * edge) or floor, and the inside
	 * faces in that colour. `painted` runs the camouflage painter. `taper` narrows it in plan: the sides run straight
	 * back of z = `taper.z` and close in toward the front-most point, where the width is `taper.k` of the full (a
	 * convex outline); with `kRear` they close in behind it too, to that share at the rear-most point. `openBehind`
	 * leaves out the plates whose both ends lie behind that z (an open compartment running on into another one).
	 */
	prism(
		outline: Outline,
		wBot: number,
		wTop: number,
		color: THREE.Color,
		x0 = 0,
		inner?: THREE.Color,
		painted = true,
		taper?: { z: number; k: number; kRear?: number },
		openBehind?: number,
	) {
		let pts = THREE.ShapeUtils.isClockWise(outline.map(([z, y]) => new THREE.Vector2(z, y)))
			? [...outline].reverse()
			: outline
		let yMin = Infinity
		let yMax = -Infinity
		for (const [, y] of pts) {
			yMin = Math.min(yMin, y)
			yMax = Math.max(yMax, y)
		}
		const zFront = Math.max(...pts.map(([z]) => z))
		const zRear = Math.min(...pts.map(([z]) => z))
		// A tapered prism gets corners where the outline crosses the break, and its caps are laid in two parts
		let caps = [pts]
		if (taper) {
			const zt = taper.z
			pts = pts.flatMap(([za, ya], i): Outline => {
				const [zb, yb] = pts[(i + 1) % pts.length]
				const cross = (za - zt) * (zb - zt) < 0
				return cross
					? [
							[za, ya],
							[zt, ya + ((zt - za) / (zb - za)) * (yb - ya)],
						]
					: [[za, ya]]
			})
			caps = [pts.filter(([z]) => z <= zt + 1e-6), pts.filter(([z]) => z >= zt - 1e-6)]
		}
		const narrow = (z: number) => {
			if (!taper) return 1
			if (z > taper.z) return 1 + ((taper.k - 1) * (z - taper.z)) / (zFront - taper.z || 1)
			return 1 + (((taper.kRear ?? 1) - 1) * (taper.z - z)) / (taper.z - zRear || 1)
		}
		const half = (y: number, z: number) =>
			((wBot + (wTop - wBot) * ((y - yMin) / (yMax - yMin || 1))) / 2) * narrow(z)
		const pos: number[] = []
		const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
			pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
		const at = (side: number, [z, y]: [number, number]) => new THREE.Vector3(x0 + side * half(y, z), y, z)
		const v = (side: number, i: number) => at(side, pts[i % pts.length])
		// Side caps: a triangle counter-clockwise in (z, y) faces −x, so the left (+x) cap takes the other winding.
		for (const cap of caps) {
			for (const t of THREE.ShapeUtils.triangulateShape(
				cap.map(([z, y]) => new THREE.Vector2(z, y)),
				[],
			)) {
				const [pa, pb, pc] = t.map((i) => cap[i])
				const [a, b, c] =
					(pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]) > 0
						? [pa, pb, pc]
						: [pa, pc, pb]
				tri(at(1, a), at(1, c), at(1, b))
				tri(at(-1, a), at(-1, b), at(-1, c))
			}
		}
		// Edge bands; an open compartment drops the roof and floor runs.
		const eps = 1e-3
		for (let i = 0; i < pts.length; i++) {
			const ya = pts[i][1]
			const yb = pts[(i + 1) % pts.length][1]
			if (inner && ((ya > yMax - eps && yb > yMax - eps) || (ya < yMin + eps && yb < yMin + eps))) continue
			// Nor the top edge of side plates falling toward the rear (Nashorn, Wespe): a run flatter than 45° in the upper half
			const dz = Math.abs(pts[(i + 1) % pts.length][0] - pts[i][0])
			if (inner && Math.abs(yb - ya) < dz && (ya + yb) / 2 > (yMin + yMax) / 2) continue
			if (openBehind !== undefined && pts[i][0] < openBehind && pts[(i + 1) % pts.length][0] < openBehind)
				continue
			tri(v(1, i), v(1, i + 1), v(-1, i + 1))
			tri(v(1, i), v(-1, i + 1), v(-1, i))
		}
		this.addTemp(flatGeometry(pos), color, IDENTITY, painted)
		if (inner) {
			const rev: number[] = []
			for (let i = 0; i < pos.length; i += 9)
				rev.push(...pos.slice(i, i + 3), ...pos.slice(i + 6, i + 9), ...pos.slice(i + 3, i + 6))
			this.addTemp(flatGeometry(rev), inner, IDENTITY)
		}
	}

	/** The part's geometry, with the worn edges of its plates marked for the material. */
	override build(): THREE.BufferGeometry {
		const geo = super.build()
		if (TANK_LOOK.bake) markEdges(geo)
		return geo
	}

	/** Any temporary geometry under a matrix. */
	part(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4, camo = false) {
		this.addTemp(geo, color, m, camo)
	}
}

/** Non-indexed triangles with flat normals. */
function flatGeometry(pos: number[]): THREE.BufferGeometry {
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.computeVertexNormals()
	return geo
}

/** Vertical dimensions of the hull shared by the part builders. */
export interface HullDims {
	shape: ShapeDef
	/** Track width. */
	trackW: number
	/** Fender line: the top of the track run and the bottom of the upper hull. */
	y0: number
	/** Hull roof height (the turret ring). */
	top: number
	/** Height of the upper hull side, top − y0. */
	sideH: number
	/** Upper hull side outline in metres. */
	outline: Outline
}

export function hullDims(s: ShapeDef): HullDims {
	// The roof stands hullH over the hull floor (a little below the track top; the hit box spans floor to roof); the
	// upper hull is drawn from the fender line so the top run of the track and its return rollers stay in view.
	const top = s.trackH * 0.72 + s.hullH
	const y0 = Math.min(top - 0.3, Math.max((s.running.bandH ?? s.trackH) * 0.97, s.running.wheelR * 2 + 0.06))
	return {
		shape: s,
		trackW: s.running.kind === 'truck' ? 0.3 : (s.running.trackW ?? TRACK_W),
		y0,
		top,
		sideH: top - y0,
		outline: scaleOutline(s.hullLook.outline, s.hullL, top - y0, 0, y0),
	}
}
