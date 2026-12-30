import * as THREE from 'three'
import { DESTRUCTION, STRUCTURES, type AmmoId, type Material, type StructureState } from '../../config'
import { mulberry32 } from '../../core/noise'
import { OBB } from '../obb'
import { sealBounds } from '../sectors'
import type { Crossing, Terrain } from '../terrain'
import { BoxGrid } from './boxGrid'
import { ALL_STATES, BuildingBuilder, type BuildContext, type Building, type BuildingKind } from './builder'
import { airfield, fort, quarry } from './districts'
import { station } from './station'
import { bridge, bunker, fordShallows, tunnel, windmill } from './landmarks'
import { railway } from './railway'
import { pointPlaces } from './places'
import { revetments } from './revetments'
import { bodyTop, boxDist, buildingHp, cuts, drawStates, footprint, stateOf, type Structure } from './structures'
import { factory, town } from './town'
import { village } from './village'
import { disposeTree } from '../../core/dispose'

interface Normal {
	x: number
	y: number
	z: number
}

/** Texels a row of the state texture holds (the shader reads it with the same width). */
const ROW = 1024

/**
 * Villages (log houses, barns, a church), the ruined town at the middle bridge (brick shells, rubble, a church tower),
 * the river bridges, the railway with its goods trains and the tank revetments. Every solid building piece is an OBB for driving, shells and line of sight; a bridge deck
 * is driven on through the terrain's height override instead. The geometry is merged into one mesh per scenery sector.
 *
 * Buildings and bridges are destructible structures (`Structure`): shells take their hit points, and each third lost
 * is a state further down (4 whole … 1 destroyed). The colliders follow the state at once; the look changes by a
 * texture of states the scenery shader reads, so a state costs no new geometry and no draw call.
 */
export class Buildings {
	readonly group = new THREE.Group()
	readonly list: Building[] = []
	readonly structures: Structure[] = []
	/** The bridges' structures, by the crossing each carries. */
	private readonly bridges = new Map<Crossing, Structure>()
	/**
	 * A structure changed its state. `quiet`: not just now (an online battle told on joining); nothing is shown for it.
	 */
	onState?: (s: Structure, from: StructureState, quiet: boolean) => void
	/** An online battle in the browser: shells do nothing to the buildings here, the server tells their states. */
	passive = false
	/** Bridges just brought down, for whatever was on their deck to go with them (`dropFromFallen`). */
	readonly fallen: Crossing[] = []
	private readonly pushOut = { x: 0, z: 0 }
	private readonly tmpN: Normal = { x: 0, y: 0, z: 0 }
	private readonly grid: BoxGrid
	private readonly found: number[] = []
	/** The collider `raySegment` hit last (−1: none). */
	private hit = -1
	/** Per structure: the blast that reached it last (each takes one blast once). */
	private readonly blasted: Uint32Array
	private blastNo = 0
	/** The states the shader draws (null: nothing is drawn), and the new looks still waiting for their dust. */
	private readonly states: THREE.DataTexture | null = null
	private readonly swaps: { s: Structure; left: number }[] = []
	private readonly depth: THREE.MeshDepthMaterial | null = null
	private current: Structure | null = null
	private ctx!: BuildContext

