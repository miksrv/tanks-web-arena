import * as THREE from 'three'
import { BIRDS, type SeasonId, type Weather } from '@game/config'
import type { Tank } from '@game/tank/tank'
import type { Props } from '@game/world/props'

const B = BIRDS
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a)

interface Bird {
	x: number
	y: number
	z: number
	/** Heading (rad) and how it wanders. */
	yaw: number
	turn: number
	speed: number
	climb: number
	age: number
	life: number
	flap: number
	phase: number
}

/** A bird: two wings lifted in a shallow V, nose along +z. Turned upside down and back it beats its wings. */
function birdGeometry(): THREE.BufferGeometry {
	const s = B.span
	const geo = new THREE.BufferGeometry()
	// prettier-ignore
	const pos = [
		0, 0, s * 0.55, s, s * 0.45, -s * 0.1, 0, 0, -s * 0.35,
		0, 0, s * 0.55, 0, 0, -s * 0.35, -s, s * 0.45, -s * 0.1,
	]
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	return geo
}

/**
 * Flocks of birds startled out of the woods and the bushes (`BIRDS`): by a gun going off near them, by a vehicle
 * driving past. One instanced mesh; each bird climbs away from what startled it and is gone into the sky.
 */
export class Birds {
	readonly mesh: THREE.InstancedMesh
	/** A flock has just risen at (x, z): the wings are heard. */
	onRise?: (x: number, z: number) => void
	private readonly birds: Bird[] = []
	private flocks: { until: number }[] = []
	/** When each place may have birds again (by its square). */
	private readonly quiet = new Map<number, number>()
	/** When each vehicle is next looked around. */
	private readonly looked = new WeakMap<Tank, number>()
	private props: Props | null = null
	private height: (x: number, z: number) => number = () => 0
	private chance = 1
	private size = 1
	private time = 0
	private readonly tmp = new THREE.Matrix4()
	private readonly q = new THREE.Quaternion()
	private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
	private readonly v = new THREE.Vector3()
	private readonly sc = new THREE.Vector3()

	constructor() {
		const mat = new THREE.MeshBasicMaterial({ color: B.color, side: THREE.DoubleSide })
		this.mesh = new THREE.InstancedMesh(birdGeometry(), mat, B.max)
		this.mesh.count = 0
		this.mesh.frustumCulled = false
	}

	/** A new map: its cover, and how many birds its season and weather leave in it. */
	setMap(props: Props, height: (x: number, z: number) => number, season: SeasonId, weather: Weather) {
		this.props = props
		this.height = height
		this.birds.length = 0
		this.flocks = []
		this.quiet.clear()
		this.mesh.count = 0
		this.chance = B.weather[weather] ?? 1
		this.size = season === 'winter' ? B.winter : 1
	}

	/** A gun went off at (x, z): the nearest cover around it loses its birds. */
	shot(x: number, z: number, eye: THREE.Vector3) {
		if (Math.random() < B.shotChance * this.chance) this.startle(x, z, B.shotReach, eye)
	}

	/** Vehicles on the move disturb the cover they pass (looked at now and then, not every frame). */
	pass(tanks: readonly Tank[], eye: THREE.Vector3) {
		for (const t of tanks) {
			if (!t.alive || !t.view.group.visible || Math.abs(t.speed) < B.passSpeed) continue
			if ((this.looked.get(t) ?? 0) > this.time) continue
			this.looked.set(t, this.time + B.look)
			if (Math.random() < B.passChance * this.chance) this.startle(t.pos.x, t.pos.z, B.passReach, eye)
		}
	}

	/** A flock out of the cover within `reach` of (x, z), if there is any that still has its birds. */
	private startle(x: number, z: number, reach: number, eye: THREE.Vector3) {
		const { props } = this
		if (!props || Math.hypot(x - eye.x, z - eye.z) > B.seen) return
		this.flocks = this.flocks.filter((f) => f.until > this.time)
		if (this.flocks.length >= B.flocks) return
		for (let k = 0; k < 6; k++) {
			const a = Math.random() * Math.PI * 2
			const d = Math.sqrt(Math.random()) * reach
			const px = x + Math.cos(a) * d
			const pz = z + Math.sin(a) * d
			const tree = props.treeAt(px, pz, 3)
			if (!tree && !props.bushAt(px, pz)) continue
			const cell = Math.floor(px / B.quietCell) * 4096 + Math.floor(pz / B.quietCell)
			if ((this.quiet.get(cell) ?? 0) > this.time) return
			this.quiet.set(cell, this.time + B.quiet)
			this.rise(px, pz, tree ? 7 : 1.5, Math.atan2(px - x, pz - z))
			return
		}
	}

	private rise(x: number, z: number, top: number, away: number) {
		// A pair, a handful, now and then a whole flock
		const n = Math.max(2, Math.round((B.flock[0] + (B.flock[1] - B.flock[0]) * Math.random() ** 2) * this.size))
		let life = 0
		for (let i = 0; i < n && this.birds.length < B.max; i++) {
			const bx = x + (Math.random() - 0.5) * 5
			const bz = z + (Math.random() - 0.5) * 5
			const bird: Bird = {
				x: bx,
				y: this.height(bx, bz) + top * (0.5 + Math.random() * 0.5),
				z: bz,
				yaw: away + (Math.random() - 0.5) * 2 * B.spread,
				turn: (Math.random() - 0.5) * 0.5,
				speed: between(B.speed),
				climb: between(B.climb),
				age: -Math.random() * 0.5, // they do not all leave at one moment
				life: between(B.life),
				flap: between(B.flap) * Math.PI * 2,
				phase: Math.random() * 6,
			}
			life = Math.max(life, bird.life)
			this.birds.push(bird)
		}
		this.flocks.push({ until: this.time + life })
		this.onRise?.(x, z)
	}

	/** Per frame: the birds fly on. */
	update(dt: number) {
		this.time += dt
		const { birds } = this
		let n = 0
		for (let i = birds.length - 1; i >= 0; i--) {
			const b = birds[i]
			b.age += dt
			if (b.age >= b.life) {
				birds.splice(i, 1)
				continue
			}
			if (b.age < 0) continue
			// A burst of speed and height at the start, a steadier flight after it
			const start = Math.exp(-b.age * 0.5)
			b.yaw += b.turn * dt
			const sp = b.speed * (0.45 + 0.55 * Math.min(1, b.age / 1.5))
			b.x += Math.sin(b.yaw) * sp * dt
			b.z += Math.cos(b.yaw) * sp * dt
			b.y += b.climb * (0.35 + 0.65 * start) * dt
		}
		for (const b of birds) {
			if (b.age < 0) continue
			// Wings up and down: the V of the wings turned over and back. Small at the start and again as it goes
			const beat = Math.sin(b.age * b.flap + b.phase)
			const size = Math.min(1, b.age / 0.3) * Math.min(1, (b.life - b.age) / 2)
			this.e.set(-0.25, b.yaw, Math.sin(b.age * 1.3 + b.phase) * 0.25)
			this.tmp.compose(
				this.v.set(b.x, b.y, b.z),
				this.q.setFromEuler(this.e),
				this.sc.set(size, size * beat, size),
			)
			this.mesh.setMatrixAt(n++, this.tmp)
		}
		if (n || this.mesh.count) this.mesh.instanceMatrix.needsUpdate = true
		this.mesh.count = n
	}
}
