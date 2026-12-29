import * as THREE from 'three'
import { GRASS, TERRAIN_RES, WORLD_HALF, type FoliageDef } from '@game/config'
import { BIOME_ID, WATER_LEVEL, type Terrain } from '@game/world/terrain'
import { SHADE_GLSL, type shadeUniforms } from './groundShade'

const forward = new THREE.Vector3()

/** One tuft: `def.blades` triangles around its centre, y from 0 (root) to 1 (the tallest tip). */
function tuftGeometry(def: FoliageDef, rnd: () => number): THREE.InstancedBufferGeometry {
	const pos: number[] = []
	for (let b = 0; b < def.blades; b++) {
		const a = (b / def.blades) * Math.PI * 2 + rnd() * 0.8
		const r = def.spread * Math.sqrt(rnd())
		const x = Math.cos(a) * r
		const z = Math.sin(a) * r
		// The blade faces a random way and leans outward, away from the tuft's middle
		const face = rnd() * Math.PI
		const dx = (Math.cos(face) * def.width) / 2
		const dz = (Math.sin(face) * def.width) / 2
		const tip = 0.6 + rnd() * 0.4
		const lean = (def.lean[0] + rnd() * (def.lean[1] - def.lean[0])) * tip
		pos.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + Math.cos(a) * lean, tip, z + Math.sin(a) * lean)
	}
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	// Vertex colours switch the material's colour path on; the shader writes its own (the ground's tint)
	geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3))
	return geo
}

/** A small seeded generator: the same field of tufts on every run (stable screenshots). */
function lcg(seed: number) {
	let s = seed >>> 0
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0
		return s / 4294967296
	}
}

/**
 * A layer of foliage around the camera (grass, or the undergrowth). A fixed set of tufts scattered over a square of
 * side 2 × `def.radius`; the vertex shader moves each one to its copy nearest the camera (the square repeats over the
 * map), stands it on the ground from a height texture, thins it by a texture of how thick it grows there and shrinks
 * it away toward the edge. Nothing is done per tuft on the CPU, so a layer costs one draw call and a few uniforms a
 * frame.
 */
export class Foliage {
	readonly mesh: THREE.Mesh
	private readonly density: number
	/** No more tufts than this are drawn (`lower`). */
	private most = Infinity
	private readonly geo: THREE.InstancedBufferGeometry
	private readonly uniforms
	/** The map in play, if this layer grows anywhere on it (none under snow). */
	private terrain: Terrain | null = null

