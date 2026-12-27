import * as THREE from 'three'
import { AMBIENCE, WORLD_HALF, type Weather } from '@game/config'
import { mergePositions } from '@game/world/props/species'
import type { Shell } from '@game/combat/shells'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'
import type { Audio } from './audio'

const A = AMBIENCE
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a)

/** A gun firing beyond the map: its flash on the sky now, its report when the sound has come. */
interface Flash {
	sprite: THREE.Sprite
	/** s since it lit; negative while it waits its turn in a battery. */
	age: number
	level: number
}

/** A soft round glow, bright in the middle. */
function glowTexture(): THREE.Texture {
	const size = 64
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	const ctx = canvas.getContext('2d')
	if (ctx) {
		const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
		g.addColorStop(0, 'rgba(255,255,255,1)')
		g.addColorStop(0.35, 'rgba(255,255,255,0.4)')
		g.addColorStop(1, 'rgba(255,255,255,0)')
		ctx.fillStyle = g
		ctx.fillRect(0, 0, size, size)
	}
	return new THREE.CanvasTexture(canvas)
}

/** An aircraft as a silhouette, its nose along +z: fuselage, wings, tailplane and fin. */
function planeGeometry(): THREE.BufferGeometry {
	const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
	return mergePositions([
		box(1.3, 1.4, 11).translate(0, 0, 0),
		box(16, 0.3, 2.6).translate(0, 0, 1.2),
		box(5.5, 0.25, 1.5).translate(0, 0.2, -4.8),
		box(0.25, 1.8, 1.6).translate(0, 1, -4.8),
	])
}

/**
 * The war beyond the map (`AMBIENCE`): guns and machine guns heard from far off, the flash of the guns on the sky
 * behind the mountains, a flight of aircraft high overhead now and then, the wind. Nothing here touches the battle.
 */
export class Ambience {
	/** The flashes and the aircraft: in the scene for the page's life. */
	readonly group = new THREE.Group()
	private readonly flashes: Flash[] = []
	private readonly planes: THREE.InstancedMesh
	private flashLevel = 0.3
	private flies = true
	private nextGun = 0
	private nextBurst = 0
	private nextFlight = 0
	/** The flight in the air: where its leader is, its heading and speed, the way left, how many fly. */
	private flight: { x: number; z: number; y: number; yaw: number; speed: number; left: number; n: number } | null =
		null
	private lastRange = 0
	private nextPlaces = 0
	private answer = 0
	private readonly heard = new WeakSet<Shell>()
	private readonly spot = { x: 0, z: 0 }
	private readonly tmp = new THREE.Matrix4()
	private readonly q = new THREE.Quaternion()
	private readonly v = new THREE.Vector3()
	private readonly one = new THREE.Vector3(1, 1, 1)

	constructor(private readonly audio: Audio) {
		const map = glowTexture()
		for (let i = 0; i < A.guns.volley[1]; i++) {
			const mat = new THREE.SpriteMaterial({
				map,
				color: A.flash.color,
				blending: THREE.AdditiveBlending,
				transparent: true,
				depthWrite: false,
				fog: false,
				opacity: 0,
			})
			const sprite = new THREE.Sprite(mat)
			sprite.scale.set(A.flash.size[0], A.flash.size[1], 1)
			sprite.visible = false
			this.group.add(sprite)
			this.flashes.push({ sprite, age: Infinity, level: 0 })
		}
		this.planes = new THREE.InstancedMesh(
			planeGeometry(),
			new THREE.MeshBasicMaterial({ color: A.flight.color }),
			A.flight.planes[1],
		)
		this.planes.count = 0
		this.planes.frustumCulled = false
		this.group.add(this.planes)
	}

	/** A new battle: its weather, and the first sounds a little into it. */
	reset(weather: Weather) {
		this.flashLevel = A.flash.level[weather] ?? 0.3
		this.flies = A.flight.weather.includes(weather)
		this.nextGun = 2 + Math.random() * 6
		this.nextBurst = between(A.bursts.every) * 0.5
		this.answer = this.nextPlaces = 0
		this.nextFlight = between(A.flight.first)
		this.endFlight()
		for (const f of this.flashes) {
			f.age = Infinity
			f.sprite.visible = false
		}
	}

