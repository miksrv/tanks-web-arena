import * as THREE from 'three'
import { STATION } from '@game/config'
import type { Station, Stations } from '@game/match/stations'
import type { Terrain } from '@game/world/terrain'
import { MergedGeometryBuilder, placeEuler, placeY } from '@game/core/geometryBuilder'
import type { Particles } from '../fx/particles'

/**
 * How a destroyed station looks while it is being rebuilt: charred (its colours times `charred`), burning at the
 * `fires` spots of the depot (fire and smoke puffs a second each), with a progress bar above it.
 */
const REBUILD = {
	charred: 0.22,
	fires: [
		[-1.0, 0.9, -0.45],
		[1.3, 0.9, -0.4],
		[0.3, 0.8, -0.9],
	] as const,
	fire: 5,
	smoke: 1.2,
	barY: 2.6,
	bar: [3.2, 0.16] as const,
	px: [64, 4] as const,
	/** The bar: the HUD's panel and its khaki accent (`--hud-bg`, `--khaki` in client/index.html). */
	barBack: 'rgba(20, 24, 29, 0.86)',
	barFill: '#d8c27a',
}

/** The depot's colours: crate wood, shell crates, drums, sandbags. */
const LOOK = {
	wood: '#7a6040',
	crates: ['#616d42', '#55613b'],
	drum: '#56634c',
	rim: '#3a4238',
	bags: '#9a8a64',
}

interface Drawn {
	s: Station
	mesh: THREE.Mesh
	/** Its own material: white, times `REBUILD.charred` while it is being rebuilt. */
	mat: THREE.MeshStandardMaterial
	/** Where it burns while destroyed, in the world. */
	fires: THREE.Vector3[]
	bar: THREE.Sprite
	ctx: CanvasRenderingContext2D
	tex: THREE.CanvasTexture
	/** What is drawn now: rebuilding or not, the bar's whole percent. */
	ghost: boolean
	pct: number
}

/**
 * One field depot (inside `STATION.size`), baked into a single geometry with vertex colours that every station
 * shares: shell crates on a pallet, a wooden crate, fuel drums and a sandbag breastwork.
 */
function depotGeometry(): THREE.BufferGeometry {
	const crate = new THREE.BoxGeometry(0.9, 0.8, 0.9)
	const shellCrate = new THREE.BoxGeometry(1.25, 0.3, 0.42)
	const pallet = new THREE.BoxGeometry(1.5, 0.12, 1.4)
	const drum = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10)
	const rim = new THREE.TorusGeometry(0.31, 0.025, 4, 12).rotateX(Math.PI / 2)
	const bag = new THREE.CapsuleGeometry(0.16, 0.38, 2, 6).rotateZ(Math.PI / 2).scale(1, 0.7, 1)
	const c = {
		wood: new THREE.Color(LOOK.wood),
		crates: LOOK.crates.map((x) => new THREE.Color(x)),
		drum: new THREE.Color(LOOK.drum),
		rim: new THREE.Color(LOOK.rim),
		bags: new THREE.Color(LOOK.bags),
	}
	const b = new MergedGeometryBuilder()
	const add = (shape: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number, r = 0) =>
		b.add(shape, color, placeY(x, y, z, r))
	// Shell crates stacked on a pallet, three, two and one
	add(pallet, c.wood, -1.0, 0.06, -0.45)
	for (let row = 0; row < 3; row++)
		for (let i = 0; i < 3 - row; i++)
			add(shellCrate, c.crates[(row + i) % 2], -1.0, 0.27 + row * 0.3, -0.45 + (i - (2 - row) / 2) * 0.44)
	// A wooden crate and a loose shell crate leaning on it
	add(crate, c.wood, 0.3, 0.4, -0.9, 0.2)
	add(shellCrate, c.crates[1], 0.35, 0.15, -0.1, -0.5)
	// Fuel drums with their rims, one lying on its side
	for (const [x, z] of [
		[1.35, -0.85],
		[1.55, -0.2],
		[1.0, 0.25],
	]) {
		add(drum, c.drum, x, 0.45, z)
		add(rim, c.rim, x, 0.2, z)
		add(rim, c.rim, x, 0.7, z)
	}
	b.add(drum, c.drum, placeEuler(1.25, 0.3, 0.95, 0, 0.4, Math.PI / 2))
	// A low sandbag breastwork along the front, two rows offset
	for (let i = 0; i < 6; i++) add(bag, c.bags, -1.6 + i * 0.58, 0.11, 1.35, (i % 2) * 0.08 - 0.04)
	for (let i = 0; i < 5; i++) add(bag, c.bags, -1.3 + i * 0.58, 0.3, 1.35, (i % 2) * 0.06)
	for (const g of [crate, shellCrate, pallet, drum, rim, bag]) g.dispose()
	return b.build()
}

