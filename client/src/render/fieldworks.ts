import * as THREE from 'three'
import { FIELDWORKS } from '@game/config'
import { AXIS_Y } from '@game/core/math'
import { mulberry32 } from '@game/core/noise'
import { SpatialGrid } from '@game/core/spatialGrid'
import type { Tank } from '@game/tank/tank'
import type { BattleMap } from '@game/world/map'
import { mergePositions } from '@game/world/props/species'

const F = FIELDWORKS
type Kind = 'bags' | 'wire' | 'gun' | 'crates'

/** One thing a hull flattens: where it stands, how it is turned, and its slot in its kind's mesh. */
interface Item {
	kind: Kind
	x: number
	z: number
	rot: number
	/** m: how near a hull's outline must come. */
	r: number
	slot: number
	down: boolean
}

/** A site: its centre and the way it faces (toward the enemy), as the unit vectors ahead and to the side. */
interface Site {
	x: number
	z: number
	yaw: number
	fx: number
	fz: number
	sx: number
	sz: number
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)

/** A low wall of sandbags, 2.4 m along x: three courses, the top one short. */
function bagsGeometry(): THREE.BufferGeometry {
	const bags: THREE.BufferGeometry[] = []
	const rows = [
		[-0.8, 0, 0.8],
		[-0.42, 0.4],
		[-0.8, 0, 0.8],
		[-0.3, 0.45],
	]
	rows.forEach((row, j) =>
		row.forEach((x, i) =>
			bags.push(
				box(0.76, 0.24, 0.42)
					.rotateY(((i * 7 + j * 3) % 5) * 0.05 - 0.1)
					.translate(x, 0.12 + j * 0.23, ((i + j) % 2) * 0.05),
			),
		),
	)
	return mergePositions(bags)
}

/** Barbed wire, 3 m along x: a crossed pair of stakes at each end, strands between them. */
function wireGeometry(): THREE.BufferGeometry {
	const parts: THREE.BufferGeometry[] = []
	for (const x of [-1.5, 1.5]) {
		for (const lean of [-0.5, 0.5]) parts.push(box(0.07, 1.35, 0.07).rotateX(lean).translate(x, 0.55, 0))
	}
	const strands: [y: number, z: number, tilt: number][] = [
		[0.3, -0.25, 0],
		[0.62, 0.02, 0],
		[1.0, 0.28, 0],
		[0.66, -0.1, 0.22],
		[0.66, 0.12, -0.22],
	]
	for (const [y, z, tilt] of strands) parts.push(box(3.05, 0.035, 0.035).rotateZ(tilt).translate(0, y, z))
	return mergePositions(parts)
}

/** An abandoned anti-tank gun, its muzzle along +z: shield, barrel, two wheels and the split trail. */
function gunGeometry(): THREE.BufferGeometry {
	const wheel = (x: number) =>
		new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10).rotateZ(Math.PI / 2).translate(x, 0.42, 0)
	const trail = (side: number) =>
		box(0.1, 0.1, 2.3)
			.rotateX(-0.16)
			.translate(0, 0.28, -1.15)
			.rotateY(side * 0.28)
	return mergePositions([
		box(1.45, 0.8, 0.05).rotateX(-0.2).translate(0, 0.98, 0.25),
		new THREE.CylinderGeometry(0.05, 0.065, 2.5, 6).rotateX(Math.PI / 2).translate(0, 0.98, 1.4),
		box(0.24, 0.24, 0.6).translate(0, 0.98, -0.05),
		box(1.3, 0.1, 0.1).translate(0, 0.45, 0),
		wheel(-0.68),
		wheel(0.68),
		trail(-1),
		trail(1),
	])
}

/** A few ammunition crates: two on the ground, one across them. */
function cratesGeometry(): THREE.BufferGeometry {
	return mergePositions([
		box(1, 0.42, 0.55).translate(-0.55, 0.21, 0),
		box(1, 0.42, 0.55).rotateY(0.12).translate(0.58, 0.21, 0.05),
		box(1, 0.42, 0.55).rotateY(0.5).translate(0, 0.63, 0),
	])
}

