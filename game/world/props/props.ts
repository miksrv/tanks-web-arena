import type * as THREE from 'three'
import { COMBAT, DRIVE, PROPS, SPOTTING } from '../../config'
import { SpatialGrid } from '../../core/spatialGrid'
import type { Terrain } from '../terrain'
import { PropMeshes } from './meshes'
import { rockTopOf } from './rocks'
import { scatterProps, type Blocked } from './scatter'
import { shedsLeaves } from './species'
import type { Bush, Fence, Hay, Rock, Tree } from './types'

/** What `crush` writes: the push-out of the hull and the share of its speed it keeps after felling a tree. */
export interface CrushResult {
	x: number
	z: number
	kept: number
}

function gridOf<T extends { x: number; z: number }>(items: T[]): SpatialGrid<T> {
	const g = new SpatialGrid<T>(PROPS.gridCell)
	for (const it of items) g.add(it)
	return g
}

/** How close to its trunk a shell brings a tree (or a pole) down, and how high over its foot it stands, m. */
const trunkOf = (t: Tree) => (t.pole === undefined ? COMBAT.treeTrunk * t.s : PROPS.poles.trunk)
const topOf = (t: Tree) => (t.pole === undefined ? PROPS.treeTop * t.s : PROPS.poles.height)

/** Height of a rock's top above the ground (by its stone kind; hedgehogs and teeth stand ~1.5 m). */
const rockTop = (rk: Rock) => (rk.kind === 'rock' ? rk.r * rockTopOf(rk.variant) : 1.5)

/**
 * Vegetation and clutter: trees that tanks knock flat, bushes that hide tanks, rocks that stop them,
 * haystacks that get crushed and fences that get flattened. Everything is instanced.
 */
export class Props {
	readonly trees: Tree[]
	readonly bushes: Bush[]
	readonly rocks: Rock[]
	readonly hay: Hay[]
	readonly fences: Fence[]
	/** Null: nothing is drawn (the ranked server). */
	private readonly meshes: PropMeshes | null
	private readonly treeGrid: SpatialGrid<Tree>
	private readonly bushGrid: SpatialGrid<Bush>
	private readonly rockGrid: SpatialGrid<Rock>
	private readonly hayGrid: SpatialGrid<Hay>
	private readonly fenceGrid: SpatialGrid<Fence>
	private readonly falling: Tree[] = []
	private readonly scratch: (Tree | Bush | Rock | Hay | Fence)[] = []
	/** Number of the last `blocksSight` call (`Tree.seen`). */
	private sightCall = 0
	/**
	 * Trees fall only where the battle is simulated: an online browser leaves them to the server's word (`fellTree`)
	 * and only flattens hay and fences under the vehicles itself.
	 */
	passive = false
	/** A tree has come down (the ranked server sends it on). */
	onFell?: (t: Tree) => void

	/** `blocked` tells where the map's buildings stand: nothing grows through them. */
	constructor(
		private readonly terrain: Terrain,
		blocked: Blocked,
		visual = true,
	) {
		const set = scatterProps(terrain, blocked)
		;({ trees: this.trees, bushes: this.bushes, rocks: this.rocks, hay: this.hay, fences: this.fences } = set)
		this.treeGrid = gridOf(this.trees)
		this.bushGrid = gridOf(this.bushes)
		this.rockGrid = gridOf(this.rocks)
		this.hayGrid = gridOf(this.hay)
		this.fenceGrid = gridOf(this.fences)
		this.meshes = visual ? new PropMeshes(terrain, set) : null
	}

	/** What is drawn (null on the ranked server). */
	get group(): THREE.Group | null {
		return this.meshes?.group ?? null
	}

