import * as THREE from 'three'
import { TITLE_SCENE } from '@game/config'
import { Simplex2D } from '@game/core/noise'
import { grass, woods } from './titleSceneFlora'
import { village } from './titleSceneVillage'

const S = TITLE_SCENE
const G = S.ground

const smooth = (a: number, b: number, v: number) => {
	const k = Math.min(1, Math.max(0, (v - a) / (b - a)))
	return k * k * (3 - 2 * k)
}

/** The field's height at (x, z): the knoll at the origin, the swell of the field, the craters and the hills behind. */
export type Height = (x: number, z: number) => number

/** The river's line: its z at x. */
export function riverZ(x: number): number {
	const r = G.river
	return r.z + r.bend * Math.sin(x / r.wave)
}

/** How much of the hill's height stands at (x, z): 1 on the flat top, falling to 0 at the foot of its slope. */
export function onHill(x: number, z: number): number {
	const h = G.hill
	const d = Math.hypot(x / h.rx, (z - h.z) / h.rz)
	// Metres past the edge of the top, roughly: the ellipse's distance times its depth
	const e = (d - 1) * h.rz * (1 + Math.max(0, d - 1))
	// A sharp edge and a slope that is steep at the top and eases out into the valley: seen over the edge from above
	return e <= 0 ? 1 : (1 - Math.min(1, e / h.slope)) ** 2
}

export function groundHeight(): Height {
	const n = new Simplex2D(S.seed)
	const { hill, rolling, rise, river, valley } = G
	return (x, z) => {
		const k = onHill(x, z)
		const sw = rolling.scale
		const swell =
			rolling.height * (0.65 * n.noise(x / sw, z / sw) + 0.35 * n.noise(x / (sw * 0.35), z / (sw * 0.35)))
		const back = smooth(rise.from, rise.to, -z) * rise.height * (0.6 + 0.4 * n.noise(x / 220, 7.3))
		// The river's bed: down to its depth under the water, its banks sloping up to the valley
		const rd = Math.abs(z - riverZ(x))
		const bed = (1 - smooth(river.half * 0.5, river.half + river.banks, rd)) * (valley + river.depth)
		// The top rolls a little, but not under the vehicle
		const top =
			hill.height + hill.swell * n.noise(x / 9, z / 9) * smooth(hill.pad * 0.5, hill.pad, Math.hypot(x, z))
		// The swell dies down toward the river and never sinks the valley under the water
		const plain = valley + Math.max(0.6 - valley, swell * smooth(river.half, river.half + river.banks + 30, rd))
		let y = top * k + (plain - bed + back) * (1 - k)
		for (const [cx, cz, cr] of S.craters) {
			const d = Math.hypot(x - cx, z - cz) / cr
			if (d > 1.6) continue
			// A bowl, and a lip of thrown-up earth round it
			if (d < 1) y -= 0.32 * cr * (1 - d * d)
			y += 0.09 * cr * Math.max(0, 1 - Math.abs(d - 1.1) / 0.45)
		}
		return y
	}
}

/**
 * The river's water: a sheet at y 0 along the valley, the colour of the evening sky, lighter toward the banks, with the sunset's path across it
 * where the sun would be seen in it from the camera.
 */
function water(): THREE.Mesh {
	const r = G.river
	const width = 2 * (r.bend + r.half + r.banks) + 20
	const geo = new THREE.PlaneGeometry(G.size, width, 240, 12).rotateX(-Math.PI / 2).translate(0, 0, r.z)
	const pos = geo.attributes.position as THREE.BufferAttribute
	const colors = new Float32Array(pos.count * 3)
	const deep = new THREE.Color(G.water.deep)
	const shore = new THREE.Color(G.water.shore)
	const glint = new THREE.Color(G.water.glint)
	const sunX = Math.tan(S.sky.bearing) * -r.z
	const c = new THREE.Color()
	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i)
		const d = Math.abs(pos.getZ(i) - riverZ(x)) / r.half
		c.copy(deep).lerp(shore, smooth(0.4, 1.1, d))
		c.lerp(glint, 0.75 * Math.exp(-(((x - sunX) / G.water.path) ** 2)) * (1 - smooth(0.3, 1, d)))
		c.toArray(colors, i * 3)
	}
	geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
	return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }))
}

