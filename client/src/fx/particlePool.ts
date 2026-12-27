import * as THREE from 'three'
import { FLASH_LIGHT, FRAGMENTS, PARTICLES, RENDER_DETAIL } from '@game/config'
import { GroundMarks } from './groundMarks'
import { PARTICLE_FRAGMENT, PARTICLE_VERTEX } from './particleShader'

const { max: maxParticles, maxScreenShare, defaults } = PARTICLES
const ATTRIBUTES = [
	['position', 3],
	['aSize', 1],
	['aColor', 3],
	['aAlpha', 1],
	['aFx', 2],
] as const

export const rnd = (a: number, b: number) => a + Math.random() * (b - a)
export const TAU = Math.PI * 2

// Colours of a glowing particle as it cools: white-hot, orange, deep red, then its own colour (smoke, as a rule)
const HOT = [1, 0.84, 0.46] as const
const WARM = [1, 0.4, 0.07] as const
const EMBER = [0.5, 0.09, 0.02] as const

/** A burning fragment in flight: it leaves a trail of puffs behind. */
interface Fragment {
	x: number
	y: number
	z: number
	vx: number
	vy: number
	vz: number
	life: number
	maxLife: number
	size: number
	fire: boolean
	next: number
}

/** One particle: position, velocity, life, size growth, colour, gravity, drag and opacity. */
interface P {
	x: number
	y: number
	z: number
	vx: number
	vy: number
	vz: number
	life: number
	maxLife: number
	size: number
	grow: number
	r: number
	g: number
	b: number
	gravity: number
	drag: number
	alpha: number
	/** s it glows after it appears, cooling from white-hot to its own colour (0 = it never glows). */
	hot: number
	/** How much of it is light added to the picture while hot, 0..1. */
	glow: number
	seed: number
}

/**
 * CPU-simulated point particles (one draw call), the fragments that trail them, the flash light and the ground
 * marks. Particles are drawn in the order they were emitted, unsorted: an effect emits its smoke and dust first and
 * its fire last, so the flash is not hidden behind its own smoke.
 */
export class ParticlePool {
	readonly points: THREE.Points
	/** Particle objects are pooled: the first `live` entries are alive, the rest wait to be reused. */
	private readonly list: P[] = []
	private live = 0
	private pos = new Float32Array(maxParticles * 3)
	private size = new Float32Array(maxParticles)
	private col = new Float32Array(maxParticles * 3)
	private alpha = new Float32Array(maxParticles)
	private fx = new Float32Array(maxParticles * 2)
	private readonly fragments: Fragment[] = []
	private eye: THREE.Vector3 | null = null
	private detail = 1
	/** The light a blast or a muzzle flash casts around: one lamp, taken by the brightest flash going. */
	readonly flash = new THREE.PointLight(FLASH_LIGHT.color, 0, FLASH_LIGHT.reach, 2)
	private flashPeak = 0
	private flashFade = 1
	private mat: THREE.ShaderMaterial
	/** Splash rings on the ground. */
	readonly marks = new GroundMarks()