	/**
	 * A vehicle of radius r and mass `mass` at (x,z) moving (vx,vz): a heavy enough hull brings a tree down when it
	 * hits it fast enough, losing speed (else the trunk stops it), hay and fences flatten, rocks push back. Writes the
	 * push-out and the speed kept into `out`; returns the slowdown factor of soft props.
	 */
	crush(x: number, z: number, r: number, vx: number, vz: number, mass: number, out: CrushResult): number {
		out.x = out.z = 0
		out.kept = this.crushTrees(x, z, r, vx, vz, mass, out)
		this.pushOutOfRocks(x, z, r, out)
		const slowHay = this.crushHay(x, z, r)
		this.flattenFences(x, z, r)
		return slowHay
	}

	/** Returns the share of its speed the vehicle keeps: below 1 when it has just brought a tree down. */
	private crushTrees(x: number, z: number, r: number, vx: number, vz: number, mass: number, out: CrushResult) {
		let slow = 1
		const speed = Math.hypot(vx, vz)
		const T = DRIVE.tree
		const heft = Math.min(1, (mass - T.minMass) / (T.fullMass - T.minMass))
		for (const t of this.treeGrid.near(x, z, r + 2, this.scratch as Tree[])) {
			if (t.fallen) continue
			const d = Math.hypot(t.x - x, t.z - z)
			if (d > r + 0.4) continue
			const pole = t.pole !== undefined
			if ((heft < 0 && !pole) || speed < T.knock * t.s) {
				const push = (r + 0.4 - d) / (d || 1)
				out.x += (x - t.x) * push
				out.z += (z - t.z) * push
				continue
			}
			this.fell(t, vx / speed, vz / speed)
			slow = Math.min(slow, pole ? PROPS.poles.kept : T.kept[0] + (T.kept[1] - T.kept[0]) * heft)
		}
		return slow
	}

	/** A heavy blast at (x,z): trees within r fall away from it, haystacks and fences there are flattened. */
	blast(x: number, z: number, r: number) {
		for (const t of this.treeGrid.near(x, z, r + 2, this.scratch as Tree[])) {
			const d = Math.hypot(t.x - x, t.z - z)
			if (t.fallen || d > r) continue
			this.fell(t, d > 0.01 ? (t.x - x) / d : 1, d > 0.01 ? (t.z - z) / d : 0)
		}
		this.crushHay(x, z, Math.max(0, r - 1.5))
		this.flattenFences(x, z, Math.max(0, r - 1.2))
	}

	/**
	 * The first standing tree a shell meets on the segment a → b: it falls along the shell's way and the shell bursts
	 * on it. Returns the parameter 0..1 of the trunk along the segment, or −1. `fell` false only looks (a bot's line of
	 * fire).
	 */
	shellTree(ax: number, ay: number, az: number, bx: number, by: number, bz: number, fell = true): number {
		const dx = bx - ax
		const dz = bz - az
		const len = Math.hypot(dx, dz)
		if (len < 1e-6) return -1
		// High over the ground at both ends (a howitzer's arc): over every tree top
		const ground = Math.max(this.terrain.height(ax, az), this.terrain.height(bx, bz))
		if (Math.min(ay, by) - ground > PROPS.treeTop * PROPS.treeScaleMax) return -1
		const ux = dx / len
		const uz = dz / len
		let first: Tree | null = null
		let at = Infinity
		const n = Math.max(1, Math.ceil(len / 4))
		for (let i = 0; i <= n; i++) {
			const s = i / n
			for (const t of this.treeGrid.near(ax + dx * s, az + dz * s, 4, this.scratch as Tree[])) {
				if (t.fallen) continue
				const along = (t.x - ax) * ux + (t.z - az) * uz
				if (along < 0 || along > len || along >= at) continue
				if (Math.abs((t.x - ax) * uz - (t.z - az) * ux) > trunkOf(t)) continue
				if (ay + (by - ay) * (along / len) - t.h > topOf(t)) continue
				first = t
				at = along
			}
		}
		if (!first) return -1
		// An online browser's trees fall when the server says so
		if (fell && !this.passive) this.fell(first, ux, uz)
		return at / len
	}

