import * as THREE from 'three'
import { BUILDING_PALETTE, STRUCTURES, type BuildingColor } from '../../config'
import { IDENTITY } from '../../core/math'
import { MergedGeometryBuilder, placeY } from '../../render/geometryBuilder'
import { SECTORS, sectorOf } from '../sectors'
import type { OBB } from '../obb'
import type { Terrain } from '../terrain'

export type BuildingKind =
	| 'house'
	| 'brickHouse'
	| 'church'
	| 'chapel'
	| 'ruin'
	| 'barn'
	| 'warehouse'
	| 'tower'
	| 'factory'
	| 'bunker'
	| 'wall'
	| 'mill'
	| 'well'
	| 'wagon'

export interface Building {
	box: OBB
	kind: BuildingKind
}

type Palette = Record<BuildingColor, THREE.Color>
/** Building palette. */
export const C = Object.fromEntries(
	Object.entries(BUILDING_PALETTE).map(([k, v]) => [k, new THREE.Color(v)]),
) as Palette

/**
 * Merged-geometry builder with the shapes buildings are made of. Every piece goes to the scenery sector its placement
 * lies in, one merged geometry per sector, so the camera and the shadow box draw only the sectors they see.
 */
export class BuildingBuilder extends MergedGeometryBuilder {
	private readonly sectors = Array.from({ length: SECTORS }, () => new MergedGeometryBuilder())
	private readonly used = new Set<number>()

	override add(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4 = IDENTITY, painted = false) {
		const k = sectorOf(m.elements[12], m.elements[14])
		this.used.add(k)
		this.sectors[k].add(geo, color, m, painted)
	}

	/** One geometry per sector that has buildings. */
	buildSectors(): THREE.BufferGeometry[] {
		return [...this.used].sort((a, b) => a - b).map((k) => this.sectors[k].build())
	}

	/** Box centred at (x, y, z), turned by `rot` about the vertical. */
	box(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rot = 0) {
		this.addTemp(new THREE.BoxGeometry(w, h, d), color, placeY(x, y, z, rot))
	}

	/** Gable roof: triangular prism along the depth axis, its base at y. */
	prism(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rot = 0) {
		const shape = new THREE.Shape()
		shape.moveTo(-w / 2, 0)
		shape.lineTo(w / 2, 0)
		shape.lineTo(0, h)
		shape.closePath()
		const ext = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
		ext.translate(0, 0, -d / 2)
		this.addTemp(ext, color, placeY(x, y, z, rot))
	}

	/** Any temporary geometry under a matrix (disposed after it is merged). */
	shape(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4) {
		this.addTemp(geo, color, m)
	}

	/** A rubble lump: a squashed dodecahedron at a random tilt. */
	rubble(x: number, y: number, z: number, size: number, rnd: () => number) {
		const m = new THREE.Matrix4().compose(
			new THREE.Vector3(x, y + size * 0.25, z),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())),
			new THREE.Vector3(size * 1.3, size * 0.5, size),
		)
		this.addTemp(new THREE.DodecahedronGeometry(1, 0), C.rubble, m)
	}
}

/** What a structure generator needs: the map, the geometry sink, the map's RNG and a way to register a collider. */
export interface BuildContext {
	t: Terrain
	b: BuildingBuilder
	rnd: () => number
	/** A stream of its own for looks (forms, tints, which end the door is in): it never shifts the map's layout. */
	look: () => number
	/** Solid footprint: w × d centred at (x, z), turned by `rot`, from y0 − 0.5 up to y0 + h. */
	place(kind: BuildingKind, x: number, z: number, w: number, d: number, rot: number, y0: number, h: number): void
	/** Colliders placed so far. */
	readonly list: readonly Building[]
}

/** Local (along, across) offsets → world, for a frame at (cx, cz) turned by `rot`. */
export function frameAt(cx: number, cz: number, rot: number) {
	const sx = Math.cos(rot)
	const sz = Math.sin(rot)
	return (a: number, s: number): [number, number] => [cx + sx * a - sz * s, cz + sz * a + sx * s]
}

/** Ground check shared by the generators: houses and walls never stand on water, a road or the railway. */
export function isWetOrRoad(t: Terrain, x: number, z: number): boolean {
	const bm = t.biome(x, z)
	if (bm === 'water' || bm === 'road' || bm === 'rail') return true
	return t.routeDist(x, z) < STRUCTURES.roadClear || nearRailway(t, x, z, STRUCTURES.railClear)
}

/**
 * The whole w × d footprint (a grid of samples finer than a road is wide, corners included) is on dry ground off the
 * roads and the railway. `rot` is the builder's box convention.
 */
export function footprintClear(t: Terrain, x: number, z: number, w: number, d: number, rot: number): boolean {
	const c = Math.cos(rot)
	const s = Math.sin(rot)
	const nw = Math.ceil(w / STRUCTURES.footprintStep)
	const nd = Math.ceil(d / STRUCTURES.footprintStep)
	for (let i = 0; i <= nw; i++) {
		for (let j = 0; j <= nd; j++) {
			const lx = w * (i / nw - 0.5)
			const lz = d * (j / nd - 0.5)
			if (isWetOrRoad(t, x + lx * c + lz * s, z - lx * s + lz * c)) return false
		}
	}
	return true
}

/** The lowest ground under a w × d footprint (centre and corners): a floor laid there never floats on a slope. */
export function groundUnder(t: Terrain, x: number, z: number, w: number, d: number, rot: number): number {
	const c = Math.cos(rot)
	const s = Math.sin(rot)
	let low = t.height(x, z)
	for (const [i, j] of CORNERS) {
		const lx = (i * w) / 2
		const lz = (j * d) / 2
		low = Math.min(low, t.height(x + lx * c + lz * s, z - lx * s + lz * c))
	}
	return low
}
const CORNERS = [
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
] as const

/**
 * The footprint at (x, z), or the first one clear of water, roads and the railway when it is moved by `step` along
 * (dx, dz), alternately to either side, up to `tries` steps each way; null when none is.
 */
export function clearSpot(
	t: Terrain,
	x: number,
	z: number,
	w: number,
	d: number,
	rot: number,
	dx: number,
	dz: number,
	step = 6,
	tries = 3,
): [number, number] | null {
	for (let k = 0; k <= tries * 2; k++) {
		const off = Math.ceil(k / 2) * (k % 2 ? 1 : -1) * step
		const px = x + dx * off
		const pz = z + dz * off
		if (footprintClear(t, px, pz, w, d, rot)) return [px, pz]
	}
	return null
}

/** Within `d` of the railway's centre line (false on a map without one). */
export function nearRailway(t: Terrain, x: number, z: number, d: number): boolean {
	return !!t.railway && t.railway.dist(x, z) < d
}
