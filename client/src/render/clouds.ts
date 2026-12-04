import * as THREE from 'three'
import { CLOUDS, CLOUD_LOOK, type Weather } from '@game/config'
import { Puffs } from './puffs'

const { noiseSize, octaves } = CLOUDS

/** Tileable fractal noise, drawn once: the sky shader only reads it, so a cloud pixel costs three texture taps. */
function noiseTexture(): THREE.DataTexture {
	const n = noiseSize
	const data = new Uint8Array(n * n)
	const hash = (x: number, y: number, o: number) => {
		const s = Math.sin(x * 127.1 + y * 311.7 + o * 74.7) * 43758.5453
		return s - Math.floor(s)
	}
	const smooth = (t: number) => t * t * (3 - 2 * t)
	for (let y = 0; y < n; y++) {
		for (let x = 0; x < n; x++) {
			let v = 0
			let amp = 0.5
			let total = 0
			for (let o = 0, cells = 4; o < octaves; o++, cells *= 2, amp *= 0.5) {
				const fx = (x / n) * cells
				const fy = (y / n) * cells
				const x0 = Math.floor(fx)
				const y0 = Math.floor(fy)
				const tx = smooth(fx - x0)
				const ty = smooth(fy - y0)
				// The lattice wraps at the texture edge, so the picture repeats without a seam
				const at = (ix: number, iy: number) => hash(ix % cells, iy % cells, o)
				const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx
				const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx
				v += (top + (bottom - top) * ty) * amp
				total += amp
			}
			data[y * n + x] = Math.round((v / total) * 255)
		}
	}
	const tex = new THREE.DataTexture(data, n, n, THREE.RedFormat)
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping
	tex.magFilter = THREE.LinearFilter
	tex.minFilter = THREE.LinearMipmapLinearFilter
	tex.generateMipmaps = true
	tex.needsUpdate = true
	return tex
}

const VERTEX = /* glsl */ `
varying vec3 vDir;

void main() {
	vDir = position;
	// The camera's turn only (the sky is infinitely far), at the far plane: the depth test leaves the sky's pixels alone
	vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
	gl_Position = p.xyww;
}
`

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSky;
uniform vec3 uLight;
uniform vec3 uShade;
uniform vec2 uSun;
uniform vec2 uDrift;
uniform float uCover;
uniform float uSoft;
uniform float uScale;
uniform float uHeight;
uniform float uHorizon;
varying vec3 vDir;

void main() {
	vec3 d = normalize(vDir);
	vec3 col = uSky;
	if (d.y > 0.0) {
		// A flat layer overhead: the further toward the horizon, the further away and the smaller its clouds
		vec2 uv = (d.xz / (d.y + 0.08) + cameraPosition.xz / uHeight) * uScale;
		float big = texture2D(uNoise, uv + uDrift).r;
		float fine = texture2D(uNoise, uv * 3.1 + uDrift * 1.7).r;
		float n = big * 0.72 + fine * 0.28;
		float a = smoothstep(1.0 - uCover, 1.0 - uCover + uSoft, n);
		// Thinner toward the sun than here: this edge of the cloud is lit; the thick middle stays in shade
		float sunward = texture2D(uNoise, uv + uDrift + uSun * 0.035).r;
		float lit = clamp(0.62 + (big - sunward) * 5.0 - a * 0.3, 0.0, 1.0);
		a *= smoothstep(0.0, uHorizon, d.y);
		col = mix(col, mix(uShade, uLight, lit), a);
	}
	gl_FragColor = vec4(col, 1.0);
	#include <colorspace_fragment>
}
`

/**
 * The cloud layer: a box round the camera, drawn after the scenery and only where nothing covers the sky. Weathers
 * without an entry in `CLOUD_LOOK` have a plain sky and no dome at all.
 */
export class Clouds {
	readonly mesh: THREE.Mesh
	readonly puffs = new Puffs()
	private readonly mat: THREE.ShaderMaterial
	private readonly wind = new THREE.Vector2()

	constructor() {
		this.mat = new THREE.ShaderMaterial({
			vertexShader: VERTEX,
			fragmentShader: FRAGMENT,
			side: THREE.BackSide,
			depthWrite: false,
			fog: false,
			toneMapped: false, // as the plain background behind it: the clear colour is not tone mapped either
			uniforms: {
				uNoise: { value: noiseTexture() },
				uSky: { value: new THREE.Color() },
				uLight: { value: new THREE.Color() },
				uShade: { value: new THREE.Color() },
				uSun: { value: new THREE.Vector2(1, 0) },
				uDrift: { value: new THREE.Vector2() },
				uCover: { value: 0 },
				uSoft: { value: 0.2 },
				uScale: { value: CLOUDS.scale },
				uHeight: { value: CLOUDS.height },
				uHorizon: { value: CLOUDS.horizon },
			},
		})
		this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.mat)
		this.mesh.frustumCulled = false
		this.mesh.renderOrder = 1000 // after every solid thing, so only the open sky is shaded
		this.mesh.visible = false
	}

	/** The clouds of this weather over a sky of colour `sky`, lit from the side of `sunOffset`. */
	setWeather(weather: Weather, sky: THREE.Color, sunOffset: { x: number; z: number }) {
		const look = CLOUD_LOOK[weather]
		this.puffs.setWeather(look, sky)
		// A fair sky has the cartoon heaps instead of the layer
		this.mesh.visible = !!look && !look.puffs
		if (!look || look.puffs) return
		const u = this.mat.uniforms
		;(u.uSky.value as THREE.Color).copy(sky)
		// The cloud colours are given for a neutral sky; the sky's own colour shows through a little
		;(u.uLight.value as THREE.Color).set(look.light).lerp(sky, CLOUDS.skyShare)
		;(u.uShade.value as THREE.Color).set(look.shade).lerp(sky, CLOUDS.skyShare)
		;(u.uSun.value as THREE.Vector2).set(sunOffset.x, sunOffset.z).normalize()
		u.uCover.value = look.cover
		u.uSoft.value = look.soft
		const a = CLOUDS.windBearing
		this.wind.set(Math.cos(a), Math.sin(a)).multiplyScalar((look.speed / CLOUDS.height) * CLOUDS.scale)
	}

	update(dt: number, overhead: boolean) {
		this.puffs.update(dt, overhead)
		if (!this.mesh.visible) return
		const drift = this.mat.uniforms.uDrift.value as THREE.Vector2
		drift.addScaledVector(this.wind, dt)
		// The noise repeats every whole unit: wrapped, the offset stays small and exact however long the battle
		drift.set(drift.x % 1, drift.y % 1)
	}
}
