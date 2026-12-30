import { DISTRICTS, PROPS, ROCKS, STREETS, WORLD_HALF } from '../../config'
import type { Terrain, TreeSpecies } from '../terrain'
import { inWood } from '../terrain/patch'
import type { PropSet, Rock } from './types'

type Rnd = () => number
/** A circle of radius r at (x, z) overlaps a building. */
export type Blocked = (x: number, z: number, r: number) => boolean

/** Where vegetation may stand: not in water, mud, roads, bases, the town, the mountains, on a beach or a railway. */
function okGround(t: Terrain, x: number, z: number): boolean {
	return !PROPS.bareGround.includes(t.biome(x, z))
}

/** Clear of settlements (plus `pad`), the river banks and the crossings. */
function farFromPlaces(t: Terrain, x: number, z: number, pad: number): boolean {
	return (
		t.settlements.every((s) => Math.hypot(s.x - x, s.z - z) > s.r + pad) &&
		Math.abs(t.riverDist(x, z)) > 45 &&
		t.crossings.every((c) => Math.hypot(c.x - x, c.z - z) > 70)
	)
}

/** On a bank: near the river, a lake or a bog (willows grow there). */
function nearWater(t: Terrain, x: number, z: number): boolean {
	const near = (p: { x: number; z: number; r: number }, k: number) => Math.hypot(p.x - x, p.z - z) < p.r * k + 12
	return (
		Math.abs(t.riverDist(x, z)) < t.riverWidth / 2 + 30 ||
		t.lakes.some((l) => near(l, 1.5)) ||
		t.bogs.some((b) => near(b, 1.7))
	)
}

class Scatter {
	readonly set: PropSet = { trees: [], bushes: [], rocks: [], hay: [], fences: [], wires: [] }
	private readonly outcrops: Rock[] = []

	constructor(
		private readonly t: Terrain,
		private readonly rnd: Rnd,
		private readonly blocked: Blocked,
	) {}

	/** Vegetation ground (see okGround), off the road centre and clear of the buildings by r. */
	private ok(x: number, z: number, r: number): boolean {
		return okGround(this.t, x, z) && this.t.routeDist(x, z) > PROPS.roadClear && !this.blocked(x, z, r)
	}

	/** A tree with its crown clear of the buildings, off the roads. */
	private tree(x: number, z: number, species: TreeSpecies, s: number) {
		if (!this.ok(x, z, PROPS.crownClear * s)) return
		const i = this.set.trees.length
		this.set.trees.push({
			i,
			x,
			z,
			h: this.t.height(x, z),
			s,
			species,
			fallen: false,
			fallT: 0,
			dirX: 1,
			dirZ: 0,
			seen: 0,
		})
	}

	/** A forest or lone tree: one of the map's conifer or leafy species, a willow on a bank where the map has them. */
	private wildSpecies(x: number, z: number, conifer: boolean): TreeSpecies {
		const { flora } = this.t
		if (flora.waterside && nearWater(this.t, x, z)) return flora.waterside
		return conifer ? flora.conifer : flora.leafy
	}

	/** Forests: dense stands inside each forest patch. */
	forests() {
		const { t, rnd } = this
		for (const f of t.forests) {
			const n = Math.floor(f.r * f.r * PROPS.forestTrees)
			for (let k = 0; k < n; k++) {
				const a = rnd() * Math.PI * 2
				const d = Math.sqrt(rnd()) * f.r * 0.97
				const x = f.x + Math.cos(a) * d
				const z = f.z + Math.sin(a) * d
				// The wood's own ground only: not the clearing of a point in a grove
				if (!okGround(t, x, z) || !inWood(f, x, z) || t.biome(x, z) !== 'forest') continue
				this.tree(x, z, this.wildSpecies(x, z, rnd() < t.flora.coniferShare), 0.8 + rnd() * 0.6)
			}
		}
	}

	/** A sprinkle of lone trees outside the fields. */
	loneTrees() {
		const { t, rnd } = this
		for (let k = 0; k < 260; k++) {
			const x = (rnd() * 2 - 1) * (WORLD_HALF - 90)
			const z = (rnd() * 2 - 1) * (WORLD_HALF - 90)
			if (!okGround(t, x, z) || t.biome(x, z) === 'field') continue
			this.tree(x, z, this.wildSpecies(x, z, rnd() < 0.5), 0.7 + rnd() * 0.7)
		}
	}