const FIELDS = S.fields
const tints = FIELDS.tints.map((t) => new THREE.Color(t))
const road = new THREE.Color(FIELDS.road)
const hash = (a: number, b: number) => {
	const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
	return v - Math.floor(v)
}

/** The field a point of the valley lies in (a grid turned a little, its cells as long as two wide): its tint, or none (a meadow). */
function fieldTint(x: number, z: number): THREE.Color | null {
	const a = 0.3
	const u = (x * Math.cos(a) - z * Math.sin(a)) / (FIELDS.size * 2)
	const v = (x * Math.sin(a) + z * Math.cos(a)) / FIELDS.size
	const cu = Math.floor(u)
	const cv = Math.floor(v)
	const h = hash(cu, cv)
	if (h > 0.8) return null
	return tints[Math.floor(h * 1.25 * tints.length) % tints.length]
}

/** The road along the far bank of the river, before the village's first row. */
export const roadZ = (x: number) => riverZ(x) - 33 + 3 * Math.sin(x / 70)

/** How far (m) a point is from the middle of the street over the bridge: from the near bank up through the village. */
export function streetOff(x: number, z: number): number {
	const r = riverZ(S.bridge.x)
	return z < r + 60 && z > r - 160 ? Math.abs(x - S.bridge.x) : Infinity
}

/** The way the vehicle came across the hilltop: from its rear, then bending away from the camera. */
function trackPath(): THREE.Vector2[] {
	const h = S.camera.heading
	let a = Math.atan2(-Math.sin(h), -Math.cos(h)) // straight back
	const p = new THREE.Vector2(0, 0)
	const path = [p.clone()]
	for (let i = 0; i < 70; i++) {
		// Turns from the vehicle's rear toward the far field and then wanders a little
		const want = Math.PI + 0.25 * Math.sin(i * 0.12)
		a += (want - a) * (i < 4 ? 0 : 0.06)
		p.x += Math.sin(a) * 2
		p.y += Math.cos(a) * 2
		path.push(p.clone())
	}
	return path
}

function distToPath(path: THREE.Vector2[], x: number, z: number): number {
	let best = Infinity
	for (let i = 1; i < path.length; i++) {
		const a = path[i - 1]
		const b = path[i]
		const dx = b.x - a.x
		const dz = b.y - a.y
		const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.y) * dz) / (dx * dx + dz * dz)))
		best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.y - dz * t))
	}
	return best
}

