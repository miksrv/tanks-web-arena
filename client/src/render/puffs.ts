import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CLOUDS, type CloudLook } from '@game/config'
import { mulberry32 } from '@game/core/noise'

const P = CLOUDS.puffs

/**
 * One cartoon cloud a unit wide: a row of faceted balls, the big one in the middle, cut flat underneath. Every face
 * carries how lit it is (`lit`, 1 on top to 0 below), so the weather's two colours are laid on without any light.
 */
function puffGeometry(rnd: () => number): THREE.BufferGeometry {
	const balls: THREE.BufferGeometry[] = []
	const n = 4 + Math.floor(rnd() * 3)
	for (let i = 0; i < n; i++) {
		const k = n === 1 ? 0 : i / (n - 1) - 0.5
		const r = (0.3 - Math.abs(k) * 0.26) * (0.85 + rnd() * 0.3)
		const ball = new THREE.IcosahedronGeometry(r, 1)
		ball.translate(k * 0.8, r * 0.55 + (rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.22)
		balls.push(ball)
	}
	const geo = mergeGeometries(balls)
	for (const b of balls) b.dispose()
	const pos = geo.getAttribute('position')
	for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setY(i, 0)
	geo.computeVertexNormals()
	const normal = geo.getAttribute('normal')
	const lit = new Float32Array(pos.count)
	// A face is flat: its three corners share one value, taken from the face's own tilt
	for (let i = 0; i < pos.count; i += 3) {
		const up = (normal.getY(i) + normal.getY(i + 1) + normal.getY(i + 2)) / 3
		const v = THREE.MathUtils.clamp(0.5 + up * 0.9, 0, 1)
		lit[i] = lit[i + 1] = lit[i + 2] = pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2) < 0.01 ? 0 : v
	}
	geo.setAttribute('lit', new THREE.BufferAttribute(lit, 1))
	geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3))
	return geo
}

interface Puff {
	shape: number
	x: number
	y: number
	z: number
	size: number
	turn: number
}

/** Back in at the other edge of the square the clouds drift across. */
const wrap = (v: number) => ((((v + P.span) % (2 * P.span)) + 2 * P.span) % (2 * P.span)) - P.span

/**
 * Cartoon clouds: a few dozen faceted heaps with flat bottoms drifting high over the map and far round it, each an
 * instance of one of a handful of shapes. They take no light, no fog and no shadow: a few hundred triangles a cloud.
 */
export class Puffs {
	readonly group = new THREE.Group()
	private readonly meshes: THREE.InstancedMesh[] = []
	private readonly puffs: Puff[] = []
	private readonly m = new THREE.Matrix4()
	private readonly q = new THREE.Quaternion()
	private readonly at = new THREE.Vector3()
	private readonly scale = new THREE.Vector3()
	private readonly wind = new THREE.Vector2()
	private shown = 0

	constructor() {
		const rnd = mulberry32(P.seed)
		const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })
		const per = Math.ceil(P.max / P.shapes)
		for (let s = 0; s < P.shapes; s++) {
			const mesh = new THREE.InstancedMesh(puffGeometry(rnd), mat, per)
			mesh.frustumCulled = false
			mesh.castShadow = mesh.receiveShadow = false
			this.meshes.push(mesh)
			this.group.add(mesh)
		}
		for (let i = 0; i < P.max; i++) {
			this.puffs.push({
				shape: i % P.shapes,
				x: (rnd() * 2 - 1) * P.span,
				y: P.height[0] + rnd() * (P.height[1] - P.height[0]),
				z: (rnd() * 2 - 1) * P.span,
				size: P.size[0] + rnd() * (P.size[1] - P.size[0]),
				turn: (rnd() - 0.5) * 0.8,
			})
		}
		this.group.visible = false
	}

	/** The clouds of a weather: how many, in which two colours and how fast; none for a weather without them. */
	setWeather(look: CloudLook | undefined, sky: THREE.Color) {
		this.shown = Math.min(P.max, look?.puffs ?? 0)
		this.group.visible = this.shown > 0
		if (!look || !this.shown) return
		const light = new THREE.Color(look.light)
		const shade = new THREE.Color(look.shade).lerp(sky, CLOUDS.skyShare)
		const c = new THREE.Color()
		for (const mesh of this.meshes) {
			const lit = mesh.geometry.getAttribute('lit')
			const color = mesh.geometry.getAttribute('color')
			for (let i = 0; i < lit.count; i++) {
				c.copy(shade).lerp(light, lit.getX(i))
				color.setXYZ(i, c.r, c.g, c.b)
			}
			color.needsUpdate = true
		}
		const a = CLOUDS.windBearing
		this.wind.set(Math.cos(a), Math.sin(a)).multiplyScalar(look.speed)
		this.place(0)
	}

	private readonly counts = new Array<number>(P.shapes).fill(0)

	/** Per frame: the drift; hidden from the satellite view, which would look down through them. */
	update(dt: number, overhead: boolean) {
		if (!this.shown) return
		this.group.visible = !overhead
		if (!overhead) this.place(dt)
	}

	private place(dt: number) {
		const counts = this.counts.fill(0)
		for (let i = 0; i < this.shown; i++) {
			const p = this.puffs[i]
			p.x = wrap(p.x + this.wind.x * dt)
			p.z = wrap(p.z + this.wind.y * dt)
			this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, p.turn)
			this.m.compose(this.at.set(p.x, p.y, p.z), this.q, this.scale.set(p.size, p.size * P.tall, p.size * P.deep))
			this.meshes[p.shape].setMatrixAt(counts[p.shape]++, this.m)
		}
		this.meshes.forEach((mesh, s) => {
			mesh.count = counts[s]
			mesh.instanceMatrix.needsUpdate = true
		})
	}
}