	/**
	 * The sounds of the places near the listener: the nearest vehicle on fire that is in sight (a wreck smoulders)
	 * and the river.
	 */
	private places(ear: { x: number; z: number }, terrain: Terrain, tanks: readonly Tank[]) {
		const { audio, spot } = this
		let best = 0
		let strength = 0
		for (const t of tanks) {
			const s = !t.alive ? A.fire.wreck : t.burning > 0 ? 1 : 0
			if (!s || !t.view.group.visible) continue
			const v = s * Math.max(0, 1 - Math.hypot(t.pos.x - ear.x, t.pos.z - ear.z) / A.fire.reach)
			if (v <= best) continue
			best = v
			strength = s
			spot.x = t.pos.x
			spot.z = t.pos.z
		}
		audio.fire(best > 0 ? spot : null, strength)
		const d = terrain.hasRiver ? terrain.riverDist(ear.x, ear.z) : Infinity
		if (Math.abs(d) >= A.river.reach) return audio.river(null)
		// The nearest point of the river's middle: down the slope of the distance to it
		const gx = (terrain.riverDist(ear.x + 2, ear.z) - terrain.riverDist(ear.x - 2, ear.z)) / 4
		const gz = (terrain.riverDist(ear.x, ear.z + 2) - terrain.riverDist(ear.x, ear.z - 2)) / 4
		spot.x = ear.x - gx * d
		spot.z = ear.z - gz * d
		audio.river(spot)
	}

	/** A howitzer shell on its way down near the listener whistles for its last moments (`AMBIENCE.whistle`). */
	private incoming(ear: { x: number; z: number }, terrain: Terrain, shells: readonly Shell[]) {
		const W = A.whistle
		for (const s of shells) {
			if (!s.howitzer || s.vy >= 0 || s.ghost || this.heard.has(s)) continue
			// When and where it meets the ground under it, by its fall alone
			const h = s.y - terrain.height(s.x, s.z)
			const t = (s.vy + Math.sqrt(s.vy * s.vy + 2 * s.gravity * Math.max(0, h))) / s.gravity
			if (t > W.time) continue
			this.heard.add(s)
			this.spot.x = s.x + s.vx * t
			this.spot.z = s.z + s.vz * t
			if (Math.hypot(this.spot.x - ear.x, this.spot.z - ear.z) < W.near) this.audio.whistle(this.spot, t)
		}
	}

	/** A far machine gun fires: one of the kinds in `AMBIENCE.bursts.guns`, by their shares. */
	private burst() {
		const B = A.bursts
		let roll = Math.random()
		const gun = B.guns.find((g) => (roll -= g.share) < 0) ?? B.guns[0]
		this.audio.farBurst(this.beyond(), between(B.level), gun)
	}

	/** Per frame of a battle; `ear` is where the listener is. */
	update(
		dt: number,
		ear: { x: number; z: number },
		terrain: Terrain,
		tanks: readonly Tank[],
		shells: readonly Shell[],
	) {
		this.incoming(ear, terrain, shells)
		if ((this.nextPlaces -= dt) <= 0) {
			this.nextPlaces = A.places
			this.places(ear, terrain, tanks)
		}
		if ((this.nextGun -= dt) <= 0) {
			this.nextGun = between(A.guns.every)
			this.guns(ear)
		}
		if ((this.nextBurst -= dt) <= 0) {
			this.nextBurst = between(A.bursts.every)
			this.burst()
			// Another gun answers it from its own place
			if (Math.random() < A.bursts.answer) this.answer = between(A.bursts.answerIn)
		}
		if (this.answer > 0 && (this.answer -= dt) <= 0) this.burst()
		if (this.flies && !this.flight && (this.nextFlight -= dt) <= 0) this.takeOff()
		this.glow(dt)
		this.fly(dt, ear)
	}

	/** The battle is left (the garage): nothing sounds on. */
	stop() {
		this.endFlight()
		this.audio.fire(null)
		this.audio.river(null)
	}