	/** Alleys: rows of trees on both sides of some roads. */
	alleys() {
		const { t, rnd } = this
		if (!t.features.alleys) return
		for (const path of t.roads.paths) {
			if (rnd() < 0.4) continue
			let acc = 0
			for (let i = 0; i + 1 < path.length; i++) {
				const a = path[i]
				const b = path[i + 1]
				const dx = b.x - a.x
				const dz = b.z - a.z
				const l = Math.hypot(dx, dz) || 1
				acc += l
				if (acc < 11) continue
				acc = 0
				for (const side of [1, -1]) {
					const x = b.x - (dz / l) * side * 7.5
					const z = b.z + (dx / l) * side * 7.5
					if (!okGround(t, x, z) || !farFromPlaces(t, x, z, 10)) continue
					this.tree(x, z, t.flora.alley, 0.75 + rnd() * 0.3)
				}
			}
		}
	}

	/** Orchards: a grid of apple trees beside a village or a farm. */
	orchards() {
		const { t, rnd } = this
		for (const s of t.settlements) {
			if (!s.orchard) continue
			const a = s.rot + (Math.PI / 2) * (rnd() < 0.5 ? 1 : -1)
			const cx = s.x + Math.cos(a) * (s.r + 20)
			const cz = s.z + Math.sin(a) * (s.r + 20)
			const c = Math.cos(s.rot)
			const sn = Math.sin(s.rot)
			for (let i = -2; i <= 2; i++) {
				for (let j = -2; j <= 2; j++) {
					const x = cx + c * i * 6 - sn * j * 6
					const z = cz + sn * i * 6 + c * j * 6
					if (!okGround(t, x, z) || Math.abs(t.riverDist(x, z)) < 30) continue
					this.tree(x, z, 'apple', 0.7 + rnd() * 0.2)
				}
			}
		}
	}