/** The ground: a grid denser near the hill, coloured dry grass, mud in the tracks, scorched round the wrecks. */
function ground(height: Height): THREE.Mesh {
	const n = new Simplex2D(S.seed + 1)
	const half = G.size / 2
	const cells = G.cells
	// Only up to a little behind the camera (`seen.near`): the ground past it is never in the picture. The rows that
	// are left lie where they did on the whole grid
	const rows = Math.ceil((cells * (1 + Math.sqrt(S.seen.near / half))) / 2)
	const near = (2 * rows) / cells - 1
	const geo = new THREE.PlaneGeometry(2, 1 + near, cells, rows).translate(0, (1 - near) / 2, 0).rotateX(-Math.PI / 2)
	const pos = geo.attributes.position as THREE.BufferAttribute
	const colors = new Float32Array(pos.count * 3)
	const grass = G.grass.map((c) => new THREE.Color(c))
	const mud = new THREE.Color(G.mud)
	const scorch = new THREE.Color(G.scorch)
	const path = trackPath()
	const c = new THREE.Color()
	const burnt: [number, number, number][] = [
		...S.wrecks.map((w): [number, number, number] => [w.x, w.z, w.fire ? 9 : 6]),
		...S.village.filter((v) => v[3]).map(([x, z]): [number, number, number] => [x, z, 12]),
		...S.craters.map(([x, z, r]): [number, number, number] => [x, z, r * 1.3]),
	]
	for (let i = 0; i < pos.count; i++) {
		const u = pos.getX(i)
		const v = pos.getZ(i)
		// Square the grid: fine near the hill, coarse at the edge of the world
		const x = Math.sign(u) * u * u * half
		const z = Math.sign(v) * v * v * half
		const y = height(x, z)
		pos.setXYZ(i, x, y, z)
		// Grass in patches of its shades, darker and olive in the hollows
		const k = (n.noise(x / 18, z / 18) * 0.5 + 0.5) * (grass.length - 1)
		const j = Math.min(grass.length - 2, Math.floor(k))
		c.copy(grass[j]).lerp(grass[j + 1], k - j)
		c.multiplyScalar(0.86 + 0.14 * n.noise(x / 4, z / 4) + Math.min(0, y - height(x + 3, z + 3)) * 0.03)
		// Down in the valley: a patchwork of fields, the road along the village and the street over the bridge
		const valley = 1 - onHill(x, z)
		if (valley > 0.5) {
			const f = fieldTint(x, z)
			if (f) c.lerp(f, FIELDS.share * smooth(0.5, 0.9, valley))
			const rd = Math.min(Math.abs(z - roadZ(x)), streetOff(x, z))
			if (rd < 3.2) c.lerp(road, 0.85 * (1 - smooth(2, 3.2, rd)))
		}
		for (const [bx, bz, br] of burnt) {
			const d = Math.hypot(x - bx, z - bz) / br
			if (d < 1.4) c.lerp(scorch, (1 - smooth(0.5, 1.4, d)) * (0.55 + 0.25 * n.noise(x / 2, z / 2)))
		}
		if (Math.abs(x) < 120 && z < 8 && z > -150) {
			const d = distToPath(path, x, z)
			const rut = Math.abs(d - G.tracks.gauge)
			if (rut < G.tracks.width) c.lerp(mud, 0.75 * (1 - rut / G.tracks.width))
			else if (d < G.tracks.gauge) c.lerp(mud, 0.25)
		}
		c.toArray(colors, i * 3)
	}
	geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
	geo.computeVertexNormals()
	const mesh = new THREE.Mesh(
		geo,
		new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
	)
	mesh.receiveShadow = true
	return mesh
}

/** Rows of jagged peaks round the far side of the field, each fading from its colour at the top into the haze. */
function mountains(): THREE.Mesh {
	const haze = new THREE.Color(S.sky.haze)
	const pos: number[] = []
	const col: number[] = []
	const top = new THREE.Color()
	const steps = Math.round(180 * S.seen.angle)
	for (const m of S.mountains) {
		const n = new Simplex2D(m.seed)
		top.set(m.color)
		const ridge = (a: number) => {
			let h = 0
			let w = 0.55
			let f = 2.2
			for (let o = 0; o < 4; o++) {
				h += w * (1 - Math.abs(n.noise(a * f, o * 3.7))) ** 2
				w *= 0.5
				f *= 2.3
			}
			return m.height * (0.25 + h)
		}
		let prev: number[] | null = null
		for (let i = 0; i <= steps; i++) {
			// Round the back of the field, from far left to far right of the camera's view
			const a = S.seen.angle * ((2 * i) / steps - 1)
			const x = Math.sin(a) * m.distance
			const z = -Math.cos(a) * m.distance
			const cur = [x, ridge(a), z]
			if (prev) {
				const [px, ph, pz] = prev
				const [cx, ch, cz] = cur
				const foot = -120
				// Two triangles: the peak's colour on the ridge, the haze at the foot
				pos.push(px, foot, pz, cx, foot, cz, px, ph, pz, px, ph, pz, cx, foot, cz, cx, ch, cz)
				for (const isTop of [0, 0, 1, 1, 0, 1]) (isTop ? top : haze).toArray(col, col.length)
			}
			prev = cur
		}
	}
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
	const mesh = new THREE.Mesh(
		geo,
		new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }),
	)
	mesh.frustumCulled = false
	return mesh
}