	/** `visual` false: no geometry at all (the ranked server); the structures and their colliders are the same. */
	constructor(
		private readonly terrain: Terrain,
		visual = true,
	) {
		const b = new BuildingBuilder(visual)
		const look = mulberry32(Math.imul(terrain.seed, 1597334677) + 211)
		const ctx: BuildContext = {
			t: terrain,
			b,
			rnd: terrain.rnd,
			look,
			list: this.list,
			place: this.place,
			structure: (material, build, crossing) => this.structure(b, material, build, crossing),
			rubble: false,
		}
		this.ctx = ctx
		for (const s of terrain.settlements) {
			if (s.variant === 'airfield') airfield(ctx, s)
			else if (s.variant === 'station') station(ctx, s)
			else if (s.variant === 'quarry') quarry(ctx, s)
			else if (s.variant === 'fort') fort(ctx, s)
			else if (s.variant === 'factory') factory(ctx, s)
			else if (s.variant === 'ruins') town(ctx, s)
			else village(ctx, s)
		}
		for (const c of terrain.crossings) if (c.kind === 'bridge') bridge(ctx, c)
		for (const bk of terrain.bunkers) bunker(ctx, bk.x, bk.z, bk.rot)
		if (terrain.windmill) windmill(ctx, terrain.windmill.x, terrain.windmill.z, terrain.windmill.rot)
		for (const exit of terrain.roadExits) tunnel(ctx, exit)
		if (terrain.railway) railway(ctx, terrain.railway)
		pointPlaces(ctx)
		revetments(ctx)
		this.heaps()
		this.blasted = new Uint32Array(this.structures.length)
		if (visual) {
			const rows = Math.ceil((this.structures.length + 1) / ROW)
			this.states = new THREE.DataTexture(new Uint8Array(ROW * rows).fill(4), ROW, rows, THREE.RedFormat)
			this.states.needsUpdate = true
			const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
			this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
			for (const m of [material, this.depth]) withStates(m, this.states)
			for (const geo of b.buildSectors()) {
				const mesh = new THREE.Mesh(geo, material)
				mesh.castShadow = mesh.receiveShadow = true
				mesh.customDepthMaterial = this.depth
				sealBounds(mesh)
				this.group.add(mesh)
			}
			const shallows = fordShallows(terrain)
			if (shallows) this.group.add(shallows)
		}
		this.grid = new BoxGrid(this.list.map((bd) => bd.box))
	}

	private readonly place = (
		kind: BuildingKind,
		x: number,
		z: number,
		w: number,
		d: number,
		rot: number,
		y0: number,
		h: number,
	) => {
		const owner = this.current ? this.current.id - 1 : -1
		this.current?.colliders.push(this.list.length)
		this.list.push({
			box: new OBB(x, z, w / 2, d / 2, rot, y0 - 0.5, y0 + h),
			kind,
			owner,
			top: y0 + h,
			off: false,
		})
	}

	/** One generator call's buildings as a structure (`BuildContext.structure`). */
	private structure(b: BuildingBuilder, material: Material, build: () => void, crossing?: Crossing) {
		if (this.current) {
			build()
			return
		}
		const id = this.structures.length + 1
		const area = new OBB(0, 0, 0, 0, 0, 0, 0)
		const s: Structure = {
			id,
			material,
			rubble: this.ctx.rubble,
			bridge: crossing ?? null,
			area,
			base: 0,
			top: 0,
			colliders: [],
			heap: -1,
			hp: 0,
			maxHp: 0,
			state: 4,
			cut3: 0,
			cut2: 0,
		}
		this.current = s
		b.rec = []
		build()
		const pieces = b.rec
		b.rec = null
		b.mask = null
		this.current = null
		if (crossing) {
			// A bridge: its deck, from the river bed to the parapets; every piece was drawn for its states by hand
			const rot = Math.atan2(-crossing.nz, crossing.nx)
			s.area = new OBB(crossing.x, crossing.z, crossing.half, crossing.hw, rot, crossing.h - 6, crossing.h + 1.2)
			s.base = crossing.h - 6
			s.top = crossing.h + 1.2
			s.hp = s.maxHp = DESTRUCTION.bridge[crossing.style]
			this.bridges.set(crossing, s)
		} else if (s.colliders.length) {
			const boxes = s.colliders.map((i) => this.list[i])
			s.base = Math.min(...boxes.map((c) => c.box.y0 + 0.5))
			s.top = Math.max(...boxes.map((c) => c.top))
			s.area = footprint(boxes, s.base, s.top)
			;[s.cut3, s.cut2] = cuts(s.base, bodyTop(boxes, s.base, s.top))
			s.hp = s.maxHp = buildingHp(material, boxes)
		} else {
			// Nothing solid in it: it is scenery, not a structure
			for (const p of pieces) {
				if (p.box) b.emitBox(p.box, p.color, 0, ALL_STATES)
				else if (p.geo && p.m) b.emit(p.geo, p.color, p.m, 0, ALL_STATES)
			}
			return
		}
		this.structures.push(s)
		if (b.visual) drawStates(b, s, pieces)
		for (const p of pieces) p.geo?.dispose()
	}

	/** A town building's heap of rubble: a collider over its footprint, off until it is destroyed. */
	private heaps() {
		for (const s of this.structures) {
			if (!s.rubble || s.bridge) continue
			const a = s.area
			// Within the drawn mound (a dome over 0.95 of the footprint): no edge stops anything in the open air
			const k = DESTRUCTION.heapCore
			const box = new OBB(a.x, a.z, a.hw * k, a.hd * k, a.rot, s.base - 0.5, s.base + DESTRUCTION.heap * 0.8)
			s.heap = this.list.length
			this.list.push({ box, kind: 'ruin', owner: s.id - 1, top: box.y1, off: true })
		}
	}

