import * as THREE from 'three'
import { ENVIRONMENT, TRACK_MARKS } from '@game/config'
import { TRACK_W } from '@game/tank/model/builder'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'

const {
	segments,
	step,
	jump,
	life,
	fade,
	lift,
	widen,
	pitch,
	bars,
	far,
	biome: BIOME,
	season: SEASON,
	snow,
} = TRACK_MARKS

/** Never drawn: the birth time of a piece that is not in use. */
const UNBORN = -1e9

const VERTEX = /* glsl */ `
attribute vec4 aMark; // across the ribbon (0–1), along it (tread bars), the time it was laid, how deep
uniform float uTime;
uniform vec2 uLife; // s: the fade's start and end
uniform vec2 uFar; // m
#ifdef USE_FOG
uniform float fogNear;
uniform float fogFar;
#endif
varying vec2 vUv;
varying float vDeep;
void main() {
	vec4 mv = modelViewMatrix * vec4( position, 1.0 );
	float dist = length( mv.xyz );
	float deep = aMark.w * ( 1.0 - smoothstep( uLife.x, uLife.y, uTime - aMark.z ) );
	// A piece laid «later than now» is the map before's, not yet written over
	deep *= step( aMark.z, uTime );
	deep *= 1.0 - smoothstep( uFar.x, uFar.y, dist );
	#ifdef USE_FOG
	// …and into the haze as the ground does (ENVIRONMENT.hazeCurve)
	float haze = smoothstep( fogNear, fogFar, dist );
	deep *= 1.0 - mix( haze, 1.0 - ( 1.0 - haze ) * ( 1.0 - haze ), ${ENVIRONMENT.hazeCurve.toFixed(3)} );
	#endif
	vUv = aMark.xy;
	vDeep = deep;
	// A piece that shows nothing is thrown out before it is drawn
	gl_Position = deep > 0.002 ? projectionMatrix * mv : vec4( 2.0, 2.0, 2.0, 1.0 );
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uBars;
varying vec2 vUv;
varying float vDeep;
void main() {
	float edge = smoothstep( 0.0, 0.2, vUv.x ) * smoothstep( 1.0, 0.8, vUv.x );
	float bar = smoothstep( 0.3, 0.55, abs( fract( vUv.y ) - 0.5 ) * 2.0 );
	gl_FragColor = vec4( uColor, vDeep * uOpacity * edge * ( 1.0 - uBars * bar ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}
`

/** Where one track's ribbon ends: the next piece starts from this edge. */
interface TrackEnd {
	on: boolean
	cx: number
	cz: number
	lx: number
	ly: number
	lz: number
	rx: number
	ry: number
	rz: number
	along: number
	deep: number
}

const newEnd = (): TrackEnd => ({
	on: false,
	cx: 0,
	cz: 0,
	lx: 0,
	ly: 0,
	lz: 0,
	rx: 0,
	ry: 0,
	rz: 0,
	along: 0,
	deep: 0,
})

/**
 * The marks the vehicles' tracks leave on the ground: a ribbon behind each track, laid piece by piece as it runs.
 * Every piece of every vehicle is in one mesh (one draw call); a piece knows when it was laid and the shader fades
 * it out, so nothing is touched after it is written, and the oldest piece gives its place to a new one.
 */
export class TrackMarks {
	readonly mesh: THREE.Mesh
	private readonly pos = new Float32Array(segments * 12)
	private readonly mark = new Float32Array(segments * 16)
	private readonly posAttr = new THREE.BufferAttribute(this.pos, 3)
	private readonly markAttr = new THREE.BufferAttribute(this.mark, 4)
	private readonly mat: THREE.ShaderMaterial
	private ends = new WeakMap<Tank, [TrackEnd, TrackEnd]>()
	private head = 0
	private time = 0
	/** Pieces written this frame, to upload only them. */
	private from = 0
	private written = 0
	private snowy = false

	constructor() {
		const geo = new THREE.BufferGeometry()
		const index = new Uint32Array(segments * 6)
		for (let i = 0; i < segments; i++)
			index.set(
				[0, 1, 2, 2, 1, 3].map((v) => i * 4 + v),
				i * 6,
			)
		this.posAttr.setUsage(THREE.DynamicDrawUsage)
		this.markAttr.setUsage(THREE.DynamicDrawUsage)
		geo.setAttribute('position', this.posAttr)
		geo.setAttribute('aMark', this.markAttr)
		geo.setIndex(new THREE.BufferAttribute(index, 1))
		this.mat = new THREE.ShaderMaterial({
			uniforms: {
				...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
				uTime: { value: 0 },
				uLife: { value: new THREE.Vector2(life - fade, life) },
				uFar: { value: new THREE.Vector2(far[0], far[1]) },
				uColor: { value: new THREE.Color() },
				uOpacity: { value: 0 },
				uBars: { value: bars },
			},
			vertexShader: VERTEX,
			fragmentShader: FRAGMENT,
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			fog: true,
			polygonOffset: true,
			polygonOffsetFactor: -3,
			polygonOffsetUnits: -3,
		})
		this.mesh = new THREE.Mesh(geo, this.mat)
		this.mesh.frustumCulled = false
		// Under the smoke, the dust and the water, whatever the order of their distances
		this.mesh.renderOrder = -1
		this.clear()
	}

