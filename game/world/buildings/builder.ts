import * as THREE from 'three'
import { BUILDING_PALETTE, STRUCTURES, type BuildingColor, type Material } from '../../config'
import { IDENTITY } from '../../core/math'
import { MergedGeometryBuilder, placeY } from '../../core/geometryBuilder'
import { SECTORS, sectorOf } from '../sectors'
import type { OBB } from '../obb'
import type { Crossing, Terrain } from '../terrain'

export type BuildingKind =
	| 'house'
	| 'brickHouse'
	| 'church'
	| 'chapel'
	| 'ruin'
	| 'barn'
	| 'warehouse'
	| 'tower'
	| 'station'
	| 'factory'
	| 'bunker'
	| 'wall'
	| 'mill'
	| 'well'
	| 'wagon'
	| 'girder' // a railway bridge's deck: over the heads of what drives under it (shells and sight stop at it)

/** One collider. */
export interface Building {
	box: OBB
	kind: BuildingKind
	/** The structure it belongs to (its index in `Buildings.structures`); −1: none, it always stands. */
	owner: number
	/** Its top while the structure is whole (`box.y1` comes down with the structure's state). */
	top: number
	/** Gone: no obstacle to anything (the walls of a destroyed building, a heap not made yet). */
	off: boolean
}

/** A state mask with every state's bit: drawn whatever the state (`STATE_BIT`). */
export const ALL_STATES = 15
/** The bit of each state (1…4) in a piece's state mask. */
export const STATE_BIT = [0, 1, 2, 4, 8] as const

/** A box as `BuildingBuilder.box` takes it. */
export interface BoxSpec {
	w: number
	h: number
	d: number
	x: number
	y: number
	z: number
	rot: number
}

/**
 * One piece of a structure being built, kept until the structure is done: its states are made from all of them. A
 * box keeps its size (it can be broken off lower), anything else its geometry and matrix. `lo` / `hi`: its bottom and
 * top, world y. `mask`: the states it was drawn for by hand (null: the structure's cut decides).
 */
export interface Piece {
	geo: THREE.BufferGeometry | null
	m: THREE.Matrix4 | null
	box: BoxSpec | null
	color: THREE.Color
	lo: number
	hi: number
	mask: number | null
}

const corner = new THREE.Vector3()

/** A merged geometry whose every vertex also carries its structure's number and the states it is drawn in. */
class TaggedBuilder extends MergedGeometryBuilder {
	private readonly ids: number[] = []
	private readonly masks: number[] = []

	addTagged(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4, id: number, mask: number) {
		super.add(geo, color, m)
		const n = geo.index ? geo.index.count : geo.attributes.position.count
		for (let i = 0; i < n; i++) {
			this.ids.push(id)
			this.masks.push(mask)
		}
	}

	override build(): THREE.BufferGeometry {
		const geo = super.build()
		geo.setAttribute('aStruct', new THREE.Uint16BufferAttribute(this.ids, 1))
		geo.setAttribute('aMask', new THREE.Uint8BufferAttribute(this.masks, 1))
		return geo
	}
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
	private readonly sectors = Array.from({ length: SECTORS }, () => new TaggedBuilder())
	private readonly used = new Set<number>()
	/** The pieces of the structure being built (null: none is, a piece is drawn as it comes and always stands). */
	rec: Piece[] | null = null
	/** The states the next pieces of a structure are drawn for, set by hand (a bridge); null: its cut decides. */
	mask: number | null = null

	/** `visual` false: nothing is drawn (the ranked server only needs the colliders). */
	constructor(readonly visual = true) {
		super()
	}

	override add(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4 = IDENTITY) {
		if (!this.visual) return
		if (!this.rec) {
			this.emit(geo, color, m, 0, ALL_STATES)
			return
		}
		geo.computeBoundingBox()
		const bb = geo.boundingBox
		if (!bb) return
		let lo = Infinity
		let hi = -Infinity
		for (let i = 0; i < 8; i++) {
			corner.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z)
			corner.applyMatrix4(m)
			lo = Math.min(lo, corner.y)
			hi = Math.max(hi, corner.y)
		}
		this.rec.push({ geo, m: m.clone(), box: null, color, lo, hi, mask: this.mask })
	}

	/** A recorded piece keeps its geometry until its structure is done. */
	protected override addTemp(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4) {
		this.add(geo, color, m)
		if (!this.rec) geo.dispose()
	}

	/** Into the sector it lies in, tagged with its structure (`id`, 0: none) and the states it is drawn in. */
	emit(geo: THREE.BufferGeometry, color: THREE.Color, m: THREE.Matrix4, id: number, mask: number) {
		const k = sectorOf(m.elements[12], m.elements[14])
		this.used.add(k)
		this.sectors[k].addTagged(geo, color, m, id, mask)
	}

	/** A box as `box` takes it, tagged as `emit` does. */
	emitBox(p: BoxSpec, color: THREE.Color, id: number, mask: number) {
		const geo = new THREE.BoxGeometry(p.w, p.h, p.d)
		this.emit(geo, color, placeY(p.x, p.y, p.z, p.rot), id, mask)
		geo.dispose()
	}

	/** One geometry per sector that has buildings. */
	buildSectors(): THREE.BufferGeometry[] {
		return [...this.used].sort((a, b) => a - b).map((k) => this.sectors[k].build())
	}

	/** Box centred at (x, y, z), turned by `rot` about the vertical. */
	box(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rot = 0) {
		if (!this.visual) return
		if (this.rec) {
			this.rec.push({
				geo: null,
				m: null,
				box: { w, h, d, x, y, z, rot },
				color,
				lo: y - h / 2,
				hi: y + h / 2,
				mask: this.mask,
			})
			return
		}
		this.addTemp(new THREE.BoxGeometry(w, h, d), color, placeY(x, y, z, rot))
	}

	/** Gable roof: triangular prism along the depth axis, its base at y. */
	prism(w: number, h: number, d: number, color: THREE.Color, x: number, y: number, z: number, rot = 0) {
		this.profile(
			[
				[-w / 2, 0],
				[w / 2, 0],
				[0, h],
			],
			d,
			color,
			x,
			y,
			z,
			rot,
		)
	}

	/** A closed outline across the width, counter-clockwise, drawn `d` long along the depth axis, its zero height at y. */
	profile(
		points: readonly (readonly [number, number])[],
		d: number,
		color: THREE.Color,
		x: number,
		y: number,
		z: number,
		rot = 0,
	) {
		if (!this.visual) return
		const shape = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px, py)))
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
		// Rolled even when nothing is drawn: the map after it must come out the same
		const tilt = new THREE.Euler(rnd(), rnd() * 6, rnd())
		if (!this.visual) return
		const m = new THREE.Matrix4().compose(
			new THREE.Vector3(x, y + size * 0.25, z),
			new THREE.Quaternion().setFromEuler(tilt),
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
	/**
	 * Everything `build` draws and places is one destructible structure of `material` (inside another one it is part
	 * of that one). `bridge`: the crossing it carries.
	 */
	structure(material: Material, build: () => void, bridge?: Crossing): void
	/** Structures made now leave a heap of rubble when destroyed (the town and the factory district). */
	rubble: boolean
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