	constructor(
		private readonly def: FoliageDef,
		seed: number,
		low: boolean,
		shade: ReturnType<typeof shadeUniforms>,
	) {
		this.uniforms = {
			uCenter: { value: new THREE.Vector2() },
			uSize: { value: def.radius * 2 },
			uRadius: { value: def.radius },
			uFade: { value: def.fade },
			uTime: { value: 0 },
			uWorldHalf: { value: WORLD_HALF },
			uRes: { value: TERRAIN_RES },
			uHeights: { value: null as THREE.DataTexture | null },
			uGround: { value: null as THREE.DataTexture | null },
			uHeight: { value: new THREE.Vector2(...def.height) },
			uSink: { value: def.sink },
			uWind: { value: def.wind },
			uShade: { value: new THREE.Vector2(def.root, def.tip) },
			uTint: { value: new THREE.Color(def.tipTint) },
			uTintK: { value: def.tipTintK },
			uVary: { value: def.vary },
		}
		const rnd = lcg(seed)
		this.geo = tuftGeometry(def, rnd)
		const n = def.tufts
		const size = def.radius * 2
		const offsets = new Float32Array(n * 2)
		const rand = new Float32Array(n * 4)
		for (let i = 0; i < n; i++) {
			offsets[i * 2] = rnd() * size
			offsets[i * 2 + 1] = rnd() * size
			rand[i * 4] = rnd() * Math.PI * 2 // turn
			rand[i * 4 + 1] = rnd() // height
			rand[i * 4 + 2] = rnd() // against the ground's thickness: kept when below it
			rand[i * 4 + 3] = rnd() * Math.PI * 2 // the phase of its sway
		}
		this.geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 2))
		this.geo.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 4))
		this.density = low ? def.lowTufts : n
		this.geo.instanceCount = this.density
		const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
		material.onBeforeCompile = (shader) => {
			Object.assign(shader.uniforms, this.uniforms, shade)
			shader.vertexShader = shader.vertexShader
				.replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
				.replace('#include <color_vertex>', `#include <color_vertex>\n${VERTEX_PLACE}`)
				.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = grassNormal;')
				.replace('#include <begin_vertex>', 'vec3 transformed = grassPos;')
			// Both faces of a blade are lit as its front: the flipped normal of the back would turn it black
			shader.fragmentShader = shader.fragmentShader.replace(
				'#include <normal_fragment_begin>',
				THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
			)
		}
		this.mesh = new THREE.Mesh(this.geo, material)
		this.mesh.frustumCulled = false // placed in the shader: the geometry's own bounds mean nothing
		this.mesh.receiveShadow = true
		this.mesh.visible = false
	}

	/** Fewer tufts for the rest of the session (a weak GPU). */
	lower() {
		this.most = this.def.lowTufts
	}

	/** How thick this layer grows at each heightmap point (0–1). */
	private thickness(terrain: Terrain): Float32Array {
		const { biome } = this.def
		if (!biome) return terrain.paint.grass
		const out = new Float32Array(terrain.biomes.length)
		if (terrain.season === 'winter') return out
		for (let k = 0; k < out.length; k++) {
			const wet = terrain.heights[k] < WATER_LEVEL + GRASS.shoreClear
			out[k] = wet ? 0 : (biome[BIOME_ID[terrain.biomes[k]]] ?? 0)
		}
		return out
	}

	/** The map in play: its heights and its ground as textures for the shader. */
	setMap(terrain: Terrain) {
		const grass = this.thickness(terrain)
		this.terrain = grass.some((g) => g > 0) ? terrain : null
		const u = this.uniforms
		u.uHeights.value?.dispose()
		u.uGround.value?.dispose()
		const heights = new THREE.DataTexture(
			terrain.heights,
			TERRAIN_RES,
			TERRAIN_RES,
			THREE.RedFormat,
			THREE.FloatType,
		)
		heights.needsUpdate = true
		const { colors } = terrain.paint
		const ground = new Uint8Array(TERRAIN_RES * TERRAIN_RES * 4)
		for (let k = 0; k < grass.length; k++) {
			for (let c = 0; c < 3; c++) ground[k * 4 + c] = Math.round(Math.min(1, colors[k * 3 + c]) * 255)
			ground[k * 4 + 3] = Math.round(grass[k] * 255)
		}
		const tex = new THREE.DataTexture(ground, TERRAIN_RES, TERRAIN_RES, THREE.RGBAFormat)
		tex.magFilter = tex.minFilter = THREE.LinearFilter
		tex.needsUpdate = true
		u.uHeights.value = heights
		u.uGround.value = tex
		u.uWorldHalf.value = WORLD_HALF
	}

	/** Per frame: the field follows the camera, a little ahead of it (nothing behind the camera is seen). */
	update(time: number, camera: THREE.Camera, detail = 1) {
		const t = this.terrain
		const p = camera.position
		const height = t ? p.y - t.ground(p.x, p.z) : Infinity
		this.mesh.visible = height < GRASS.maxView
		// Random offsets are uniform, so a prefix gives a stable subset as the camera climbs.
		const tufts = this.density * detail * THREE.MathUtils.clamp((1 - height / GRASS.maxView) * 2, 0, 1)
		this.geo.instanceCount = Math.round(Math.min(this.most, tufts))
		if (!this.mesh.visible) return
		camera.getWorldDirection(forward)
		forward
			.setY(0)
			.normalize()
			.multiplyScalar(this.def.radius * 0.45)
		this.uniforms.uCenter.value.set(p.x + forward.x, p.z + forward.z)
		this.uniforms.uTime.value = time
	}
}

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aOffset;
attribute vec4 aRand;
uniform vec2 uCenter;
uniform float uSize;
uniform float uRadius;
uniform float uFade;
uniform float uTime;
uniform float uWorldHalf;
uniform float uRes;
uniform highp sampler2D uHeights;
uniform sampler2D uGround;
uniform vec2 uHeight;
uniform float uSink;
uniform float uWind;
uniform vec2 uShade;
uniform vec3 uTint;
uniform float uTintK;
uniform float uVary;
${SHADE_GLSL}