	/** A new map: its season's colour, and no marks. */
	setMap(terrain: Terrain) {
		const look = SEASON[terrain.season] ?? SEASON.summer
		;(this.mat.uniforms.uColor.value as THREE.Color).set(look.color)
		this.mat.uniforms.uOpacity.value = look.opacity
		this.snowy = terrain.season === 'winter'
		this.clear()
	}

	/** How deep the ground at (x, z) takes a mark; 0 on stone, a road, a bridge and in the water. */
	private depth(terrain: Terrain, x: number, z: number): number {
		const k = BIOME[terrain.biome(x, z)] ?? 0
		if (k <= 0 || terrain.waterDepth(x, z) > 0) return 0
		return this.snowy ? Math.max(k, snow) : k
	}

	/** Lay what the tracks of the vehicles in sight have run since the last frame. */
	update(dt: number, tanks: readonly Tank[], terrain: Terrain) {
		this.time += dt
		this.mat.uniforms.uTime.value = this.time
		this.written = 0
		for (const t of tanks) {
			let pair = this.ends.get(t)
			if (!t.alive || !t.view.group.visible) {
				// Out of sight it leaves nothing: a ribbon would show where an unseen enemy went
				if (pair) pair[0].on = pair[1].on = false
				continue
			}
			if (!pair) this.ends.set(t, (pair = [newEnd(), newEnd()]))
			const run = t.def.shape.running
			const w = run.kind === 'truck' ? 0.3 : (run.trackW ?? TRACK_W)
			const out = t.def.shape.hullW / 2 - w / 2
			const half = (w * widen) / 2
			for (let i = 0; i < 2; i++) {
				const side = i ? 1 : -1
				// To the vehicle's side: (fz, −fx)
				this.lay(
					pair[i],
					t.pos.x + t.fz * side * out,
					t.pos.z - t.fx * side * out,
					t.fz * half,
					-t.fx * half,
					terrain,
				)
			}
		}
		this.upload()
	}

	/** One track, its middle at (cx, cz) and (sx, sz) from there to its edge: a piece from where its ribbon ended. */
	private lay(e: TrackEnd, cx: number, cz: number, sx: number, sz: number, terrain: Terrain) {
		const d = e.on ? Math.hypot(cx - e.cx, cz - e.cz) : 0
		if (e.on && d < step) return
		const deep = this.depth(terrain, cx, cz)
		const lx = cx - sx
		const lz = cz - sz
		const rx = cx + sx
		const rz = cz + sz
		const ly = terrain.height(lx, lz) + lift
		const ry = terrain.height(rx, rz) + lift
		const along = e.along + d / pitch
		if (e.on && d < jump && (deep > 0 || e.deep > 0)) {
			const s = this.head
			this.head = (s + 1) % segments
			if (!this.written++) this.from = s
			this.pos.set([e.lx, e.ly, e.lz, e.rx, e.ry, e.rz, lx, ly, lz, rx, ry, rz], s * 12)
			const now = this.time
			this.mark.set(
				[0, e.along, now, e.deep, 1, e.along, now, e.deep, 0, along, now, deep, 1, along, now, deep],
				s * 16,
			)
		}
		e.on = true
		e.cx = cx
		e.cz = cz
		e.lx = lx
		e.ly = ly
		e.lz = lz
		e.rx = rx
		e.ry = ry
		e.rz = rz
		// Kept small: only the place within one bar's print matters
		e.along = along % 1024
		e.deep = deep
	}

	/** Send the pieces written this frame (all of the buffers when they ran over the end and began again). */
	private upload() {
		if (!this.written) return
		const wrapped = this.from + this.written > segments
		for (const [a, size] of [
			[this.posAttr, 12],
			[this.markAttr, 16],
		] as const) {
			a.clearUpdateRanges()
			if (!wrapped) a.addUpdateRange(this.from * size, this.written * size)
			a.needsUpdate = true
		}
	}

	clear() {
		this.pos.fill(0)
		for (let i = 2; i < this.mark.length; i += 4) this.mark[i] = UNBORN
		for (const a of [this.posAttr, this.markAttr]) {
			a.clearUpdateRanges()
			a.needsUpdate = true
		}
		this.ends = new WeakMap()
		this.head = 0
		this.time = 0
	}
}