	constructor() {
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
		geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
		geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3))
		geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1))
		geo.setAttribute('aFx', new THREE.BufferAttribute(this.fx, 2))
		this.mat = new THREE.ShaderMaterial({
			uniforms: { uScale: { value: 600 }, uMaxSize: { value: 400 } },
			vertexShader: PARTICLE_VERTEX,
			fragmentShader: PARTICLE_FRAGMENT,
			transparent: true,
			premultipliedAlpha: true,
			depthWrite: false,
		})
		this.points = new THREE.Points(geo, this.mat)
		this.points.frustumCulled = false
	}

	/** The camera and the render's detail (`AdaptiveResolution.detail`): the lower it is, the fewer far particles. */
	setDetail(eye: THREE.Vector3, detail: number) {
		this.eye = eye
		this.detail = detail
	}

	/** No room for a particle at `p`, or it is one of the far ones left out at a low detail (`PARTICLES.far`). */
	private skipped(p: { x: number; y: number; z: number }): boolean {
		if (!this.eye) return false
		const d2 = this.eye.distanceToSquared(p)
		const band = PARTICLES.far.find((b) => d2 > b.from ** 2)
		if (this.live >= maxParticles * this.detail * (band?.room ?? 1)) return true
		if (!band) return false
		const low = (1 - this.detail) / (1 - RENDER_DETAIL.min)
		return Math.random() < (1 - band.keep) * low
	}

	get count() {
		return this.live
	}
	/** `bufferHeight`: drawing-buffer height in pixels (CSS height × pixel ratio). */
	setScale(bufferHeight: number, fovDeg: number) {
		this.mat.uniforms.uScale.value = bufferHeight / (2 * Math.tan((fovDeg * Math.PI) / 360))
		this.mat.uniforms.uMaxSize.value = bufferHeight * maxScreenShare
	}

	emit(p: Partial<P> & { x: number; y: number; z: number }) {
		if (!p.hot && this.skipped(p)) return
		let q: P
		if (this.live < maxParticles) {
			q = this.list[this.live] ??= { ...defaults, x: 0, y: 0, z: 0, maxLife: 1 }
			this.live++
		} else q = this.list[Math.floor(Math.random() * maxParticles)]
		Object.assign(q, defaults, p)
		q.maxLife = q.life
		q.seed = Math.random() * TAU
	}

	/**
	 * Light the surroundings from `lift` m above (x, y, z): `power` 1 is a tank going up. A weaker flash never dims a
	 * brighter one.
	 */
	light(x: number, y: number, z: number, power: number, lift: number = FLASH_LIGHT.height) {
		const peak = FLASH_LIGHT.peak * power
		if (peak < this.flash.intensity) return
		this.flash.position.set(x, y + lift, z)
		this.flash.intensity = this.flashPeak = peak
		this.flashFade = FLASH_LIGHT.fade * Math.sqrt(power)
	}

	/** A fragment thrown out of a blast, trailing fire and smoke (`fire`) or dust. */
	fragment(x: number, y: number, z: number, speed: number, up: number, size: number, fire: boolean) {
		if (this.fragments.length >= FRAGMENTS.max) return
		const a = Math.random() * TAU
		const life = rnd(0.7, 1.5)
		this.fragments.push({
			x,
			y,
			z,
			vx: Math.cos(a) * speed,
			vy: up,
			vz: Math.sin(a) * speed,
			life,
			maxLife: life,
			size,
			fire,
			next: 0,
		})
	}

	private updateFragments(dt: number) {
		const list = this.fragments
		for (let i = list.length - 1; i >= 0; i--) {
			const f = list[i]
			f.life -= dt
			if (f.life <= 0) {
				list[i] = list[list.length - 1]
				list.pop()
				continue
			}
			f.vy -= FRAGMENTS.gravity * dt
			f.x += f.vx * dt
			f.y += f.vy * dt
			f.z += f.vz * dt
			f.next -= dt
			if (f.next > 0) continue
			f.next = FRAGMENTS.puffStep
			const k = f.life / f.maxLife
			this.emit({
				x: f.x,
				y: f.y,
				z: f.z,
				vx: f.vx * 0.12,
				vy: f.vy * 0.12 + 0.4,
				vz: f.vz * 0.12,
				life: rnd(0.7, 1.3),
				size: f.size * (0.5 + 0.5 * k),
				grow: 1.1,
				r: f.fire ? 0.16 : 0.5,
				g: f.fire ? 0.15 : 0.44,
				b: f.fire ? 0.14 : 0.36,
				drag: 1.5,
				alpha: f.fire ? 0.6 : 0.4,
				hot: f.fire ? 0.28 * k : 0,
				glow: 0.9,
			})
		}
	}

	update(dt: number) {
		this.updateFragments(dt)
		if (this.flash.intensity > 0) {
			this.flash.intensity = Math.max(0, this.flash.intensity - (this.flashPeak / this.flashFade) * dt)
		}
		const l = this.list
		for (let i = this.live - 1; i >= 0; i--) {
			const p = l[i]
			p.life -= dt
			if (p.life <= 0) {
				// Swap the dead one past the live end, where `emit` picks it up again
				this.live--
				l[i] = l[this.live]
				l[this.live] = p
				continue
			}
			p.vy -= p.gravity * dt
			const d = Math.max(0, 1 - p.drag * dt)
			p.vx *= d
			p.vy *= d
			p.vz *= d
			p.x += p.vx * dt
			p.y += p.vy * dt
			p.z += p.vz * dt
			p.size = Math.max(0.05, p.size + p.grow * dt)
		}
		for (let i = 0; i < this.live; i++) {
			const p = l[i]
			const t = p.life / p.maxLife
			this.pos[i * 3] = p.x
			this.pos[i * 3 + 1] = p.y
			this.pos[i * 3 + 2] = p.z
			this.size[i] = p.size
			this.alpha[i] = p.alpha * Math.min(1, t * 3)
			this.fx[i * 2 + 1] = p.seed
			// Heat left, 1..0: white-hot, orange, deep red, and over the last quarter its own colour
			const h = p.hot > 0 ? 1 - (p.maxLife - p.life) / p.hot : 0
			if (h <= 0) {
				this.col[i * 3] = p.r
				this.col[i * 3 + 1] = p.g
				this.col[i * 3 + 2] = p.b
				this.fx[i * 2] = 0
				continue
			}
			const from = h > 0.6 ? WARM : EMBER
			const to = h > 0.6 ? HOT : WARM
			const m = h > 0.6 ? (h - 0.6) / 0.4 : Math.max(0, (h - 0.25) / 0.35)
			const own = Math.min(1, h * 4)
			for (let c = 0; c < 3; c++) {
				const fire = from[c] + (to[c] - from[c]) * m
				const base = c === 0 ? p.r : c === 1 ? p.g : p.b
				this.col[i * 3 + c] = base + (fire - base) * own
			}
			this.fx[i * 2] = p.glow * own
		}
		const g = this.points.geometry
		g.setDrawRange(0, this.live)
		// Upload only the live part of each buffer (none: an empty range would upload all of it)
		if (this.live)
			for (const [name, itemSize] of ATTRIBUTES) {
				const a = g.attributes[name] as THREE.BufferAttribute
				a.clearUpdateRanges()
				a.addUpdateRange(0, this.live * itemSize)
				a.needsUpdate = true
			}
		this.marks.update(dt)
	}

	clear() {
		this.live = 0
		this.fragments.length = 0
		this.flash.intensity = 0
		this.marks.clear()
	}
}