	/** A point beyond the mountains, in a direction of its own. */
	private beyond(): { x: number; z: number } {
		const a = Math.random() * Math.PI * 2
		const d = WORLD_HALF + between(A.guns.beyond)
		return { x: Math.sin(a) * d, z: Math.cos(a) * d }
	}

	/** A gun or a battery fires somewhere beyond the map: the flashes now, each report after the way it has to come. */
	private guns(ear: { x: number; z: number }) {
		const G = A.guns
		const at = this.beyond()
		const n = Math.random() < G.battery ? Math.round(between(G.volley)) : 1
		const lag = Math.min(G.maxLag, Math.hypot(at.x - ear.x, at.z - ear.z) / G.sound)
		const level = between(G.level)
		let wait = 0
		for (let i = 0; i < n; i++) {
			const p = { x: at.x + (Math.random() - 0.5) * 160, z: at.z + (Math.random() - 0.5) * 160 }
			this.audio.farGun(p, level * (0.75 + Math.random() * 0.5), lag + wait)
			const f = this.flashes[i]
			f.sprite.position.set(p.x, 20 + Math.random() * 30, p.z)
			f.age = -wait
			f.level = this.flashLevel * (0.6 + Math.random() * 0.4)
			wait += between(G.apart)
		}
	}

	private glow(dt: number) {
		const F = A.flash
		for (const f of this.flashes) {
			if (f.age === Infinity) continue
			f.age += dt
			const k = f.age < 0 ? 0 : f.age < F.rise ? f.age / F.rise : Math.max(0, 1 - (f.age - F.rise) / F.fade)
			f.sprite.visible = k > 0
			f.sprite.material.opacity = k * k * f.level
			if (f.age > F.rise + F.fade) f.age = Infinity
		}
	}

	/** A flight sets out across the map: a straight line past its middle, from one side of the sky to the other. */
	private takeOff() {
		const F = A.flight
		const yaw = Math.random() * Math.PI * 2
		const low = Math.random() < F.low.chance
		const off = (Math.random() * 2 - 1) * F.offset * (low ? 0.4 : 1)
		this.flight = {
			x: -Math.sin(yaw) * F.run + Math.cos(yaw) * off,
			z: -Math.cos(yaw) * F.run - Math.sin(yaw) * off,
			y: between(low ? F.low.height : F.height),
			yaw,
			speed: between(low ? F.low.speed : F.speed),
			left: F.run * 2,
			n: Math.round(between(low ? F.low.planes : F.planes)),
		}
		this.lastRange = 0
	}

	private endFlight() {
		if (!this.flight) return
		this.flight = null
		this.planes.count = 0
		this.audio.drone(null)
		this.nextFlight = between(A.flight.every)
	}

	/** The flight flies on in a V behind its leader; its drone follows it. */
	private fly(dt: number, ear: { x: number; z: number }) {
		const f = this.flight
		if (!f) return
		const F = A.flight
		const step = f.speed * dt
		f.x += Math.sin(f.yaw) * step
		f.z += Math.cos(f.yaw) * step
		f.left -= step
		if (f.left <= 0) return this.endFlight()
		this.q.setFromAxisAngle(this.v.set(0, 1, 0), f.yaw)
		for (let i = 0; i < f.n; i++) {
			// Rank by rank behind the leader, to the left and to the right in turn
			const rank = Math.ceil(i / 2)
			const side = i % 2 ? 1 : -1
			const back = rank * F.spacing
			const out = rank * F.spacing * 0.8 * side
			this.v.set(
				f.x - Math.sin(f.yaw) * back + Math.cos(f.yaw) * out,
				f.y + rank * 4,
				f.z - Math.cos(f.yaw) * back - Math.sin(f.yaw) * out,
			)
			this.planes.setMatrixAt(i, this.tmp.compose(this.v, this.q, this.one))
		}
		this.planes.count = f.n
		this.planes.instanceMatrix.needsUpdate = true
		const range = Math.hypot(f.x - ear.x, f.z - ear.z, f.y)
		const closing = this.lastRange && dt > 0 ? (this.lastRange - range) / dt : 0
		this.lastRange = range
		this.audio.drone({ x: f.x, z: f.z, height: f.y, closing })
	}
}
