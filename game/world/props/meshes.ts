import * as THREE from 'three'
import { CROWNS, PROPS, ROCKS, TWIGS, WORLD_HALF } from '../../config'
import { AXIS_Y } from '../../core/math'
import { mulberry32 } from '../../core/noise'
import { WATER_LEVEL, type Terrain } from '../terrain'
import { crownColor, crownGeometry, limb, mergePositions, shedsLeaves, SPECIES } from './species'
import { bySector, sealBounds } from '../sectors'
import { rockGeometry } from './rocks'
import type { Fence, Hay, PropSet, Rock, Tree, Wire } from './types'

/** Bush: three blobs merged (90 triangles: there are hundreds of bushes on a map). */
function bushGeometry(): THREE.BufferGeometry {
	const blob = new THREE.SphereGeometry(1, 5, 4)
	const blobs = [
		[0, 0.7, 0, 1],
		[0.9, 0.5, 0.3, 0.75],
		[-0.7, 0.55, -0.5, 0.7],
	].map(([ox, oy, oz, s]) =>
		blob
			.clone()
			.scale(s, s * 0.8, s)
			.translate(ox, oy, oz),
	)
	return mergePositions(blobs)
}

/** Winter bush: a tuft of bare rods out of one root, in the leafy bush's outline (fewer triangles than it). */
function bareBushGeometry(): THREE.BufferGeometry {
	const g = TWIGS.bush
	const rods: THREE.BufferGeometry[] = []
	for (let i = 0; i < g.rods; i++) {
		const a = i * 2.4 // the golden angle
		const lean = g.lean[0] + ((i * 0.37) % 1) * (g.lean[1] - g.lean[0])
		const root = new THREE.Vector3(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15)
		const tip = new THREE.Vector3(Math.cos(a) * lean, g.height * (1.15 - 0.4 * lean), Math.sin(a) * lean)
		rods.push(limb(root, tip, g.rod))
	}
	return mergePositions(rods)
}

/** Steel hedgehog: three crossed beams. */
function hedgehogGeometry(): THREE.BufferGeometry {
	const beams = [new THREE.Euler(0, 0, 0.78), new THREE.Euler(0.78, 0, 0), new THREE.Euler(0.78, 1.57, 0)].map((e) =>
		new THREE.BoxGeometry(0.16, 2.6, 0.16).rotateX(e.x).rotateY(e.y).rotateZ(e.z),
	)
	return mergePositions(beams)
}

/** Fence segment: two posts and two rails, 3 m long. */
function fenceGeometry(): THREE.BufferGeometry {
	const posts = [-1.4, 1.4].map((px) => new THREE.BoxGeometry(0.16, 1.2, 0.16).translate(px, 0.6, 0))
	const rails = [0.45, 0.95].map((y) => new THREE.BoxGeometry(3, 0.1, 0.08).translate(0, y, 0))
	return mergePositions([...posts, ...rails])
}

/** Telegraph pole: the post, a crossarm near the top (across x) and an insulator at each end of it. */
function poleGeometry(): THREE.BufferGeometry {
	const P = PROPS.poles
	const arm = P.height - 0.7
	return mergePositions([
		new THREE.CylinderGeometry(0.1, 0.15, P.height, 5).translate(0, P.height / 2, 0),
		new THREE.BoxGeometry(P.arm, 0.12, 0.1).translate(0, arm, 0),
		...[-1, 1].map((side) =>
			new THREE.CylinderGeometry(0.05, 0.06, 0.2, 4).translate((side * P.arm) / 2, arm + 0.16, 0),
		),
	])
}

