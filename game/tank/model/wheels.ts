import * as THREE from 'three'
import { TANK_VIEW, type RunningGear } from '../../config'
import { MergedGeometryBuilder } from '../../core/geometryBuilder'
import { C, type HullDims } from './builder'

export interface Wheel {
	x: number
	y: number
	z: number
	r: number
	/** Tyre width, m. */
	w: number
	/** Which side the wheel's outer face looks to (+1 = left). */
	side: 1 | -1
}

/** A circle of the track run in the side view. */
export interface TrackEnd {
	z: number
	y: number
	r: number
}

export interface TrackRun {
	/** Sprocket or idler at either end. */
	rear: TrackEnd
	front: TrackEnd
	/** Lowest run: from the rear road wheel to the front one. */
	groundRear: number
	groundFront: number
	top: number
	/**
	 * The idler sits lower than the top run: the run leaves the level at `from` (z) and drops taut to it, at the `end`
	 * opposite the sprocket.
	 */
	slope: { end: 'front' | 'rear'; from: number }
}

export interface WheelLayout {
	/** Everything that turns: road wheels, sprockets, idlers, lorry wheels. */
	wheels: Wheel[]
	/** Track outline (the same on both sides); null for a lorry. */
	track: TrackRun | null
	/** Return rollers on one side (mirrored on the other). */
	rollers: TrackEnd[]
	/** Paired layout: z of each bogie's centre, between its two wheels. */
	bogies: number[]
}

const { wheelOutset, wheelSegments } = TANK_VIEW

/**
 * The unit wheel every road wheel, sprocket and idler is an instance of (radius 1, width 1 along x, outer face at
 * +x): a pair of rubber tyres with a gap between them, a dished disc in the hull colour with a hub cap, and a ring of holes that shows it turning.
 */
export function wheelGeometry(disc: THREE.Color): THREE.BufferGeometry {
	const b = new MergedGeometryBuilder(undefined, { boxUv: true, paintMask: true })
	const n = wheelSegments
	const outward = (g: THREE.BufferGeometry, x: number) => g.rotateZ(-Math.PI / 2).translate(x, 0, 0)
	// A pair of tyres either side of a gap (the track's guide horns run between them), on one axle
	const gap = TANK_VIEW.wheelGap / 2
	const tyre = 0.5 - gap
	const parts: [THREE.BufferGeometry, THREE.Color][] = [
		[outward(new THREE.CylinderGeometry(1, 1, tyre, n, 1, true), gap + tyre / 2), C.rubber],
		[outward(new THREE.CylinderGeometry(1, 1, tyre, n, 1, true), -gap - tyre / 2), C.rubber],
		[new THREE.RingGeometry(0.74, 1, n).rotateY(Math.PI / 2).translate(0.5, 0, 0), C.rubber],
		[new THREE.RingGeometry(0.3, 1, n).rotateY(-Math.PI / 2).translate(gap, 0, 0), C.grille],
		[new THREE.RingGeometry(0.3, 1, n).rotateY(Math.PI / 2).translate(-gap, 0, 0), C.grille],
		[outward(new THREE.CylinderGeometry(0.3, 0.3, gap * 2, 8, 1, true), 0), C.grille],
		[outward(new THREE.CylinderGeometry(0.3, 0.76, 0.045, n, 1, true), 0.5225), disc],
		[outward(new THREE.CylinderGeometry(0.17, 0.3, 0.035, 6, 1, true), 0.5625), disc],
		[new THREE.CircleGeometry(0.17, 6).rotateY(Math.PI / 2).translate(0.58, 0, 0), disc],
	]
	for (let i = 0; i < 6; i++) {
		const a = (i / 6) * Math.PI * 2
		const hole = new THREE.CircleGeometry(0.075, 4).rotateY(Math.PI / 2)
		parts.push([hole.translate(0.53, Math.cos(a) * 0.54, Math.sin(a) * 0.54), C.grille])
	}
	for (const [g, color] of parts) {
		b.add(g, color)
		g.dispose()
	}
	return b.build()
}

/**
 * A half-track's steered front wheels: the outer face flush with the road wheels behind, or a lorry's big tyres
 * (`frontWheelR`) over the track line.
 */
function frontWheels(d: HullDims, both: (z: number, y: number, r: number, w: number, dx?: number) => void) {
	const g = d.shape.running
	const z = (g.frontAxle ?? 0.33) * d.shape.hullL
	const fr = g.frontWheelR
	if (fr) both(z, fr, fr, 0.34)
	else both(z, g.wheelR * 1.5, g.wheelR * 1.5, 0.3, d.trackW / 2 + wheelOutset - 0.15)
}

/**
 * Where the top run starts down taut to the idler, at the end away from the sprocket: over the return roller nearest
 * it, with none over the road wheel nearest it (T-34, Tiger, Luchs).
 */
function idlerSlope(sprocketFront: boolean, rollers: TrackEnd[], zs: number[]): TrackRun['slope'] {
	const ends = rollers.length ? rollers.map((r) => r.z) : [zs[0], zs[zs.length - 1]]
	return sprocketFront ? { end: 'rear', from: Math.min(...ends) } : { end: 'front', from: Math.max(...ends) }
}

/**
 * Where the road wheels stand along the hull: evenly, in pairs on bogies, or a bogie of three at each end (a big wheel
 * outermost, `radii` then gives each wheel's radius). Rear first.
 */