	/** An online battle: the server says tree `i` was brought down, falling along (dx, dz). */
	fellTree(i: number, dx: number, dz: number) {
		const t = this.trees.at(i)
		if (t && !t.fallen) this.fell(t, dx, dz, true)
	}

	/** Every tree down so far, as `[index, dirX, dirZ]` (a player joining a battle already on). */
	felled(): [number, number, number][] {
		return this.trees.filter((t) => t.fallen).map((t) => [t.i, t.dirX, t.dirZ])
	}

	/**
	 * Do the woods hide b from a? True once the line passes through the crowns of `SPOTTING.treeCrowns` standing trees
	 * (a leafless one counts `bareCrown`), not counting those within `treeClear` of either end, nor those the line passes
	 * over. `leafless`: the deciduous trees are bare (winter).
	 */
	blocksSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number, leafless: boolean): boolean {
		const dx = bx - ax
		const dz = bz - az
		const len = Math.hypot(dx, dz)
		const S = SPOTTING
		if (len < S.treeClear * 2) return false
		const ux = dx / len
		const uz = dz / len
		const call = ++this.sightCall
		let crowns = 0
		// Few lookups along the line, each wide enough that their circles cover a crown's reach on either side of it
		const step = PROPS.gridCell
		const reach = step * 0.75
		const n = Math.ceil(len / step)
		for (let i = 0; i <= n; i++) {
			const s = i / n
			for (const t of this.treeGrid.near(ax + dx * s, az + dz * s, reach, this.scratch as Tree[])) {
				if (t.fallen || t.seen === call || t.pole !== undefined) continue
				t.seen = call
				const along = (t.x - ax) * ux + (t.z - az) * uz
				if (along < S.treeClear || along > len - S.treeClear) continue
				if (Math.abs((t.x - ax) * uz - (t.z - az) * ux) > S.treeCrown * t.s) continue
				if (ay + (by - ay) * (along / len) - t.h > PROPS.treeTop * t.s) continue
				crowns += leafless && shedsLeaves(t.species) ? S.bareCrown : 1
				if (crowns >= S.treeCrowns) return true
			}
		}
		return false
	}

	/** `t` comes down along (dirX, dirZ); in a passive (online) browser only when the server says so (`told`). */
	private fell(t: Tree, dirX: number, dirZ: number, told = false) {
		if (this.passive && !told) return
		t.fallen = true
		t.fallT = 0
		t.dirX = dirX
		t.dirZ = dirZ
		if (t.pole !== undefined) this.meshes?.cutWires(t)
		this.falling.push(t)
		this.onFell?.(t)
	}

	private pushOutOfRocks(x: number, z: number, r: number, out: { x: number; z: number }) {
		for (const rk of this.rockGrid.near(x, z, r + 5, this.scratch as Rock[])) {
			const d = Math.hypot(rk.x - x, rk.z - z)
			const m = r + rk.r * 0.9
			if (d >= m) continue
			const push = (m - d) / (d || 1)
			out.x += (x - rk.x) * push
			out.z += (z - rk.z) * push
		}
	}

	private crushHay(x: number, z: number, r: number) {
		let slow = 1
		for (const h of this.hayGrid.near(x, z, r + 3, this.scratch as Hay[])) {
			if (h.crushed || Math.hypot(h.x - x, h.z - z) > r + 1.5) continue
			h.crushed = true
			this.meshes?.writeHay(h, this.hay.indexOf(h))
			slow = PROPS.haySlow
		}
		return slow
	}

	private flattenFences(x: number, z: number, r: number) {
		for (const f of this.fenceGrid.near(x, z, r + 3, this.scratch as Fence[])) {
			if (f.down || Math.hypot(f.x - x, f.z - z) > r + 1.2) continue
			f.down = true
			this.meshes?.writeFence(f, this.fences.indexOf(f))
		}
	}

	/** Concealment bonus at (x,z): inside a bush crown. */
	bushAt(x: number, z: number): boolean {
		const near = this.bushGrid.near(x, z, 6, this.scratch as Bush[])
		return near.some((b) => Math.hypot(b.x - x, b.z - z) < b.r + 1.2)
	}

	/**
	 * Does a solid prop block the segment: a rock (only below its top: a shell passing over it flies on) or a standing
	 * tree (`shellTree`, without felling it)? Bushes do not stop shells.
	 */
	blocksSegment(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
		return this.rockContact(ax, ay, az, bx, by, bz, true) >= 0 || this.shellTree(ax, ay, az, bx, by, bz, false) >= 0
	}

	/**
	 * Where along the segment (parameter 0..1) it first meets a rock, or −1: the point where it enters the rock's
	 * circle. `any` returns the first rock found instead of the nearest.
	 */
	rockContact(ax: number, ay: number, az: number, bx: number, by: number, bz: number, any = false): number {
		const dx = bx - ax
		const dz = bz - az
		const len2 = dx * dx + dz * dz
		const len = Math.sqrt(len2)
		let best = -1
		// Samples only pick the rocks to test (each lookup covers 4 m around it); the test itself is against the
		// segment, so a small obstacle between two samples still stops the shell
		const n = Math.max(1, Math.ceil(len / 3))
		for (let i = 0; i <= n; i++) {
			const s = i / n
			for (const rk of this.rockGrid.near(ax + dx * s, az + dz * s, 4, this.scratch as Rock[])) {
				const t = len2 > 0 ? Math.max(0, Math.min(1, ((rk.x - ax) * dx + (rk.z - az) * dz) / len2)) : 0
				const x = ax + dx * t
				const z = az + dz * t
				const r = rk.r * 0.8
				const off = Math.hypot(rk.x - x, rk.z - z)
				if (off >= r) continue
				const above = ay + (by - ay) * t - this.terrain.height(x, z)
				if (above > PROPS.rockTopMax || above >= rockTop(rk)) continue
				// Entry into the circle from the unclamped closest point (its distance across the line, not to the end)
				const along = len2 > 0 ? ((rk.x - ax) * dx + (rk.z - az) * dz) / len2 : 0
				const across = len > 0 ? Math.abs((rk.x - ax) * dz - (rk.z - az) * dx) / len : off
				const enter =
					len > 0
						? Math.min(1, Math.max(0, along - Math.sqrt(Math.max(0, r * r - across * across)) / len))
						: 0
				if (any) return enter
				if (best < 0 || enter < best) best = enter
			}
		}
		return best
	}

	/** Is a standing tree within r of (x,z)? Bots steer round trees: felling one costs speed, a light hull fells none. */
	treeAt(x: number, z: number, r: number): boolean {
		const near = this.treeGrid.near(x, z, r + 2, this.scratch as Tree[])
		return near.some((t) => !t.fallen && Math.hypot(t.x - x, t.z - z) < r + 0.6)
	}

	/** Is a rock within r of (x,z)? Bots probe this when steering. */
	rockAt(x: number, z: number, r: number): boolean {
		const near = this.rockGrid.near(x, z, r + 5, this.scratch as Rock[])
		return near.some((rk) => Math.hypot(rk.x - x, rk.z - z) < r + rk.r)
	}

	/** Animate falling trees. */
	update(dt: number) {
		if (!this.falling.length) return
		for (let i = this.falling.length - 1; i >= 0; i--) {
			const t = this.falling[i]
			t.fallT = Math.min(1, t.fallT + dt * PROPS.fallSpeed)
			this.meshes?.writeTree(t, true)
			if (t.fallT >= 1) this.falling.splice(i, 1)
		}
		this.meshes?.markTreesDirty()
	}

	dispose() {
		this.meshes?.dispose()
	}
}
