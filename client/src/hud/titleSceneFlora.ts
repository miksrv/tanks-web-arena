import * as THREE from 'three'
import { TITLE_SCENE, type TreeSpecies } from '@game/config'
import { graphics } from '../settings'
import { mulberry32 } from '@game/core/noise'
import { crownColor, crownGeometry, SPECIES } from '@game/world/props/species'
import { onHill, riverZ, roadZ, streetOff, type Height } from './titleSceneBuild'

// The woods and the grass of the main screen's scene (`titleSceneBuild.ts`)

const S = TITLE_SCENE
const G = S.ground

const LEAFY: TreeSpecies[] = ['birch', 'birch', 'oak', 'linden', 'alder', 'poplar', 'larch']
const DARK: TreeSpecies[] = ['pine', 'spruce']

/** The woods: instanced trunks and one crown mesh per species; some trees dead and charred. */
export function woods(height: Height): THREE.Group {
	const rnd = mulberry32(S.seed + 5)
	interface Tree {
		x: number
		z: number
		s: number
		sp: TreeSpecies
		dead: boolean
	}
	const trees: Tree[] = []
	const clear = (x: number, z: number, bank = 14) =>
		onHill(x, z) > 0.05 ||
		Math.abs(z - riverZ(x)) < G.river.half + bank ||
		Math.abs(z - roadZ(x)) < 5 ||
		streetOff(x, z) < 6 ||
		Math.hypot(x - S.villageLook.church.x, z - S.villageLook.church.z) < 24 ||
		// Trees stand among the houses, not on them
		S.village.some(([vx, vz]) => Math.hypot(x - vx, z - vz) < 10) ||
		S.wrecks.some((w) => Math.hypot(x - w.x, z - w.z) < 10)
	const plant = (x: number, z: number, bank?: number) => {
		if (clear(x, z, bank)) return
		const sp = rnd() < 0.25 ? DARK[Math.floor(rnd() * DARK.length)] : LEAFY[Math.floor(rnd() * LEAFY.length)]
		const [s0, s1] = S.trees.scale
		trees.push({ x, z, s: s0 + rnd() * (s1 - s0), sp, dead: !SPECIES[sp].conifer && rnd() < S.trees.deadShare })
	}
	// Groves on the valley floor, thinner toward their edges
	const g = S.groves
	for (let k = 0; k < g.n; k++) {
		const gx = g.x[0] + rnd() * (g.x[1] - g.x[0])
		const gz = g.z[0] + rnd() * (g.z[1] - g.z[0])
		const r = g.radius[0] + rnd() * (g.radius[1] - g.radius[0])
		const n = Math.round(Math.PI * r * r * g.density)
		for (let i = 0; i < n; i++) {
			const a = rnd() * Math.PI * 2
			const d = r * Math.sqrt(rnd())
			plant(gx + Math.cos(a) * d * 1.4, gz + Math.sin(a) * d * 0.8)
		}
	}
	const vt = S.villageTrees
	for (let i = 0; i < vt.n; i++) plant(vt.x[0] + rnd() * (vt.x[1] - vt.x[0]), vt.z[0] + rnd() * (vt.z[1] - vt.z[0]))
	// A few along the far bank, between the water and the village; none in front of the church
	const bt = S.bankTrees
	for (let i = 0; i < bt.n; i++) {
		const x = bt.x[0] + rnd() * (bt.x[1] - bt.x[0])
		const off = bt.off[0] + rnd() * (bt.off[1] - bt.off[0])
		if (Math.abs(x - S.villageLook.church.x) < bt.church) continue
		plant(x, riverZ(x) - G.river.half - off, bt.off[0] - 1)
	}
	for (const w of S.woods) {
		for (let i = 0; i < w.n; i++) {
			plant(w.x[0] + rnd() * (w.x[1] - w.x[0]), w.z[0] + rnd() * (w.z[1] - w.z[0]))
		}
	}
	const group = new THREE.Group()
	const bark = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 })
	const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true, vertexColors: true })
	const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 5, 6, 1, true).translate(0, 2.5, 0)
	const m = new THREE.Matrix4()
	const q = new THREE.Quaternion()
	const v = new THREE.Vector3()
	const sc = new THREE.Vector3()
	const col = new THREE.Color()
	const trunks = new THREE.InstancedMesh(trunkGeo, bark, trees.length)
	trees.forEach((t, i) => {
		q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 6.28)
		const [girth, tall] = SPECIES[t.sp].trunk
		trunks.setMatrixAt(
			i,
			m.compose(v.set(t.x, height(t.x, t.z) - 0.2, t.z), q, sc.set(t.s * girth, t.s * tall, t.s * girth)),
		)
		trunks.setColorAt(i, t.dead ? col.set('#2a2420') : col.set(SPECIES[t.sp].bark))
	})
	group.add(trunks)
	const kinds = new Map<string, Tree[]>()
	for (const t of trees) {
		const key = `${t.sp}:${t.dead ? 1 : 0}`
		kinds.set(key, [...(kinds.get(key) ?? []), t])
	}
	for (const [key, list] of kinds) {
		const dead = key.endsWith(':1')
		const sp = list[0].sp
		const crowns = new THREE.InstancedMesh(crownGeometry(sp, 'autumn', dead), crownMat, list.length)
		list.forEach((t, i) => {
			q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (t.x * 13.1 + t.z * 7.7) % 6.28)
			crowns.setMatrixAt(i, m.compose(v.set(t.x, height(t.x, t.z) - 0.2, t.z), q, sc.setScalar(t.s)))
			crowns.setColorAt(i, dead ? col.set('#3a302a') : crownColor(sp, 'autumn', rnd, col))
		})
		group.add(crowns)
	}
	for (const child of group.children) child.castShadow = child.receiveShadow = true
	return group
}

