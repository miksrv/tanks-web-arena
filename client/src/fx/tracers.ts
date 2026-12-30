import * as THREE from 'three'
import { COMBAT, TRACER } from '@game/config'
import type { Shell } from '@game/combat/shells'
import type { Tank } from '@game/tank/tank'
import { viewport } from '../viewport'

/**
 * A streak between two points, turned to the camera: as wide as it is in the world, but within `aLook.yz` pixels, so
 * a shell is seen at 500 m and does not cover the picture as it leaves the gun. A bolt (`aTime.z` 0) is round at the
 * ends (flying straight away from the eye it is a glowing dot) and fades to its tail; a piece of a trail fades with time.
 */
const VERTEX = /* glsl */ `
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aLook; // width in m, least and most pixels, opacity
attribute vec3 aTime; // when each end was laid, how long it hangs (0: a bolt)
uniform vec2 uRes;
uniform float uTime;
uniform float fogNear;
uniform float fogFar;
varying vec4 vShape; // pixels along, across, the length, half the width
varying vec2 vLook; // opacity, age (0..1; for a bolt the share of the way back to its tail)
varying float vBolt;

const float NEAR = -0.7;

void main() {
	vec3 a = (modelViewMatrix * vec4(aFrom, 1.0)).xyz;
	vec3 b = (modelViewMatrix * vec4(aTo, 1.0)).xyz;
	vBolt = step(aTime.z, 0.0);
	float end = position.x;
	float age = vBolt > 0.5 ? 1.0 - end : (uTime - mix(aTime.x, aTime.y, end)) / aTime.z;
	if ((a.z > NEAR && b.z > NEAR) || (vBolt < 0.5 && uTime - aTime.y > aTime.z)) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		return;
	}
	// The part behind the lens is cut off
	if (a.z > NEAR) a = mix(b, a, (NEAR - b.z) / (a.z - b.z));
	if (b.z > NEAR) b = mix(a, b, (NEAR - a.z) / (b.z - a.z));
	vec4 ca = projectionMatrix * vec4(a, 1.0);
	vec4 cb = projectionMatrix * vec4(b, 1.0);
	vec2 pa = ca.xy / ca.w * 0.5 * uRes;
	vec2 pb = cb.xy / cb.w * 0.5 * uRes;
	float len = distance(pa, pb);
	vec2 dir = len > 0.01 ? (pb - pa) / len : vec2(1.0, 0.0);
	vec3 at = mix(a, b, end);
	float hw = 0.5 * clamp(aLook.x * 0.5 * uRes.y * projectionMatrix[1][1] / -at.z, aLook.y, aLook.z);
	float cap = hw * vBolt;
	vec2 p = mix(pa, pb, end) + dir * (end * 2.0 - 1.0) * cap + vec2(-dir.y, dir.x) * position.y * hw;
	vShape = vec4(mix(-cap, len + cap, end), position.y * hw, len, hw);
	float haze = smoothstep(fogNear, fogFar, -at.z);
	vLook = vec2(aLook.w * (1.0 - 0.6 * haze), clamp(age, 0.0, 1.0));
	// Flat on the screen (w = 1), so the pixels above run evenly along it
	float depth = mix(ca.z / ca.w, cb.z / cb.w, end);
	gl_Position = vec4(p / (0.5 * uRes), depth, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 uHot;
uniform vec3 uWarm;
uniform vec3 uSmoke;
uniform float uCool;
varying vec4 vShape;
varying vec2 vLook;
varying float vBolt;

void main() {
	float over = max(0.0, max(-vShape.x, vShape.x - vShape.z));
	float r = length(vec2(over, vShape.y)) / vShape.w;
	float left = 1.0 - vLook.y;
	float a = vLook.x * smoothstep(1.0, 0.25, r) * left;
	if (a < 0.01) discard;
	float glow = max(vBolt, 1.0 - smoothstep(0.0, uCool, vLook.y));
	vec3 fire = mix(uWarm, uHot, vBolt * smoothstep(0.7, 0.1, r) * left);
	gl_FragColor = vec4(mix(uSmoke, fire, glow), 1.0);
	#include <colorspace_fragment>
	gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - 0.7 * glow));
}
`

const STRIDE = 13

interface Vec {
	x: number
	y: number
	z: number
}
/** Where a streak begins, worked out anew for each one (no garbage a frame). */
const tail: Vec = { x: 0, y: 0, z: 0 }

/** Streaks drawn in one call, each written in place. */
class Streaks {
	readonly mesh: THREE.Mesh
	private readonly geo = new THREE.InstancedBufferGeometry()
	private readonly buf: THREE.InstancedInterleavedBuffer