/**
 * The supply stations of the battle in the scene: a field depot each (`depotGeometry`), one draw call apiece.
 * Hidden until it is put up; charred and burning, with a progress bar, while it is being rebuilt.
 */
export class StationMarkers {
	private group: THREE.Group | null = null
	private drawn: Drawn[] = []
	private geo: THREE.BufferGeometry | null = null

	constructor(
		private readonly parent: THREE.Object3D,
		private readonly particles: Particles,
	) {}

	show(stations: Stations | null, t: Terrain) {
		this.clear()
		if (!stations) return
		this.group = new THREE.Group()
		this.geo = depotGeometry()
		for (const s of stations.list) {
			const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })
			const mesh = new THREE.Mesh(this.geo, mat)
			mesh.castShadow = true
			mesh.position.set(s.x, t.height(s.x, s.z), s.z)
			mesh.rotation.y = Math.atan2(s.x, s.z)
			const canvas = document.createElement('canvas')
			;[canvas.width, canvas.height] = REBUILD.px
			const ctx = canvas.getContext('2d')
			if (!ctx) throw new Error('2D canvas is not available')
			const tex = new THREE.CanvasTexture(canvas)
			const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }))
			bar.scale.set(REBUILD.bar[0], REBUILD.bar[1], 1)
			bar.position.set(s.x, mesh.position.y + REBUILD.barY, s.z)
			bar.renderOrder = 10
			this.group.add(mesh, bar)
			mesh.updateMatrixWorld()
			const fires = REBUILD.fires.map(([x, y, z]) => mesh.localToWorld(new THREE.Vector3(x, y, z)))
			this.drawn.push({ s, mesh, mat, fires, bar, ctx, tex, ghost: false, pct: -1 })
		}
		this.parent.add(this.group)
		this.update(0)
	}

	/** Shown once put up; while rebuilt, charred and burning, with the share of the rebuilding done above it. */
	update(dt: number) {
		for (const d of this.drawn) {
			const { s } = d
			d.mesh.visible = s.up
			const ghost = s.up && s.rebuild > 0
			if (ghost !== d.ghost) {
				d.ghost = ghost
				d.mat.color.setScalar(ghost ? REBUILD.charred : 1)
			}
			d.bar.visible = ghost
			if (!ghost) continue
			for (const f of d.fires) {
				if (Math.random() < REBUILD.fire * dt) this.particles.fire(f.x, f.y, f.z)
				if (Math.random() < REBUILD.smoke * dt) this.particles.smoke(f.x, f.y + 1, f.z, 1.2)
			}
			const pct = Math.floor((1 - s.rebuild / STATION.rebuild) * 100)
			if (pct === d.pct) continue
			d.pct = pct
			const [w, h] = REBUILD.px
			d.ctx.clearRect(0, 0, w, h)
			d.ctx.fillStyle = REBUILD.barBack
			d.ctx.fillRect(0, 0, w, h)
			d.ctx.fillStyle = REBUILD.barFill
			d.ctx.fillRect(1, 1, ((w - 2) * pct) / 100, h - 2)
			d.tex.needsUpdate = true
		}
	}

	clear() {
		if (!this.group) return
		this.parent.remove(this.group)
		this.geo?.dispose()
		this.geo = null
		for (const d of this.drawn) {
			d.mat.dispose()
			d.tex.dispose()
			d.bar.material.dispose()
		}
		this.group = null
		this.drawn = []
	}
}