/** One tuft: seven blades leaning out of a root; vertex colour 0 at the root, 1 at the tip (the shader blends). */
function tuftGeometry(rnd: () => number): THREE.BufferGeometry {
	const pos: number[] = []
	const tip: number[] = []
	for (let b = 0; b < 7; b++) {
		const a = (b / 7) * Math.PI * 2 + rnd() * 0.8
		const r = 0.12 * Math.sqrt(rnd())
		const x = Math.cos(a) * r
		const z = Math.sin(a) * r
		const face = rnd() * Math.PI
		const dx = Math.cos(face) * 0.035
		const dz = Math.sin(face) * 0.035
		const h = 0.6 + rnd() * 0.4
		const lean = (0.15 + rnd() * 0.3) * h
		pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.cos(a) * lean, h, z + Math.sin(a) * lean)
		tip.push(0, 0, 1)
	}
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1))
	geo.computeVertexNormals()
	return geo
}

/**
 * Dry grass round the knoll, thicker near it, none under the vehicles. One instanced mesh; the tips sway in the wind
 * by `time` (seconds, set every frame), darker at the root.
 */
export function grass(height: Height): { mesh: THREE.InstancedMesh; time: { value: number } } {
	const g = S.grass
	const rnd = mulberry32(S.seed + 13)
	const time = { value: 0 }
	const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
	mat.onBeforeCompile = (shader) => {
		shader.uniforms.uTime = time
		shader.uniforms.uRoot = { value: new THREE.Color(g.root) }
		shader.vertexShader = shader.vertexShader
			.replace(
				'#include <common>',
				`#include <common>
attribute float tip;
uniform float uTime;
varying float vTip;`,
			)
			.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
vTip = tip;
vec4 rootW = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
float wave = sin(uTime * 1.7 + rootW.x * 0.35 + rootW.z * 0.2) + 0.4 * sin(uTime * 3.1 + rootW.x * 0.9);
transformed.xz += tip * ${g.sway.toFixed(3)} * wave * vec2(0.8, -0.3);`,
			)
		shader.fragmentShader = shader.fragmentShader
			.replace(
				'#include <common>',
				`#include <common>
uniform vec3 uRoot;
varying float vTip;`,
			)
			.replace(
				'#include <color_fragment>',
				`#include <color_fragment>
diffuseColor.rgb = mix(uRoot, diffuseColor.rgb, smoothstep(0.0, 0.8, vTip));`,
			)
	}
	const mesh = new THREE.InstancedMesh(tuftGeometry(rnd), mat, g.tufts)
	const tips = g.tips.map((c) => new THREE.Color(c))
	const m = new THREE.Matrix4()
	const q = new THREE.Quaternion()
	const v = new THREE.Vector3()
	const sc = new THREE.Vector3()
	const col = new THREE.Color()
	const bare = (x: number, z: number) =>
		Math.hypot(x, z) < 1.2 ||
		Math.hypot(x - S.depot.x, z - S.depot.z) < 2.2 ||
		Math.abs(z - riverZ(x)) < G.river.half + 1 ||
		S.wrecks.some((w) => Math.hypot(x - w.x, z - w.z) < 4) ||
		S.craters.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr)
	// Tufts out of the camera's view are left out, but drawn from the random stream all the same: the ones in it stay
	// where they were. `n` counts every tuft, `shown` those made
	const seen = (x: number, z: number) =>
		z < S.seen.near && Math.abs(x) < S.seen.spread * (S.camera.maxDistance - z) + 2
	let n = 0
	let shown = 0
	for (let i = 0; i < g.tufts * 3 && n < g.tufts; i++) {
		// Denser near the knoll: the distance squared
		const r = g.radius * rnd() ** 1.6
		const a = rnd() * Math.PI * 2
		const x = Math.cos(a) * r
		const z = Math.sin(a) * r
		if (bare(x, z)) continue
		const h = g.height[0] + rnd() * (g.height[1] - g.height[0])
		q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * 6.28)
		const tint = col.copy(tips[Math.floor(rnd() * tips.length)]).multiplyScalar(0.85 + rnd() * 0.3)
		// Broad patches, drier or lusher: no random number is drawn for them, the tufts stay where they were
		const k = g.patch.size
		const patch =
			(Math.sin(x / k + 1.3) * Math.cos((z / k) * 0.8 - 0.7) + 0.5 * Math.sin(((x + z) / k) * 2.1)) / 1.5
		const to = patch > 0 ? g.patch.dry : g.patch.lush
		const w = Math.min(1, Math.abs(patch) * 1.4)
		tint.r *= 1 + (to[0] - 1) * w
		tint.g *= 1 + (to[1] - 1) * w
		tint.b *= 1 + (to[2] - 1) * w
		n++
		if (!seen(x, z)) continue
		mesh.setMatrixAt(shown, m.compose(v.set(x, height(x, z) - 0.03, z), q, sc.set(h * 1.6, h, h * 1.6)))
		mesh.setColorAt(shown, tint)
		shown++
	}
	// Scattered at random: the first ones are as even a field as all of them
	mesh.count = Math.round(shown * graphics.garageGrass)
	mesh.receiveShadow = true
	return { mesh, time }
}