const mat = (params: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(params)

/** An instance: its mesh and its slot in it. */
type Slot = [mesh: THREE.InstancedMesh, index: number]

/** Instanced meshes of all props, with the per-instance writers the live map needs (falling trees, crushed hay). */
export class PropMeshes {
	readonly group = new THREE.Group()
	/**
	 * Per scenery sector: one trunk mesh for every species (scaled and tinted per instance) and one crown mesh per
	 * species found there. Each tree's trunk and crown: the mesh and the instance slot in it.
	 */
	private readonly trunkOf = new Map<Tree, Slot>()
	private readonly crownOf = new Map<Tree, Slot>()
	/** Tree meshes changed this frame (falling trees), to upload. */
	private readonly dirty = new Set<THREE.InstancedMesh>()
	/** The telegraph poles, each one's slot in their mesh, and the wires: every span's place in the line buffer. */
	private poleMesh: THREE.InstancedMesh | null = null
	private readonly poleOf = new Map<Tree, number>()
	private wires: THREE.LineSegments | null = null
	private readonly spans: { wire: Wire; at: number }[] = []
	private hayMesh!: THREE.InstancedMesh
	private fenceMesh!: THREE.InstancedMesh
	private readonly tmp = new THREE.Matrix4()
	private readonly q = new THREE.Quaternion()
	private readonly q2 = new THREE.Quaternion()
	private readonly v = new THREE.Vector3()
	private readonly sc = new THREE.Vector3()
	private readonly e = new THREE.Euler()

	constructor(
		private readonly terrain: Terrain,
		private readonly set: PropSet,
	) {
		this.buildTrees()
		this.buildPoles()
		this.buildBushes()
		this.buildRocks()
		this.buildHay()
		this.buildFences()
		if (terrain.season === 'winter') this.buildFloes()
	}

	private instanced(geo: THREE.BufferGeometry, material: THREE.Material, n: number): THREE.InstancedMesh {
		const m = new THREE.InstancedMesh(geo, material, Math.max(1, n))
		m.count = n
		m.castShadow = true
		return m
	}

	private ground(x: number, z: number) {
		return this.terrain.height(x, z)
	}

	/**
	 * Only the species this map plants get a crown mesh, so a sector costs one draw call per species found there
	 * plus the trunks; the geometries and materials are shared by all sectors.
	 */
	private buildTrees() {
		const { season, seed } = this.terrain
		// Colours come from a stream of their own: the map's stream lays out the props and buildings
		const rnd = mulberry32(seed * 48271 + 7)
		const bark = mat({ color: '#ffffff', roughness: 0.95 }) // tinted per instance
		const crownMat = mat({ color: '#ffffff', roughness: 0.9, flatShading: true, vertexColors: true })
		const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 5, 6, 1, true).translate(0, 2.5, 0) // no caps: crown above, ground below
		const crownGeo = new Map<string, THREE.BufferGeometry>()
		const col = new THREE.Color()
		for (const trees of bySector(this.set.trees.filter((t) => t.pole === undefined))) {
			const trunks = this.instanced(trunkGeo, bark, trees.length)
			const species = [...new Set(trees.map((t) => t.species))]
			for (const sp of species) {
				const all = trees.filter((t) => t.species === sp)
				// Autumn: some of the leafy trees stand bare already, among the ones still in colour
				const early = season === 'autumn' && shedsLeaves(sp)
				const bare = new Set(early ? all.filter(() => rnd() < TWIGS.autumnShare) : [])
				for (const leafless of [false, true]) {
					const list = all.filter((t) => bare.has(t) === leafless)
					if (!list.length) continue
					const key = `${sp}${leafless ? '-bare' : ''}`
					let geo = crownGeo.get(key)
					if (!geo) crownGeo.set(key, (geo = crownGeometry(sp, season, leafless)))
					const crown = this.instanced(geo, crownMat, list.length)
					list.forEach((t, i) => {
						this.crownOf.set(t, [crown, i])
						crown.setColorAt(i, crownColor(sp, leafless ? 'winter' : season, rnd, col))
					})
					this.group.add(crown)
				}
			}
			trees.forEach((t, i) => {
				this.trunkOf.set(t, [trunks, i])
				trunks.setColorAt(i, col.set(SPECIES[t.species].bark).offsetHSL(0, 0, (rnd() - 0.5) * 0.06))
				this.writeTree(t)
			})
			this.group.add(trunks)
		}
		this.sealAll()
	}

	/**
	 * Telegraph poles (one mesh) and the wires between them (one set of lines): a span hangs from the ends of the
	 * two crossarms, drawn in a few straight pieces.
	 */
	private buildPoles() {
		const P = PROPS.poles
		const poles = this.set.trees.filter((t) => t.pole !== undefined)
		if (!poles.length) return
		const mesh = (this.poleMesh = this.instanced(
			poleGeometry(),
			mat({ color: P.post, roughness: 0.95 }),
			poles.length,
		))
		poles.forEach((t, i) => {
			this.poleOf.set(t, i)
			this.writeTree(t)
		})
		sealBounds(mesh)
		this.group.add(mesh)
		const n = P.spanParts
		const pos = new Float32Array(this.set.wires.length * 2 * n * 6)
		let at = 0
		for (const wire of this.set.wires) {
			const a = this.set.trees[wire[0]]
			const b = this.set.trees[wire[1]]
			this.spans.push({ wire, at })
			for (const side of [-1, 1]) {
				// The end of each pole's crossarm on this side of the line
				const end = (t: Tree) => {
					const yaw = t.pole ?? 0
					const off = (side * P.arm) / 2
					return [t.x + Math.cos(yaw) * off, t.h + P.height - 0.5, t.z - Math.sin(yaw) * off]
				}
				const [ax, ay, az] = end(a)
				const [bx, by, bz] = end(b)
				for (let k = 0; k < n; k++) {
					for (const f of [k / n, (k + 1) / n]) {
						pos[at++] = ax + (bx - ax) * f
						pos[at++] = ay + (by - ay) * f - P.sag * 4 * f * (1 - f)
						pos[at++] = az + (bz - az) * f
					}
				}
			}
		}
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
		this.wires = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: P.wire }))
		this.group.add(this.wires)
	}

	/** A pole is coming down: the spans of wire on both sides of it are gone. */
	cutWires(t: Tree) {
		if (!this.wires) return
		const pos = this.wires.geometry.attributes.position as THREE.BufferAttribute
		const len = PROPS.poles.spanParts * 12
		for (const s of this.spans) {
			if (s.wire[0] !== t.i && s.wire[1] !== t.i) continue
			;(pos.array as Float32Array).fill(0, s.at, s.at + len)
			pos.needsUpdate = true
		}
	}

	/** Every mesh so far gets its sector's bounds (the instances are in place). */
	private sealAll() {
		for (const o of this.group.children) if (o instanceof THREE.InstancedMesh) sealBounds(o)
	}

	private buildBushes() {
		const { season } = this.terrain
		const color =
			season === 'winter'
				? '#6a5e50'
				: season === 'autumn'
					? '#7d7a2e'
					: season === 'spring'
						? '#5f9c3a'
						: '#4a7d2e'
		const geo = season === 'winter' ? bareBushGeometry() : bushGeometry()
		const m = mat({ color, roughness: 0.95, flatShading: true })
		let k = 0
		for (const bushes of bySector(this.set.bushes)) {
			const mesh = this.instanced(geo, m, bushes.length)
			bushes.forEach((b, i) => {
				this.tmp.compose(
					this.v.set(b.x, this.ground(b.x, b.z) - 0.2, b.z),
					this.q.setFromAxisAngle(AXIS_Y, k++ * 1.7),
					this.sc.setScalar(b.r),
				)
				mesh.setMatrixAt(i, this.tmp)
			})
			sealBounds(mesh)
			this.group.add(mesh)
		}
	}

	/** Rocks, steel hedgehogs and concrete dragon's teeth (truncated pyramids). */
	private buildRocks() {
		const winter = this.terrain.season === 'winter'
		const of = (kind: Rock['kind']) => this.set.rocks.filter((r) => r.kind === kind)
		const stones = of('rock')
		const hogs = of('hedgehog')
		const teeth = of('tooth')
		// One colour of rock per map, a mesh per stone kind it has: each stone is tinted and turned on its own
		const stone = new THREE.Color(this.terrain.stone.tone).multiplyScalar(winter ? ROCKS.winterTone : 1)
		const rockMat = mat({ color: stone, roughness: 0.95, flatShading: true, vertexColors: true })
		const snow = winter ? new THREE.Color(CROWNS.snow) : null
		const tint = new THREE.Color()
		for (const kind of this.terrain.stone.kinds) {
			const geo = rockGeometry(kind, snow, stone)
			for (const list of bySector(stones.filter((r) => r.variant === kind))) {
				const rockMesh = this.instanced(geo, rockMat, list.length)
				list.forEach((r, i) => {
					const turn = (Math.abs(r.x * 3.7 + r.z * 9.1) % 1) * Math.PI * 2
					this.tmp.compose(
						this.v.set(r.x, this.ground(r.x, r.z), r.z),
						this.q.setFromEuler(this.e.set(0, turn, 0)),
						this.sc.setScalar(r.r),
					)
					rockMesh.setMatrixAt(i, this.tmp)
					const light = ((Math.abs(r.x * 1.3 + r.z * 5.9) % 1) - 0.5) * 2 * ROCKS.tint
					rockMesh.setColorAt(i, tint.setScalar(1 + light))
				})
				sealBounds(rockMesh)
				this.group.add(rockMesh)
			}
		}
		if (hogs.length) {
			const m = mat({ color: '#4a4440', roughness: 0.7, metalness: 0.3 })
			this.group.add(this.uprightInstances(hedgehogGeometry(), m, hogs, 0.9, 0.9))
		}
		if (teeth.length) {
			const geo = new THREE.CylinderGeometry(0.45, 0.8, 1.3, 4).translate(0, 0.65, 0)
			const m = mat({ color: '#9a9890', roughness: 0.95, flatShading: true })
			this.group.add(this.uprightInstances(geo, m, teeth, -0.1, 0.3))
		}
	}

	/** Unscaled instances standing on the ground, `lift` above it, each turned `turn` × index about the vertical. */
	private uprightInstances(geo: THREE.BufferGeometry, m: THREE.Material, items: Rock[], lift: number, turn: number) {
		const mesh = new THREE.InstancedMesh(geo, m, items.length)
		items.forEach((r, i) => {
			this.tmp.compose(
				this.v.set(r.x, this.ground(r.x, r.z) + lift, r.z),
				this.q.setFromAxisAngle(AXIS_Y, i * turn),
				this.sc.setScalar(1),
			)
			mesh.setMatrixAt(i, this.tmp)
		})
		mesh.castShadow = true
		return mesh
	}

	/** Winter: ice floes on the open water, a look only (one mesh, nothing to drive into). */
	private buildFloes() {
		const F = ROCKS.floes
		const rnd = mulberry32(Math.imul(this.terrain.seed, 362437) + 17)
		const spots: [x: number, z: number, r: number][] = []
		for (let k = 0; k < F.tries && spots.length < F.count; k++) {
			const x = (rnd() * 2 - 1) * (WORLD_HALF - 40)
			const z = (rnd() * 2 - 1) * (WORLD_HALF - 40)
			const r = F.radius[0] + rnd() * (F.radius[1] - F.radius[0])
			// Deep enough all round the floe: none lies on a bank
			const deep = [0, 1, 2, 3].every((i) => {
				const a = (i * Math.PI) / 2
				return this.terrain.ground(x + Math.cos(a) * r, z + Math.sin(a) * r) < WATER_LEVEL - F.depth
			})
			if (deep) spots.push([x, z, r])
		}
		const geo = new THREE.CylinderGeometry(1, 0.9, 1, 6).translate(0, -0.5, 0)
		const mesh = new THREE.InstancedMesh(
			geo,
			mat({ color: CROWNS.snow, roughness: 0.8, flatShading: true }),
			spots.length || 1,
		)
		mesh.count = spots.length
		spots.forEach(([x, z, r], i) => {
			this.tmp.compose(
				this.v.set(x, WATER_LEVEL + F.above, z),
				this.q.setFromAxisAngle(AXIS_Y, r * 7),
				this.sc.set(r, F.thick, r * (0.7 + ((r * 3) % 0.3))),
			)
			mesh.setMatrixAt(i, this.tmp)
		})
		mesh.receiveShadow = true
		this.group.add(mesh)
	}

	private buildHay() {
		const color = this.terrain.season === 'winter' ? '#b8ad8a' : '#c9a84c'
		const geo = new THREE.ConeGeometry(2.2, 3.2, 9).translate(0, 1.6, 0)
		this.hayMesh = this.instanced(geo, mat({ color, roughness: 1 }), this.set.hay.length)
		this.set.hay.forEach((h, i) => this.writeHay(h, i))
		this.group.add(this.hayMesh)
	}

	private buildFences() {
		const m = mat({ color: '#8a7050', roughness: 0.95 })
		this.fenceMesh = this.instanced(fenceGeometry(), m, this.set.fences.length)
		this.set.fences.forEach((f, i) => this.writeFence(f, i))
		this.group.add(this.fenceMesh)
	}

	/**
	 * A standing or falling tree: rotated about its base toward its fall direction (fallT 0..1 eases to 85°). `partial`: a falling tree in battle, whose 16 floats are added to the upload ranges
	 * so only they go to the GPU (not while building, when the whole buffer is uploaded anyway).
	 */
	writeTree(t: Tree, partial = false) {
		const ang = t.fallT * t.fallT * 1.48
		const axis = this.v.set(-t.dirZ, 0, t.dirX).normalize()
		this.q.setFromAxisAngle(axis, -ang)
		const pole = this.poleOf.get(t)
		// A tree is turned by its own place; a pole's crossarm lies across its line, whatever way it falls
		const turn = pole === undefined ? (t.x * 13.1 + t.z * 7.7) % 6.28 : (t.pole ?? 0)
		this.q.multiply(this.q2.setFromAxisAngle(AXIS_Y, turn))
		this.v.set(t.x, t.h - 0.2, t.z)
		if (pole !== undefined && this.poleMesh) {
			this.poleMesh.setMatrixAt(pole, this.tmp.compose(this.v, this.q, this.sc.setScalar(1)))
			if (partial) {
				this.poleMesh.instanceMatrix.addUpdateRange(pole * 16, 16)
				this.dirty.add(this.poleMesh)
			}
			return
		}
		// Taller or squatter by the tree's own place; the trunk grows with the crown
		const tall = 1 + ((Math.abs(t.x * 7.3 + t.z * 3.1) % 1) - 0.5) * 2 * CROWNS.stretch
		this.tmp.compose(this.v, this.q, this.sc.set(t.s, t.s * tall, t.s))
		const crown = this.crownOf.get(t)
		crown?.[0].setMatrixAt(crown[1], this.tmp)
		const [girth, height] = SPECIES[t.species].trunk
		this.tmp.compose(this.v, this.q, this.sc.set(t.s * girth, t.s * height * tall, t.s * girth))
		const trunk = this.trunkOf.get(t)
		trunk?.[0].setMatrixAt(trunk[1], this.tmp)
		if (!partial) return
		for (const slot of [crown, trunk]) {
			if (!slot) continue
			slot[0].instanceMatrix.addUpdateRange(slot[1] * 16, 16)
			this.dirty.add(slot[0])
		}
	}

	writeHay(h: Hay, i: number) {
		this.tmp.compose(
			this.v.set(h.x, this.ground(h.x, h.z) - 0.1, h.z),
			this.q.identity(),
			this.sc.set(1, h.crushed ? 0.15 : 1, 1),
		)
		this.hayMesh.setMatrixAt(i, this.tmp)
		this.hayMesh.instanceMatrix.needsUpdate = true
	}

	writeFence(f: Fence, i: number) {
		this.tmp.compose(
			this.v.set(f.x, this.ground(f.x, f.z) - 0.1, f.z),
			this.q.setFromEuler(new THREE.Euler(f.down ? 1.5 : 0, f.rot, 0)),
			this.sc.setScalar(f.down ? 0.95 : 1),
		)
		this.fenceMesh.setMatrixAt(i, this.tmp)
		this.fenceMesh.instanceMatrix.needsUpdate = true
	}

	/** Upload the changed ranges of the tree meshes that changed this frame. */
	markTreesDirty() {
		for (const m of this.dirty) m.instanceMatrix.needsUpdate = true
		this.dirty.clear()
	}

	dispose() {
		// Sector meshes share geometries and materials: dispose each once (a second call is harmless anyway)
		this.group.traverse((o) => {
			const m = o as THREE.Mesh
			if (!m.isMesh && !(o as THREE.LineSegments).isLine) return // the meshes and the telegraph wires
			m.geometry.dispose()
			;(m.material as THREE.Material).dispose()
			if (m instanceof THREE.InstancedMesh) m.dispose() // the instance buffers
		})
	}
}