	/**
	 * Telegraph poles along the longest roads (`PROPS.poles`), a wire from each to the next. Nothing here is rolled:
	 * the line follows the road, so the map's other props stay where they were. A pole that cannot stand (water, a
	 * house, a base) is left out and the wire ends on either side of the gap.
	 */
	poles() {
		const { t } = this
		const P = PROPS.poles
		const length = (path: { x: number; z: number }[]) =>
			path.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) : 0), 0)
		const roads = t.roads.paths
			.map((path) => ({ path, len: length(path) }))
			.filter((r) => r.len >= P.minRoad)
			.sort((a, b) => b.len - a.len)
			.slice(0, P.roads)
		for (const { path } of roads) {
			let last = -1
			let left = P.step / 2
			for (let i = 0; i + 1 < path.length; i++) {
				const a = path[i]
				const b = path[i + 1]
				const dx = b.x - a.x
				const dz = b.z - a.z
				const l = Math.hypot(dx, dz)
				if (l < 1e-6) continue
				for (; left <= l; left += P.step) {
					const x = a.x + (dx / l) * left - (dz / l) * P.side
					const z = a.z + (dz / l) * left + (dx / l) * P.side
					const clear = t.routeDist(x, z) > PROPS.roadClear && !this.blocked(x, z, 1)
					if (!okGround(t, x, z) || !clear || this.set.trees.some((o) => Math.hypot(o.x - x, o.z - z) < 2)) {
						last = -1
						continue
					}
					const at = this.set.trees.length
					this.set.trees.push({
						i: at,
						x,
						z,
						h: t.height(x, z),
						s: P.scale,
						species: t.flora.conifer,
						fallen: false,
						fallT: 0,
						dirX: 1,
						dirZ: 0,
						seen: 0,
						pole: Math.atan2(dx, dz),
					})
					if (last >= 0) this.set.wires.push([last, at])
					last = at
				}
				left -= l
			}
		}
	}

	/** A handful of willows is not worth a mesh of its own: they become the map's leafy species. */
	fewWillows() {
		const { flora } = this.t
		const willows = this.set.trees.filter((tr) => tr.species === flora.waterside && tr.pole === undefined)
		if (willows.length < PROPS.minWillows) for (const tr of willows) tr.species = flora.leafy
	}

	/** Anti-tank obstacles: rows of steel hedgehogs or dragon's teeth flanking a lane halfway to the crossing. */
	obstacles() {
		const { t, rnd } = this
		const kind = t.features.obstacles
		if (kind === 'none') return
		for (const lane of t.lanes) {
			if (rnd() < 0.4) continue
			const legs = [
				[lane[1], lane[2]],
				[lane[lane.length - 2], lane[lane.length - 3]],
			]
			for (const [a, b] of legs) {
				const px = a.x + (b.x - a.x) * 0.55
				const pz = a.z + (b.z - a.z) * 0.55
				const dx = b.x - a.x
				const dz = b.z - a.z
				const l = Math.hypot(dx, dz) || 1
				for (let k = -7; k <= 7; k++) {
					if (Math.abs(k) < 2) continue // the road itself stays open
					const x = px + (-dz / l) * k * 3.3
					const z = pz + (dx / l) * k * 3.3
					if (!okGround(t, x, z) || !farFromPlaces(t, x, z, 4) || this.blocked(x, z, 1.1)) continue
					this.set.rocks.push({ x, z, r: 1.1, kind: kind === 'hedgehogs' ? 'hedgehog' : 'tooth', variant: 0 })
				}
			}
		}
	}

	/**
	 * The belt before a fortified position: two rows of dragon's teeth or steel hedgehogs across its front, with a
	 * way through on each side of the middle and wherever a road or a lane runs.
	 */
	fortBelts() {
		const { t } = this
		const kind = t.features.obstacles === 'hedgehogs' ? 'hedgehog' : 'tooth'
		for (const s of t.settlements) {
			const f = s.face
			if (s.variant !== 'fort' || !f) continue
			DISTRICTS.fort.belt.forEach((ahead, row) => {
				for (let k = -17; k <= 17; k++) {
					if (Math.abs(k) === 6 || Math.abs(k) === 7) continue
					const off = (k + row * 0.5) * 3.3
					const x = s.x + f.x * (14 + ahead) + f.z * off
					const z = s.z + f.z * (14 + ahead) - f.x * off
					if (!okGround(t, x, z) || t.routeDist(x, z) < 7 || this.blocked(x, z, 1.1)) continue
					this.set.rocks.push({ x, z, r: 1.1, kind, variant: 0 })
				}
			})
		}
	}

	/** Bushes in clusters, favouring forest edges and meadows. */
	bushes() {
		const { t, rnd } = this
		for (let c = 0; c < t.params.bushClusters; c++) {
			let cx: number
			let cz: number
			if (rnd() < 0.5 && t.forests.length) {
				const f = t.forests[Math.floor(rnd() * t.forests.length)]
				const a = rnd() * Math.PI * 2
				cx = f.x + Math.cos(a) * (f.r + 6)
				cz = f.z + Math.sin(a) * (f.r + 6)
			} else {
				cx = (rnd() * 2 - 1) * (WORLD_HALF - 110)
				cz = (rnd() * 2 - 1) * (WORLD_HALF - 110)
			}
			const n = 3 + Math.floor(rnd() * 6)
			for (let k = 0; k < n; k++) {
				const x = cx + (rnd() - 0.5) * 16
				const z = cz + (rnd() - 0.5) * 16
				const r = 2.2 + rnd() * 1.6
				if (!this.ok(x, z, r)) continue
				this.set.bushes.push({ x, z, r })
			}
		}
	}

	/** Rocks in the mountains and over meadows and forests (keep trying until the quota is met). */
	rocks() {
		const { t, rnd } = this
		const rocks = this.set.rocks
		for (let k = 0; k < t.params.rocks * 12 && rocks.length < t.params.rocks; k++) {
			const edge = rnd() < 0.6
			const x = (rnd() * 2 - 1) * (WORLD_HALF - 60)
			const z = (rnd() * 2 - 1) * (WORLD_HALF - 60)
			const b = t.biome(x, z)
			if (edge ? b !== 'mountain' : b !== 'meadow' && b !== 'forest') continue
			if (rocks.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue
			if (!edge && rnd() < ROCKS.outcropShare) {
				this.outcrop(x, z)
				continue
			}
			const [r0, r1] = ROCKS.radius
			const rock = this.stone(x, z, r0 + rnd() * (r1 - r0))
			if (this.ok(x, z, rock.r)) rocks.push(rock)
		}
	}

	/** A rock of one of the map's stone kinds, picked by its place. */
	private stone(x: number, z: number, r: number): Rock {
		const { kinds } = this.t.stone
		const k = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1
		return { x, z, r, kind: 'rock', variant: kinds[Math.floor(k * kinds.length)] }
	}

	/** An outcrop: a big stone with smaller ones leaning on it, all clear of the roads, the lanes and the houses. */
	private outcrop(x: number, z: number) {
		const { rnd } = this
		const G = ROCKS
		if (this.outcrops.some((o) => Math.hypot(o.x - x, o.z - z) < G.outcropApart)) return
		const big = this.stone(x, z, G.outcropRadius[0] + rnd() * (G.outcropRadius[1] - G.outcropRadius[0]))
		// The whole group must leave the way open: it is checked as one circle
		if (!this.ok(x, z, big.r * 2.2) || this.t.routeDist(x, z) < big.r * 2.2 + PROPS.roadClear) return
		this.outcrops.push(big)
		this.set.rocks.push(big)
		const n = G.outcropStones[0] + Math.floor(rnd() * (G.outcropStones[1] - G.outcropStones[0] + 1))
		const a0 = rnd() * Math.PI * 2
		for (let i = 0; i < n; i++) {
			const r = G.outcropStone[0] + rnd() * (G.outcropStone[1] - G.outcropStone[0])
			const a = a0 + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.6
			const d = (big.r + r) * (0.62 + rnd() * 0.25)
			const sx = x + Math.cos(a) * d
			const sz = z + Math.sin(a) * d
			// Each stone on ground of its own: the group's circle was checked at its centre only
			if (okGround(this.t, sx, sz) && !this.blocked(sx, sz, r)) this.set.rocks.push(this.stone(sx, sz, r))
		}
	}

	/** Haystacks in the fields. */
	haystacks() {
		const { t, rnd } = this
		const n = t.params.haystacks
		for (let k = 0; k < n * 3 && this.set.hay.length < n; k++) {
			const x = (rnd() * 2 - 1) * (WORLD_HALF - 120)
			const z = (rnd() * 2 - 1) * (WORLD_HALF - 120)
			if (t.biome(x, z) !== 'field' || this.blocked(x, z, 2)) continue
			this.set.hay.push({ x, z, crushed: false })
		}
	}

	/** Wooden fences around villages, one 3 m segment at a time, stopping at water. */
	fences() {
		const { t, rnd } = this
		for (const s of t.settlements) {
			if (s.kind !== 'village' || s.variant === 'quarry' || s.variant === 'fort') continue
			const n = s.variant === 'farm' ? 2 : 3 + Math.floor(rnd() * 3)
			for (let f = 0; f < n; f++) {
				const a0 = rnd() * Math.PI * 2
				const len = 12 + rnd() * 20
				const r0 = s.r * (0.55 + rnd() * 0.4)
				const x0 = s.x + Math.cos(a0) * r0
				const z0 = s.z + Math.sin(a0) * r0
				const dir = a0 + Math.PI / 2 + (rnd() - 0.5)
				for (let d = 0; d < len; d += 3) {
					const x = x0 + Math.cos(dir) * d
					const z = z0 + Math.sin(dir) * d
					if (t.biome(x, z) === 'water') break
					if (this.blocked(x, z, 1.6) || t.streets.dist(x, z) < STREETS.verge + 1) continue
					this.set.fences.push({ x, z, rot: -dir, down: false })
				}
			}
		}
	}
}

/** Scatter vegetation and clutter over a map. The order of the steps is fixed: it is the map's RNG sequence. */
export function scatterProps(terrain: Terrain, blocked: Blocked): PropSet {
	const s = new Scatter(terrain, terrain.rnd, blocked)
	s.forests()
	s.loneTrees()
	s.alleys()
	s.orchards()
	s.fewWillows()
	s.poles()
	s.obstacles()
	s.fortBelts()
	s.bushes()
	s.rocks()
	s.haystacks()
	s.fences()
	return s.set
}