	// ---------------------------------------------------------------- state

	/**
	 * Structure `s` is in `state` now: its colliders at once, its look after the dust has risen (`swapDelay`), at
	 * once when `quiet`.
	 */
	setState(s: Structure, state: StructureState, quiet = false) {
		if (s.state === state) return
		const from = s.state
		s.state = state
		if (state < 4) s.hp = Math.min(s.hp, (s.maxHp * (state - 1)) / 3)
		const cut = state === 4 ? Infinity : state === 3 ? s.cut3 : state === 2 ? s.cut2 : -Infinity
		for (const i of s.colliders) {
			const c = this.list[i]
			// State 3's walls are drawn broken off in steps up to `jag` of the rest above the cut: halfway up them
			const jag = state === 3 ? (DESTRUCTION.cut.jag / 2) * Math.max(0, c.top - cut) : 0
			const top = Math.min(c.top, cut + jag)
			c.off = top <= c.box.y0 + 0.55
			c.box.y1 = c.off ? c.top : top
		}
		if (s.heap >= 0) this.list[s.heap].off = state !== 1
		if (s.bridge) s.bridge.down = state === 1
		if (s.bridge && state === 1 && !quiet && !this.passive) this.fallen.push(s.bridge)
		if (this.states) {
			if (quiet) this.draw(s)
			else this.swaps.push({ s, left: DESTRUCTION.swapDelay })
		}
		this.onState?.(s, from, quiet)
	}

	/** Every structure not whole, as [id, state] (for a player joining an online battle). */
	damaged(): [number, StructureState][] {
		return this.structures.filter((s) => s.state < 4).map((s) => [s.id, s.state])
	}

	/** Structure number `id`, or null. */
	byId(id: number): Structure | null {
		return id >= 1 ? (this.structures[id - 1] ?? null) : null
	}

	/** The new looks whose dust has risen: into the state texture. */
	update(dt: number) {
		for (let i = this.swaps.length - 1; i >= 0; i--) {
			const w = this.swaps[i]
			if ((w.left -= dt) > 0) continue
			this.swaps.splice(i, 1)
			this.draw(w.s)
		}
	}

	private draw(s: Structure) {
		if (!this.states) return
		;(this.states.image.data as Uint8Array)[s.id] = s.state
		this.states.needsUpdate = true
	}

	/** `amount` hit points off `s`; a third of them gone is a state down. A destroyed one takes nothing more. */
	damage(s: Structure, amount: number) {
		if (this.passive || s.state === 1 || amount <= 0) return
		s.hp = Math.max(0, s.hp - amount)
		const st = stateOf(s.hp, s.maxHp)
		if (st < s.state) this.setState(s, st)
	}

	// ---------------------------------------------------------------- shells

	/** The collider the last `raySegment` struck (−1: none). */
	get lastHit(): number {
		return this.hit
	}

	/**
	 * A shell struck the collider `collider` (`lastHit` of the ray that found it): its building takes the shell's
	 * damage by its kind (`DESTRUCTION.ammo`, artillery more). Returns the structure (null: none, it always stands).
	 */
	shellHit(collider: number, dmg: number, ammo: AmmoId, artillery: boolean): Structure | null {
		const c = collider >= 0 ? this.list[collider] : undefined
		const s = c && c.owner >= 0 ? this.structures[c.owner] : null
		if (s) this.damage(s, dmg * DESTRUCTION.ammo[ammo] * (artillery ? DESTRUCTION.artillery : 1))
		return s
	}

	/** A shell burst on the ground at (x, y, z): on a bridge's deck it is a hit on the bridge. */
	deckHit(x: number, y: number, z: number, dmg: number, ammo: AmmoId, artillery: boolean): Structure | null {
		const c = this.terrain.deckAt(x, z)
		const s = c && this.bridges.get(c)
		if (!s || Math.abs(y - c.h) > 1.5) return null
		this.damage(s, dmg * DESTRUCTION.ammo[ammo] * (artillery ? DESTRUCTION.artillery : 1))
		return s
	}