/**
 * The field works of a map (`FIELDWORKS`): one mesh of trenches and an instanced mesh for each kind of thing around
 * them. Everything is laid out from the map's seed, so a map looks the same every time; nothing here is known to the
 * battle.
 */
export class Fieldworks {
	readonly group = new THREE.Group()
	private readonly items: Item[] = []
	private readonly grid = new SpatialGrid<Item>(24)
	private readonly near: Item[] = []
	private readonly meshes = {} as Record<Kind, THREE.InstancedMesh>
	private readonly rnd: () => number
	private readonly pos: number[] = []
	private readonly col: number[] = []
	private readonly tmp = new THREE.Matrix4()
	private readonly q = new THREE.Quaternion()
	private readonly v = new THREE.Vector3()
	private readonly sc = new THREE.Vector3()

	constructor(private readonly map: BattleMap) {
		const { terrain } = map
		this.rnd = mulberry32(Math.imul(terrain.seed, 69069) + 911)
		const winter = terrain.season === 'winter'
		for (const site of this.sites()) this.lay(site, winter)
		this.buildTrenches()
		const mat = (color: string, metal = 0) =>
			new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: metal, flatShading: true })
		this.instance('bags', bagsGeometry(), mat(winter ? F.bags.winter : F.bags.color))
		this.instance('wire', wireGeometry(), mat(F.wire.color, 0.3))
		this.instance('gun', gunGeometry(), mat(F.gun.color, 0.2))
		this.instance('crates', cratesGeometry(), mat(F.crates.color))
		for (const it of this.items) this.grid.add(it)
	}

	private between([a, b]: readonly [number, number]) {
		return a + this.rnd() * (b - a)
	}

	/** May a site lie around (x, z), `half` m to either side along (sx, sz)? Open level ground, clear of everything. */
	private free(x: number, z: number, sx: number, sz: number, half: number, taken: Site[]): boolean {
		const { terrain, props, buildings } = this.map
		const out = { x: 0, z: 0 }
		let low = Infinity
		let high = -Infinity
		for (const k of [-1, -0.5, 0, 0.5, 1]) {
			const px = x + sx * half * k
			const pz = z + sz * half * k
			if (!F.ground.includes(terrain.biome(px, pz)) || terrain.routeDist(px, pz) < F.roadClear) return false
			if (buildings.collideCircle(px, pz, 5, out) || props.rockAt(px, pz, 3) || props.treeAt(px, pz, 2))
				return false
			const h = terrain.height(px, pz)
			low = Math.min(low, h)
			high = Math.max(high, h)
		}
		return high - low <= F.slope && taken.every((s) => Math.hypot(s.x - x, s.z - z) > F.apart)
	}

	/** Where the works go: in front of each base, facing the enemy, and beside the lanes. */
	private sites(): Site[] {
		const { terrain } = this.map
		const sites: Site[] = []
		const add = (x: number, z: number, yaw: number) => {
			const site = { x, z, yaw, fx: Math.sin(yaw), fz: Math.cos(yaw), sx: Math.cos(yaw), sz: -Math.sin(yaw) }
			if (!this.free(x, z, site.sx, site.sz, 24, sites)) return false
			sites.push(site)
			return true
		}
		terrain.homes.forEach((base, team) => {
			const enemy = terrain.homes[1 - team]
			const yaw = Math.atan2(enemy.x - base.x, enemy.z - base.z)
			for (let k = 0; k < F.baseSites; k++) {
				for (let n = 0; n < F.tries; n++) {
					const a = yaw + ((k + this.rnd()) / F.baseSites - 0.5) * 2 * F.baseFan
					const d = this.between(F.baseReach)
					if (add(base.x + Math.sin(a) * d, base.z + Math.cos(a) * d, yaw + (this.rnd() - 0.5) * 0.3)) break
				}
			}
		})
		for (const lane of terrain.lanes) {
			if (lane.length < 3) continue
			for (let k = 0; k < F.laneSites; k++) {
				for (let n = 0; n < F.tries; n++) {
					const i = 1 + Math.floor((0.25 + this.rnd() * 0.5) * (lane.length - 2))
					const a = lane[i - 1]
					const b = lane[i + 1]
					const way = Math.atan2(b.x - a.x, b.z - a.z) + (this.rnd() < 0.5 ? 0 : Math.PI)
					const off = this.between(F.laneSide) * (this.rnd() < 0.5 ? 1 : -1)
					const x = lane[i].x + Math.cos(way) * off
					const z = lane[i].z - Math.sin(way) * off
					if (add(x, z, way + (this.rnd() - 0.5) * 0.4)) break
				}
			}
		}
		return sites
	}

	/** The trench of each site as a line of points, kept for `buildTrenches`. */
	private readonly trenches: { line: [number, number][]; site: Site; winter: boolean }[] = []

	private item(kind: Kind, x: number, z: number, rot: number, r: number) {
		this.items.push({ kind, x, z, rot, r, slot: this.items.filter((it) => it.kind === kind).length, down: false })
	}

	/** One site: the zigzag of its trench, bags at its ends and corners, wire ahead of it, maybe a gun and crates. */
	private lay(s: Site, winter: boolean) {
		const T = F.trench
		const { rnd } = this
		const legs = Math.round(this.between(T.legs))
		const leg = this.between(T.leg)
		const at = (along: number, ahead: number): [number, number] => [
			s.x + s.sx * along + s.fx * ahead,
			s.z + s.sz * along + s.fz * ahead,
		]
		const line: [number, number][] = []
		for (let i = 0; i <= legs; i++) line.push(at((i - legs / 2) * leg, (i % 2 ? 0.5 : -0.5) * T.zig))
		this.trenches.push({ line, site: s, winter })
		// Bags on the bank ahead: at both ends, and at some of the corners
		const front = T.width / 2 + T.parapet[0] * 0.5
		line.forEach(([x, z], i) => {
			const end = i === 0 || i === legs
			if (end || rnd() < 0.45)
				this.item('bags', x + s.fx * front, z + s.fz * front, s.yaw + (rnd() - 0.5) * 0.3, 1)
		})
		const half = (legs * leg) / 2
		// Wire ahead of the trench, in a row with a gap or two
		const n = Math.round(this.between(F.wire.pieces))
		const skew = (rnd() - 0.5) * 0.25
		for (let k = 0; k < n; k++) {
			if (rnd() < 0.15) continue
			const along = (k - (n - 1) / 2) * F.wire.piece
			const [x, z] = at(along, F.wire.ahead + along * skew)
			this.item('wire', x, z, s.yaw + skew, 1.2)
		}
		if (rnd() < F.gun.share) {
			// A gun pit beside the trench: the gun, and bags round its front
			const side = rnd() < 0.5 ? 1 : -1
			const [gx, gz] = at(side * (half + 5.5), 0.5)
			const turn = s.yaw + (rnd() - 0.5) * 0.5
			this.item('gun', gx, gz, turn, 1.1)
			for (const a of [-0.9, 0, 0.9]) {
				const bx = gx + Math.sin(turn + a) * 2.6
				const bz = gz + Math.cos(turn + a) * 2.6
				this.item('bags', bx, bz, turn + a, 1)
			}
		}
		if (rnd() < F.crates.share) {
			const [x, z] = at((rnd() - 0.5) * half, -(T.width / 2 + T.back[0] + 1.6))
			this.item('crates', x, z, rnd() * Math.PI, 0.9)
		}
	}

	/** A quad a → b → c → d of one colour (two triangles, the upper side out). */
	private quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, color: THREE.Color) {
		for (const p of [a, b, c, a, c, d]) {
			this.pos.push(p.x, p.y, p.z)
			this.col.push(color.r, color.g, color.b)
		}
	}

	/**
	 * Every trench as one mesh: a dark floor lying on the ground and a bank of earth on either side of it, the higher
	 * one ahead. A leg is drawn in short pieces, each on the ground under it.
	 */
	private buildTrenches() {
		const T = F.trench
		const { terrain } = this.map
		const floor = new THREE.Color(T.floor)
		const inner = new THREE.Color(T.earth).multiplyScalar(0.72)
		const P = (x: number, z: number, lift: number) => new THREE.Vector3(x, terrain.height(x, z) + lift, z)
		for (const { line, site, winter } of this.trenches) {
			const outer = new THREE.Color(winter ? T.snow : T.earth)
			for (let i = 0; i + 1 < line.length; i++) {
				const [ax, az] = line[i]
				const [bx, bz] = line[i + 1]
				const len = Math.hypot(bx - ax, bz - az)
				// Across the leg, toward the front of the site
				let nx = -(bz - az) / len
				let nz = (bx - ax) / len
				if (nx * site.fx + nz * site.fz < 0) {
					nx = -nx
					nz = -nz
				}
				const parts = Math.max(1, Math.round(len / T.part))
				// The points across the trench at a share `f` of the leg: [back foot, back ridge, floor, floor, ridge, foot]
				const across = (f: number) => {
					const x = ax + (bx - ax) * f
					const z = az + (bz - az) * f
					const w = T.width / 2
					const at = (off: number, lift: number) => P(x + nx * off, z + nz * off, lift)
					return [
						at(-(w + T.back[0]), 0.02),
						at(-(w + T.back[0] * 0.45), T.back[1]),
						at(-w, T.lift),
						at(w, T.lift),
						at(w + T.parapet[0] * 0.45, T.parapet[1]),
						at(w + T.parapet[0], 0.02),
					]
				}
				let from = across(0)
				for (let k = 1; k <= parts; k++) {
					const to = across(k / parts)
					const tones = [outer, inner, floor, inner, outer]
					for (let j = 0; j < 5; j++) {
						// Wound so that the face looks up, whichever way the leg runs across the site
						const flip = (bx - ax) * nz - (bz - az) * nx > 0
						if (flip) this.quad(from[j], from[j + 1], to[j + 1], to[j], tones[j])
						else this.quad(from[j + 1], from[j], to[j], to[j + 1], tones[j])
					}
					from = to
				}
			}
		}
		if (!this.pos.length) return
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
		geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
		geo.computeVertexNormals()
		const mat = new THREE.MeshStandardMaterial({
			vertexColors: true,
			roughness: 1,
			flatShading: true,
			side: THREE.DoubleSide,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -2,
		})
		const mesh = new THREE.Mesh(geo, mat)
		mesh.name = 'trenches'
		mesh.receiveShadow = true
		this.group.add(mesh)
	}

	private instance(kind: Kind, geo: THREE.BufferGeometry, mat: THREE.Material) {
		const list = this.items.filter((it) => it.kind === kind)
		const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length))
		mesh.count = list.length
		mesh.castShadow = mesh.receiveShadow = true
		this.meshes[kind] = mesh
		for (const it of list) this.write(it)
		mesh.computeBoundingSphere()
		this.group.add(mesh)
	}

	private write(it: Item) {
		const mesh = this.meshes[it.kind]
		const y = this.map.terrain.height(it.x, it.z) - 0.04
		this.tmp.compose(
			this.v.set(it.x, y, it.z),
			this.q.setFromAxisAngle(AXIS_Y, it.rot),
			this.sc.set(1, it.down ? F[it.kind].flat : 1, 1),
		)
		mesh.setMatrixAt(it.slot, this.tmp)
		mesh.instanceMatrix.needsUpdate = true
	}

	/** Per frame: what a hull has driven onto lies flat from then on. */
	update(tanks: readonly Tank[]) {
		for (const t of tanks) {
			if (!t.alive || Math.abs(t.speed) < 0.3) continue
			for (const it of this.grid.near(t.pos.x, t.pos.z, 8, this.near)) {
				if (it.down || !t.hullBox.contains(it.x, it.z, it.r + F.crush)) continue
				it.down = true
				this.write(it)
			}
		}
	}

	dispose() {
		this.group.traverse((o) => {
			const m = o as THREE.Mesh
			if (!m.isMesh) return
			m.geometry.dispose()
			;(m.material as THREE.Material).dispose()
			if (m instanceof THREE.InstancedMesh) m.dispose()
		})
	}
}