function roadWheels(g: RunningGear, n: number, r: number, mid: number, span: number) {
	const zs: number[] = []
	const bogies: number[] = []
	const radii: number[] = []
	if (g.layout === 'paired') {
		const pairs = n / 2
		const k = (r * (g.pairGap ?? 2.1)) / 2
		for (let p = 0; p < pairs; p++) {
			const c = mid - span / 2 + k + ((span - 2 * k) * p) / Math.max(1, pairs - 1)
			zs.push(c - k, c + k)
			bogies.push(c)
		}
	} else if (g.layout === 'triples') {
		// Valentine
		const { big, gaps } = TANK_VIEW.tripleBogie
		const rear = mid - span / 2
		const front = mid + span / 2
		zs.push(rear, rear + gaps[0] * r, rear + gaps[1] * r, front - gaps[1] * r, front - gaps[0] * r, front)
		radii.push(r * big, r, r, r, r, r * big)
	} else for (let i = 0; i < n; i++) zs.push(mid - span / 2 + (span * i) / Math.max(1, n - 1))
	return { zs, bogies, radii }
}

/** Road wheels, sprocket, idler and return rollers from the vehicle's running gear description. */
export function wheelLayout(d: HullDims): WheelLayout {
	const s = d.shape
	const g = s.running
	const L = s.hullL
	const TH = g.bandH ?? s.trackH
	const trackX = s.hullW / 2 - d.trackW / 2
	const wheels: Wheel[] = []
	const both = (z: number, y: number, r: number, w: number, dx = 0) => {
		for (const side of [1, -1] as const) wheels.push({ x: side * (trackX + dx), y, z, r, w, side })
	}

	if (g.kind === 'truck') {
		// The ZiS-6's track: 1.525 m at the front, 1.675 m between the centres of the rear twins, on a 2.2 m body
		;(g.axles ?? []).forEach((a, i) => {
			const twin = i > 0
			const x = s.hullW * (twin ? 0.381 : 0.347)
			both(a * L, g.wheelR, g.wheelR, twin ? d.trackW * 1.65 : d.trackW, x - trackX)
		})
		return { wheels, track: null, rollers: [], bogies: [] }
	}

	// The track span: the whole hull, or the rear half of a half-track behind its steered front axle.
	const half = g.kind === 'halftrack'
	const zRear = (g.trackZ?.[1] ?? -0.48) * L
	const zFront = (g.trackZ?.[0] ?? (half ? -0.04 : 0.48)) * L
	if (half) frontWheels(d, both)

	const n = g.wheels
	const r = g.wheelR
	const endR = TH * 0.3
	const mid = (g.shift ?? 0) * L + (half ? (zRear + zFront) / 2 : 0)
	// The end road wheels stop short of the sprocket and the idler (centres `endR * 0.6` in from the band's ends):
	// they stand clear of each other, as on the real running gear, instead of overlapping
	const reach = Math.min(zFront - mid, mid - zRear) - endR * 0.6 - (r + endR) * TANK_VIEW.endClear
	const span = Math.min((g.span ?? 0.8) * (half ? 0.5 : 1) * L, 2 * Math.max(r, reach))
	const tyreW = d.trackW + 2 * wheelOutset
	const { zs, bogies, radii } = roadWheels(g, n, r, mid, span)
	zs.forEach((z, i) => {
		const wr = radii[i] ?? r
		// Interleaved rows: the outer wheels stand further out than the inner ones between them.
		if (g.layout === 'interleaved') both(z, r, r, tyreW * 0.45, i % 2 ? d.trackW * 0.3 : d.trackW * 0.3 + 0.07)
		else both(z, wr, wr, tyreW)
	})

	// Sprocket and idler: the drive end sits high, the idler a little lower.
	const front = g.sprocket !== 'rear'
	const drive = TH * 0.62
	const idle = TH * 0.5
	const fEnd: TrackEnd = { z: zFront - endR * 0.6, y: front ? drive : idle, r: endR }
	const rEnd: TrackEnd = { z: zRear + endR * 0.6, y: front ? idle : drive, r: endR }
	both(fEnd.z, fEnd.y, fEnd.r, tyreW * 0.7)
	both(rEnd.z, rEnd.y, rEnd.r, tyreW * 0.7)

	const top = d.y0
	const rollers: TrackEnd[] = []
	const nr = g.rollers ?? 0
	for (let i = 0; i < nr; i++) {
		// Over the bogies when there is one roller each (Sherman, Pz. IV), otherwise spread over most of the wheel row
		const z =
			(bogies.length === nr ? bogies[i] : mid + span * 0.8 * (nr > 1 ? i / (nr - 1) - 0.5 : 0)) +
			(g.rollerShift ?? 0)
		// About half a road wheel, its rim under the inside of the top run
		const rr = Math.min(0.18, Math.max(0.09, r * 0.55))
		rollers.push({ z, y: top - TANK_VIEW.trackThickness - rr, r: rr })
	}
	return {
		wheels,
		track: {
			rear: rEnd,
			front: fEnd,
			groundRear: zs[0] - r * 0.5,
			groundFront: zs[zs.length - 1] + r * 0.5,
			top,
			slope: idlerSlope(front, rollers, zs),
		},
		rollers,
		bogies,
	}
}