	/**
	 * An HE burst at (x, y, z) of radius `splash`: every structure within it but `skip` (the one it struck) takes a
	 * share of the shell's damage, less the farther it is from the burst.
	 */
	blast(x: number, y: number, z: number, splash: number, dmg: number, artillery: boolean, skip: Structure | null) {
		if (this.passive || splash <= 0) return
		const no = ++this.blastNo
		const k = dmg * DESTRUCTION.splash * (artillery ? DESTRUCTION.artillery : 1)
		const hurt = (s: Structure, d: number) => {
			if (s === skip || s.state === 1 || this.blasted[s.id - 1] === no || d >= splash) return
			this.blasted[s.id - 1] = no
			this.damage(s, k * (1 - d / splash))
		}
		for (const i of this.grid.near(x, z, splash, this.found)) {
			const c = this.list[i]
			if (c.off || c.owner < 0 || y > c.box.y1 + splash) continue
			hurt(this.structures[c.owner], boxDist(c.box, x, z))
		}
		for (const s of this.bridges.values()) if (y < s.top + splash) hurt(s, boxDist(s.area, x, z))
	}

	// ---------------------------------------------------------------- queries

	/**
	 * Push a circle (tank footprint sample) out of every solid box. `above`: the circle is up at this height (a
	 * vehicle on a railway bridge's deck), and what ends under it (the bridge's piers) is not in its way.
	 */
	collideCircle(x: number, z: number, r: number, out: { x: number; z: number }, above?: number): boolean {
		out.x = out.z = 0
		let hit = false
		for (const i of this.grid.near(x, z, r, this.found)) {
			const c = this.list[i]
			if (c.off || c.kind === 'girder' || (above !== undefined && c.box.y1 < above)) continue
			if (c.box.pushCircle(x, z, r, this.pushOut)) {
				out.x += this.pushOut.x
				out.z += this.pushOut.z
				hit = true
			}
		}
		return hit
	}

	/** Nearest building hit along the segment: returns t ∈ [0,1] and the normal, or -1. */
	raySegment(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n?: Normal): number {
		let best = -1
		this.hit = -1
		for (const i of this.grid.along(ax, az, bx, bz, this.found)) {
			if (this.list[i].off) continue
			const t = this.list[i].box.raySegment(ax, ay, az, bx, by, bz, this.tmpN)
			if (t < 0 || (best >= 0 && t >= best)) continue
			best = t
			this.hit = i
			if (n) Object.assign(n, this.tmpN)
		}
		return best
	}

	blocksLos(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
		return this.raySegment(ax, ay, az, bx, by, bz) >= 0
	}

	/**
	 * Nearest building centre within `maxDist` (bots use it to find cover). `cover`: only what hides a tank, not a
	 * woodpile, a chimney or a stump of a wall (nor what shells have brought down that low).
	 */
	nearest(x: number, z: number, maxDist: number, cover = false): Building | null {
		let best: Building | null = null
		let bd = maxDist
		const [size, height] = STRUCTURES.coverSize
		for (const b of this.list) {
			if (b.off || b.kind === 'girder') continue
			if (cover && (Math.max(b.box.hw, b.box.hd) * 2 < size || b.box.y1 - b.box.y0 < height)) continue
			const d = Math.hypot(b.box.x - x, b.box.z - z)
			if (d < bd) {
				bd = d
				best = b
			}
		}
		return best
	}

	dispose() {
		disposeTree(this.group)
		this.depth?.dispose()
		this.states?.dispose()
	}
}

/**
 * The scenery shader reads each vertex's structure in the state texture and drops the vertex (all of a triangle's
 * corners at one point: nothing is drawn) when the piece it belongs to is not of that state. The shadow pass too.
 */
function withStates(m: THREE.Material, states: THREE.DataTexture) {
	m.onBeforeCompile = (shader) => {
		shader.uniforms.uStates = { value: states }
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				'#include <common>\nattribute float aStruct;\nattribute float aMask;\nuniform highp sampler2D uStates;',
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
				if (aStruct > 0.5) {
					int sid = int(aStruct + 0.5);
					int st = int(texelFetch(uStates, ivec2(sid % ${ROW}, sid / ${ROW}), 0).r * 255.0 + 0.5);
					if (st > 0 && ((int(aMask + 0.5) >> (st - 1)) & 1) == 0) transformed = vec3(0.0);
				}`,
			)
	}
	m.customProgramCacheKey = () => 'structure-states'
}