/** The sun's direction from the camera. */
export function sunDirection(out = new THREE.Vector3()): THREE.Vector3 {
	const { bearing, elevation } = S.sky
	return out.set(
		Math.sin(bearing) * Math.cos(elevation),
		Math.sin(elevation),
		-Math.cos(bearing) * Math.cos(elevation),
	)
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
	vDir = position;
	vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	gl_Position = p.xyww;
}`

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 zenith, middle, horizon, sunColor, glow, clouds, sunDir;
uniform float cover;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
	float v = 0.0, w = 0.5;
	for (int i = 0; i < 5; i++) { v += w * noise(p); p *= 2.1; w *= 0.5; }
	return v;
}
void main() {
	vec3 d = normalize(vDir);
	float e = max(d.y, 0.0);
	vec3 c = mix(horizon, middle, smoothstep(0.0, 0.22, e));
	c = mix(c, zenith, smoothstep(0.18, 0.75, e));
	float s = max(dot(d, sunDir), 0.0);
	float low = 1.0 - smoothstep(0.0, 0.45, e);
	c += glow * (pow(s, 6.0) * 0.45 + pow(s, 40.0) * 0.5) * low;
	// Clouds low over the horizon, drawn by the angle they are seen at: ragged banks, heavier higher up, dark with
	// their undersides and thin edges lit by the low sun
	vec2 q = vec2(atan(d.x, -d.z) * 3.0, e * 17.0);
	float at = 0.6 - 0.3 * cover;
	float n = fbm(q + vec2(3.0, 1.0)) + (e - 0.1) * 0.35;
	float under = fbm(q + vec2(3.0, 0.6)) + (e - 0.12) * 0.35;
	float cl = smoothstep(at, at + 0.12, n) * smoothstep(0.015, 0.045, e) * (1.0 - smoothstep(0.5, 0.85, e));
	float rim = clamp((n - under) * 6.0, 0.0, 1.0) * (1.0 - smoothstep(0.1, 0.4, e));
	vec3 lit = mix(clouds, glow * 1.1, min(1.0, rim * 0.8 + pow(s, 3.0) * 0.3 + 1.6 * cl * (1.0 - cl)));
	c = mix(c, lit, cl * 0.92);
	// The sun's disc, half hidden in the haze
	float disc = smoothstep(0.99955, 0.9998, s);
	c = mix(c, sunColor, disc * (1.0 - cl * 0.6));
	gl_FragColor = vec4(c, 1.0);
}`

/** The sky: a sunset gradient, the sun's glow and disc, streaks of cloud. It follows the camera. */
function sky(): THREE.Mesh {
	const k = S.sky
	const mat = new THREE.ShaderMaterial({
		uniforms: {
			zenith: { value: new THREE.Color(k.zenith) },
			middle: { value: new THREE.Color(k.middle) },
			horizon: { value: new THREE.Color(k.horizon) },
			sunColor: { value: new THREE.Color(k.sun) },
			glow: { value: new THREE.Color(k.glow) },
			clouds: { value: new THREE.Color(k.clouds) },
			cover: { value: k.cover },
			sunDir: { value: sunDirection() },
		},
		vertexShader: SKY_VERTEX,
		fragmentShader: SKY_FRAGMENT,
		side: THREE.BackSide,
		depthWrite: false,
		depthTest: false,
		toneMapped: false,
		fog: false,
	})
	const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat)
	mesh.renderOrder = -1
	mesh.frustumCulled = false
	return mesh
}

/** Everything of the scene that never changes, and how to free it. */
export function buildTitleWorld(): {
	group: THREE.Group
	sky: THREE.Mesh
	height: Height
	/** The wind's clock: seconds, set every frame. */
	wind: { value: number }
	dispose: () => void
} {
	const height = groundHeight()
	const group = new THREE.Group()
	const skyMesh = sky()
	const field = grass(height)
	group.add(skyMesh, mountains(), ground(height), water(), woods(height), village(height), field.mesh)
	return {
		group,
		sky: skyMesh,
		height,
		wind: field.time,
		dispose() {
			group.traverse((o) => {
				if (!(o instanceof THREE.Mesh)) return
				const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
				mesh.geometry.dispose()
				mesh.material.dispose()
			})
		},
	}
}