// The ground height at p: the same bilinear sum as Terrain.ground()
float grassGround( vec2 p ) {
	float n = uRes - 1.0;
	vec2 f = clamp( ( p + uWorldHalf ) / ( 2.0 * uWorldHalf ) * n, 0.0, n - 0.001 );
	ivec2 i = ivec2( floor( f ) );
	vec2 t = f - vec2( i );
	float a = texelFetch( uHeights, i, 0 ).r;
	float b = texelFetch( uHeights, i + ivec2( 1, 0 ), 0 ).r;
	float c = texelFetch( uHeights, i + ivec2( 0, 1 ), 0 ).r;
	float d = texelFetch( uHeights, i + ivec2( 1, 1 ), 0 ).r;
	return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
}
`

const VERTEX_PLACE = /* glsl */ `
	// The copy of this tuft nearest the field's centre
	vec2 wp = aOffset + uSize * floor( ( uCenter - aOffset ) / uSize + 0.5 );
	float edge = 1.0 - smoothstep( uRadius * ( 1.0 - uFade ), uRadius, distance( wp, uCenter ) );
	vec2 guv = ( ( wp + uWorldHalf ) / ( 2.0 * uWorldHalf ) * ( uRes - 1.0 ) + 0.5 ) / uRes;
	vec4 ground = texture2D( uGround, guv );
	// Thin ground keeps fewer tufts, and those it keeps are shorter
	float keep = step( aRand.z, ground.a ) * edge;
	float tall = mix( uHeight.x, uHeight.y, aRand.y ) * ( 0.55 + 0.45 * ground.a ) * keep;
	float ca = cos( aRand.x );
	float sa = sin( aRand.x );
	vec3 lp = position;
	vec3 grassPos = vec3( ( lp.x * ca - lp.z * sa ) * keep, lp.y * tall, ( lp.x * sa + lp.z * ca ) * keep );
	// Wind: the tips sway along one direction, in waves rolling across the field
	float gust = sin( uTime * 1.6 + dot( wp, vec2( 0.11, 0.07 ) ) + aRand.w * 0.3 ) + 0.4 * sin( uTime * 3.1 + aRand.w );
	grassPos.xz += vec2( 0.8, 0.6 ) * gust * uWind * lp.y * lp.y * keep;
	grassPos += vec3( wp.x, grassGround( wp ) - uSink, wp.y );
	vec3 grassNormal = vec3( 0.0, 1.0, 0.0 );
	// Dark at the root, light and a little bleached at the tip
	vColor.rgb = ground.rgb * mix( uShade.x, uShade.y, lp.y );
	vColor.rgb = mix( vColor.rgb, uTint * ground.rgb * 1.6, uTintK * lp.y );
	// Each tuft a little lighter or darker, a little yellower or bluer (its height roll serves as the dice)
	float v = fract( aRand.w * 7.31 ) - 0.5;
	float hue = fract( aRand.w * 3.17 ) - 0.5;
	vColor.rgb *= 1.0 + v * uVary;
	vColor.rgb *= vec3( 1.0 + hue * uVary, 1.0, 1.0 - hue * uVary );
	// Under the trees and by the walls, as dark as the ground there
	vColor.rgb *= groundShade( wp ) * groundHue( wp );
`