	constructor(max: number, mat: THREE.Material) {
		this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(max * STRIDE), STRIDE)
		this.buf.setUsage(THREE.DynamicDrawUsage)
		const quad = new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0])
		this.geo.setAttribute('position', new THREE.BufferAttribute(quad, 3))
		this.geo.setIndex([0, 1, 2, 0, 2, 3])
		this.geo.setAttribute('aFrom', new THREE.InterleavedBufferAttribute(this.buf, 3, 0))
		this.geo.setAttribute('aTo', new THREE.InterleavedBufferAttribute(this.buf, 3, 3))
		this.geo.setAttribute('aLook', new THREE.InterleavedBufferAttribute(this.buf, 4, 6))
		this.geo.setAttribute('aTime', new THREE.InterleavedBufferAttribute(this.buf, 3, 10))
		this.mesh = new THREE.Mesh(this.geo, mat)
		this.mesh.frustumCulled = false
		// Over the smoke and the dust: the player follows the shell through the smoke of the shot
		this.mesh.renderOrder = 5
		this.count = 0
	}

	/** Streak `i`: from `a` to `b`, its width in m and in pixels (least, most), and four numbers of its own. */
	set(
		i: number,
		a: Vec,
		b: Vec,
		width: number,
		px0: number,
		px1: number,
		p: number,
		q: number,
		r: number,
		s: number,
	) {
		const m = this.buf.array
		let o = i * STRIDE
		m[o++] = a.x
		m[o++] = a.y
		m[o++] = a.z
		m[o++] = b.x
		m[o++] = b.y
		m[o++] = b.z
		m[o++] = width
		m[o++] = px0
		m[o++] = px1
		m[o++] = p
		m[o++] = q
		m[o++] = r
		m[o] = s
		this.buf.needsUpdate = true
	}

	set count(n: number) {
		this.geo.instanceCount = n
		this.mesh.visible = n > 0
	}
}

/** Shells in flight, drawn (`TRACER`): the bolts, and the trail behind the player's own. */
export class Tracers {
	readonly group = new THREE.Group()
	private readonly res = new THREE.Vector2(1, 1)
	private readonly mat = new THREE.ShaderMaterial({
		uniforms: {
			...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
			uRes: { value: this.res },
			uTime: { value: 0 },
			uHot: { value: new THREE.Color(TRACER.colors.hot) },
			uWarm: { value: new THREE.Color(TRACER.colors.warm) },
			uSmoke: { value: new THREE.Color(TRACER.colors.smoke) },
			uCool: { value: TRACER.cool },
		},
		vertexShader: VERTEX,
		fragmentShader: FRAGMENT,
		transparent: true,
		premultipliedAlpha: true,
		depthWrite: false,
		side: THREE.DoubleSide, // a streak flying left is wound the other way
		fog: true,
	})
	private readonly bolts = new Streaks(COMBAT.maxShells, this.mat)
	private readonly trail = new Streaks(TRACER.trail.pieces, this.mat)
	/** How far each of the player's shells has its trail laid, and when that was. */
	private readonly laid = new Map<Shell, { x: number; y: number; z: number; t: number }>()
	private next = 0
	private filled = 0
	private time = 0

	constructor(private readonly player: () => Tank) {
		this.group.add(this.bolts.mesh, this.trail.mesh)
	}

	/** After the shells have moved. */
	update(dt: number, shells: readonly Shell[]) {
		this.time += dt
		this.mat.uniforms.uTime.value = this.time
		this.res.set(viewport.w, viewport.h)
		const { length, width, px } = TRACER.bolt
		let n = 0
		for (const s of shells) {
			if (s.hidden || n >= COMBAT.maxShells) continue
			this.lay(s)
			const v = Math.hypot(s.vx, s.vy, s.vz) || 1
			const back = Math.min(length, s.dist) / v
			const k = scale(s)
			tail.x = s.x - s.vx * back
			tail.y = s.y - s.vy * back
			tail.z = s.z - s.vz * back
			this.bolts.set(n++, tail, s, width * k, px[0] * k, px[1] * k, 1, 0, 0, 0)
		}
		this.bolts.count = n
	}

	/** A shell struck something: the last of its way (`Shells.onGone`, before this frame's `update`). */
	ended(s: Shell) {
		if (!s.hidden) this.lay(s)
		this.laid.delete(s)
	}

	/** The trail up to where the player's shell is now: from the muzzle, the first time. */
	private lay(s: Shell) {
		if (s.owner !== this.player() || s.dist <= 0) return
		const { width, px, life, rapidLife, pieces, opacity } = TRACER.trail
		const v = Math.hypot(s.vx, s.vy, s.vz) || 1
		const back = s.dist / v
		let from = this.laid.get(s)
		if (!from) {
			from = { x: s.x - s.vx * back, y: s.y - s.vy * back, z: s.z - s.vz * back, t: this.time }
			this.laid.set(s, from)
		}
		const k = scale(s)
		const fade = s.owner.def.gun.magazine ? rapidLife : life
		this.trail.set(this.next, from, s, width * k, px[0] * k, px[1] * k, opacity, from.t, this.time, fade)
		this.next = (this.next + 1) % pieces
		this.filled = Math.max(this.filled, this.next || pieces)
		this.trail.count = this.filled
		from.x = s.x
		from.y = s.y
		from.z = s.z
		from.t = this.time
	}

	/** A new battle: nothing in the air. */
	clear() {
		this.laid.clear()
		this.next = this.filled = 0
		this.bolts.count = this.trail.count = 0
	}
}

function scale(s: Shell): number {
	return THREE.MathUtils.clamp(s.spec.caliber / 75, ...TRACER.scale)
}
