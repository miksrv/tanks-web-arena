import { FX_SHOT, type Material } from '@game/config'
import type * as THREE from 'three'
import { ParticlePool, rnd, TAU } from './particlePool'
import { burst, dustColumn, earth, fireball, skirt, sparks } from './puffs'

/** The smoke of one shot of a gun this big (`FX_SHOT.smoke`): × the puffs, and × how long they hang. */
function gunSmoke(caliber: number) {
	const S = FX_SHOT.smoke
	const over = Math.min(S.most, Math.max(1, caliber / S.from))
	return { amount: over, linger: Math.min(S.lingerMost, 1 + (over - 1) * S.linger) }
}

/** The game's effects, each a method: muzzle blast, hits, shell bursts, vehicles going up, fire, smoke, dust. */
export class Particles extends ParticlePool {
	/** `smoke`: × the smoke of one shot (a gun firing on from its magazines would bury itself in it). */
	muzzle(at: THREE.Vector3, dir: THREE.Vector3, caliber: number, smoke = 1) {
		const k = caliber / 75
		const { amount, linger } = gunSmoke(caliber)
		const puffs = smoke * amount
		this.light(at.x, at.y, at.z, Math.min(0.5, 0.16 * k), 0.5)
		for (let i = 0; i < Math.ceil(18 * puffs); i++) {
			const s = 6 + Math.random() * 14
			this.emit({
				x: at.x,
				y: at.y,
				z: at.z,
				vx: dir.x * s + (Math.random() - 0.5) * 4,
				vy: 1 + Math.random() * 2,
				vz: dir.z * s + (Math.random() - 0.5) * 4,
				life: (1.5 + Math.random() * 1.5) * linger,
				size: 1.2 * k,
				grow: 2.2,
				r: 0.75,
				g: 0.72,
				b: 0.68,
				drag: 2.5,
				alpha: 0.5,
				hot: i < 6 ? 0.12 : 0,
				glow: 0.8,
			})
		}
		for (let i = 0; i < Math.round(10 * puffs); i++)
			this.emit({
				x: at.x,
				y: at.y - 0.5,
				z: at.z,
				vx: dir.x * 8 + (Math.random() - 0.5) * 6,
				vy: 0.5,
				vz: dir.z * 8 + (Math.random() - 0.5) * 6,
				life: 2 * linger,
				size: 1.6 * k,
				grow: 2,
				r: 0.6,
				g: 0.5,
				b: 0.38,
				drag: 2,
				alpha: 0.35,
			})
		// The tongue of flame along the barrel's line
		for (let i = 0; i < 6; i++) {
			const s = rnd(6, 20)
			this.emit({
				x: at.x + dir.x * 0.4,
				y: at.y + dir.y * 0.4,
				z: at.z + dir.z * 0.4,
				vx: dir.x * s,
				vy: dir.y * s + 0.5,
				vz: dir.z * s,
				life: rnd(0.07, 0.13),
				size: rnd(0.9, 1.5) * k,
				grow: 16 * k,
				r: 1,
				g: 0.55,
				b: 0.18,
				hot: 0.3,
				glow: 1,
			})
		}
		sparks(this, at.x, at.y, at.z, Math.round(3 + 4 * k), 9, 0.35, 0.1)
	}

	/**
	 * The player's own shot seen through the gun sight: its smoke across the field of view (`FX_SHOT.sight`), rising and
	 * thinning out. It stays where it is in the world, so a turn of the sight looks past it.
	 */
	sightSmoke(camera: THREE.PerspectiveCamera, caliber: number) {
		const S = FX_SHOT.sight
		const share = Math.min(1, (caliber - S.from) / (S.full - S.from))
		if (share <= 0) return
		const { linger } = gunSmoke(caliber)
		const [rx, ry, rz, ux, uy, uz, bx, by, bz] = [0, 1, 2, 4, 5, 6, 8, 9, 10].map(
			(i) => camera.matrixWorld.elements[i],
		)
		const tan = Math.tan((camera.fov * Math.PI) / 360)
		for (let i = 0; i < Math.round(S.puffs * share); i++) {
			const d = rnd(...S.ahead)
			const h = d * tan // half the picture's height there: the puffs fill it at any zoom
			const side = rnd(-1.1, 1.1) * h * camera.aspect
			const up = rnd(-1.2, 0.8) * h
			const tone = rnd(0.92, 1.05)
			this.emit({
				x: camera.position.x + rx * side + ux * up - bx * d,
				y: camera.position.y + ry * side + uy * up - by * d,
				z: camera.position.z + rz * side + uz * up - bz * d,
				vx: rx * rnd(-0.25, 0.25) * h,
				vy: rnd(0.1, 0.45) * h,
				vz: rz * rnd(-0.25, 0.25) * h,
				life: rnd(...S.life) * linger,
				size: 0.6 * h,
				grow: 0.5 * h,
				r: 0.75 * tone,
				g: 0.72 * tone,
				b: 0.68 * tone,
				alpha: S.alpha,
			})
		}
	}

	/** The flash of the player's own shell where it struck, `size` m across: seen from any distance. */
	glint(x: number, y: number, z: number, size: number) {
		burst(this, x, y, z, size, 0.22)
	}

	/** Shell strikes armour: sparks, and a flash, a jet of flame and smoke when it went in. `k`: the shell's size. */
	armorHit(x: number, y: number, z: number, penetrated: boolean, ricochet: boolean, k = 1) {
		if (penetrated) {
			this.light(x, y, z, 0.22, 0.5)
			for (let i = 0; i < 10; i++)
				this.emit({
					x,
					y,
					z,
					vx: (Math.random() - 0.5) * 3,
					vy: 1.5 + Math.random() * 2,
					vz: (Math.random() - 0.5) * 3,
					life: 1.6,
					size: 0.9 * k,
					grow: 1.6 * k,
					r: 0.2,
					g: 0.2,
					b: 0.2,
					drag: 1,
					alpha: 0.6,
				})
			fireball(this, x, y, z, Math.round(5 * k), 0.32 * k, 0.17)
		}
		sparks(this, x, y, z, ricochet ? 14 : penetrated ? 34 : 22, ricochet ? 16 : 13, penetrated ? 0.75 : 0.55)
		burst(this, x, y, z, (penetrated ? 1.8 : 0.9) * k, 0.1)
	}

	/**
	 * Shell into the ground or a wall. A solid shot (`he` false) of size `shot` throws up a spray of earth; a high-explosive burst
	 * of size `big` (0.4 a field gun … 1.5 the heaviest) adds the flash, a fireball, a fountain of earth, the column
	 * of dust standing over it and the skirt of the blast wave.
	 */
	impact(x: number, y: number, z: number, big: number, he = true, shot = 1) {
		if (!he) {
			earth(this, x, y, z, Math.round(14 * shot), 0.3 * shot, 1)
			dustColumn(this, x, y, z, Math.round(7 * shot), 0.25 * shot * shot)
			sparks(this, x, y + 0.1, z, 5, 8, 0.3, 0.1)
			return
		}
		this.light(x, y, z, 0.25 + 0.45 * big)
		earth(this, x, y, z, Math.round(24 + 30 * big), 1 + big, 1 + big * 0.6)
		dustColumn(this, x, y, z, Math.round(8 + 9 * big), big)
		skirt(this, x, y, z, Math.round(10 + 10 * big), 7 + 5 * big, 1.1 + 0.6 * big)
		if (big >= 0.8) for (let i = 0; i < 4; i++) this.fragment(x, y + 0.5, z, rnd(3, 8), rnd(9, 15), 0.7, false)
		fireball(this, x, y + 0.3, z, Math.round(5 + 7 * big), 0.5 + 0.45 * big, 0.2)
		sparks(this, x, y + 0.3, z, Math.round(8 + 12 * big), 14 + 6 * big, 0.7)
		burst(this, x, y + 0.6, z, 2 + 2.6 * big)
	}

	/**
	 * A vehicle goes up (or a rocket mortar round lands): the flash, a fireball that rolls up into a column of black
	 * smoke, sparks, debris, burning fragments trailing smoke and the blast wave's skirt of dust. `k` scales it (the
	 * ammunition going up is bigger). The wreck keeps smoking via `smoke`.
	 */
	explosion(x: number, y: number, z: number, k = 1) {
		this.light(x, y, z, k)
		skirt(this, x, y, z, 20, 13 * k, 1.7)
		// Smoke that hangs over the spot after the fire is gone
		for (let i = 0; i < 10; i++)
			this.emit({
				x: x + (Math.random() - 0.5) * 2,
				y: y + 1,
				z: z + (Math.random() - 0.5) * 2,
				vx: (Math.random() - 0.5) * 3,
				vy: 3 + Math.random() * 5,
				vz: (Math.random() - 0.5) * 3,
				life: 3 + Math.random() * 3,
				size: 1.2 * k,
				grow: 3.2 * k,
				r: 0.12,
				g: 0.11,
				b: 0.1,
				drag: 0.8,
				alpha: 0.7,
			})
		// Debris
		for (let i = 0; i < 26; i++) {
			const a = Math.random() * TAU
			const s = 3 + Math.random() * 12
			this.emit({
				x,
				y: y + 1,
				z,
				vx: Math.cos(a) * s,
				vy: 6 + Math.random() * 14,
				vz: Math.sin(a) * s,
				life: 1 + Math.random() * 1.5,
				size: rnd(0.25, 0.5),
				r: 0.1,
				g: 0.085,
				b: 0.07,
				gravity: 16,
			})
		}
		for (let i = 0; i < Math.round(6 * k); i++) this.fragment(x, y + 1.2, z, rnd(3, 10), rnd(8, 16) * k, 0.9, true)
		fireball(this, x, y + 0.8, z, Math.round(18 * k), 1.15 * k, 0.1)
		// The core of the fireball climbs on its own heat: this is what turns the ball into a column
		for (let i = 0; i < 9; i++)
			this.emit({
				x: x + (Math.random() - 0.5) * 1.2,
				y: y + 1,
				z: z + (Math.random() - 0.5) * 1.2,
				vx: (Math.random() - 0.5) * 2,
				vy: rnd(6, 12) * k,
				vz: (Math.random() - 0.5) * 2,
				life: rnd(2.6, 4.2),
				size: 2.2 * k,
				grow: 2.4 * k,
				r: 0.1,
				g: 0.09,
				b: 0.08,
				drag: 1.1,
				alpha: 0.85,
				hot: rnd(0.7, 1.3),
				glow: 0.9,
			})
		sparks(this, x, y + 1, z, Math.round(40 * k), 24, 1.2)
		burst(this, x, y + 1.2, z, 6 * k, 0.16)
	}

	/**
	 * A shell into a wall: chips (`r g b`) thrown back off it, and a puff of its dust.
	 * `k` scales it (the shell's size).
	 */
	debris(x: number, y: number, z: number, k: number, r: number, g: number, b: number) {
		for (let i = 0; i < Math.round(10 + 14 * k); i++) {
			const a = Math.random() * TAU
			const s = rnd(2, 7) * (0.7 + k)
			this.emit({
				x,
				y,
				z,
				vx: Math.cos(a) * s,
				vy: rnd(2, 8) * (0.7 + k),
				vz: Math.sin(a) * s,
				life: rnd(0.8, 1.6),
				size: rnd(0.12, 0.3) * (0.8 + k),
				r: r * rnd(0.7, 1.1),
				g: g * rnd(0.7, 1.1),
				b: b * rnd(0.7, 1.1),
				gravity: 15,
			})
		}
		for (let i = 0; i < Math.round(4 + 6 * k); i++)
			this.emit({
				x: x + rnd(-0.8, 0.8),
				y: y + rnd(-0.4, 0.6),
				z: z + rnd(-0.8, 0.8),
				vx: rnd(-1.2, 1.2),
				vy: rnd(0.3, 1.4),
				vz: rnd(-1.2, 1.2),
				life: rnd(1.6, 2.8),
				size: 1 + k,
				grow: 1.6 + k,
				r: 0.55,
				g: 0.5,
				b: 0.43,
				drag: 1.2,
				alpha: 0.45,
			})
	}

	/**
	 * A building comes down a state: a cloud of dust rolling out over its whole footprint (`hw` × `hd`, `h` high)
	 * and up it, thick enough to hide the moment its look changes, with chunks and smoke in it. `k`: how hard, 1 for
	 * a building destroyed.
	 */
	collapse(
		x: number,
		y: number,
		z: number,
		hw: number,
		hd: number,
		rot: number,
		h: number,
		k: number,
		material: Material,
	) {
		const [r, g, b] =
			material === 'wood' ? [0.46, 0.29, 0.14] : material === 'brick' ? [0.5, 0.22, 0.13] : [0.37, 0.35, 0.33]
		// The building's own axes (as `OBB.toWorld`): a long bridge's dust runs along its deck
		const c = Math.cos(rot)
		const sn = Math.sin(rot)
		const wx = (lx: number, lz: number) => x + lx * c + lz * sn
		const wz = (lx: number, lz: number) => z - lx * sn + lz * c
		const reach = Math.max(hw, hd)
		const n = Math.min(70, Math.round((18 + reach * 2.4) * (0.6 + 0.4 * k)))
		for (let i = 0; i < n; i++) {
			const a = Math.random() * TAU
			const d = Math.sqrt(Math.random())
			this.emit({
				x: wx(Math.cos(a) * hw * d, Math.sin(a) * hd * d),
				y: y + Math.random() * h * 0.9,
				z: wz(Math.cos(a) * hw * d, Math.sin(a) * hd * d),
				vx: Math.cos(a) * rnd(1, 4),
				vy: rnd(0.2, 2.2),
				vz: Math.sin(a) * rnd(1, 4),
				life: rnd(3, 5.5),
				size: rnd(2.2, 3.6) * (0.7 + 0.3 * k),
				grow: rnd(1.4, 2.6),
				r: 0.6,
				g: 0.55,
				b: 0.47,
				drag: 0.9,
				alpha: 0.75,
			})
		}
		for (let i = 0; i < Math.round(12 * k + 6); i++) {
			const a = Math.random() * TAU
			const s = rnd(2, 7)
			const lx = rnd(-hw, hw) * 0.6
			const lz = rnd(-hd, hd) * 0.6
			this.emit({
				x: wx(lx, lz),
				y: y + h * rnd(0.3, 0.9),
				z: wz(lx, lz),
				vx: Math.cos(a) * s,
				vy: rnd(3, 9),
				vz: Math.sin(a) * s,
				life: rnd(1, 1.8),
				size: rnd(0.3, 0.7),
				r,
				g,
				b,
				gravity: material === 'wood' ? 10 : 15,
			})
		}
		for (let i = 0; i < Math.round(4 * k); i++) {
			const lx = rnd(-hw, hw) * 0.5
			const lz = rnd(-hd, hd) * 0.5
			this.emit({
				x: wx(lx, lz),
				y: y + h * 0.35,
				z: wz(lx, lz),
				vx: rnd(0.6, 1.4),
				vy: rnd(0.7, 1.6),
				life: rnd(3, 6),
				size: 2,
				grow: 1.6,
				alpha: 0.38,
				r: r + 0.18,
				g: g + 0.18,
				b: b + 0.18,
			})
		}
	}

	fire(x: number, y: number, z: number) {
		this.emit({
			x: x + (Math.random() - 0.5) * 1.5,
			y,
			z: z + (Math.random() - 0.5) * 1.5,
			vx: Math.random() - 0.5,
			vy: 2.5 + Math.random() * 2,
			vz: Math.random() - 0.5,
			life: 0.4 + Math.random() * 0.3,
			size: 1.6,
			grow: -1.2,
			r: 0.7,
			g: 0.16,
			b: 0.04,
			alpha: 0.95,
			hot: 0.6,
			glow: 1,
		})
		if (Math.random() < 0.6) this.smoke(x, y + 0.8, z, 1.2)
	}
	smoke(x: number, y: number, z: number, s = 1) {
		this.emit({
			x,
			y,
			z,
			vx: (Math.random() - 0.5) * 0.8,
			vy: 1.6 + Math.random() * 1.2,
			vz: (Math.random() - 0.5) * 0.8,
			life: 2.5 + Math.random() * 2,
			size: 1.2 * s,
			grow: 1.8 * s,
			r: 0.18,
			g: 0.17,
			b: 0.16,
			drag: 0.5,
			alpha: 0.5,
		})
	}
	/** A leaning plume over a heavy shell strike, drifting with the debris dust. */
	shellPlume(x: number, y: number, z: number, k: number) {
		for (let i = 0; i < 6; i++)
			this.emit({
				x: x + rnd(-1, 1),
				y: y + 0.4,
				z: z + rnd(-1, 1),
				vx: rnd(0.7, 1.4),
				vy: (1 + i * 0.55) * k,
				vz: rnd(-0.45, 0.45),
				life: rnd(2.3, 4),
				size: 1.3 * k,
				grow: 1.5,
				alpha: 0.42,
				r: 0.28,
				g: 0.25,
				b: 0.21,
				drag: 0.24,
			})
	}
	/** Dust kicked up by the tracks. */
	dust(x: number, y: number, z: number, vx: number, vz: number, k: number) {
		this.emit({
			x,
			y: y + 0.3,
			z,
			vx: vx * 0.2 + (Math.random() - 0.5) * 1.5,
			vy: 0.8 + Math.random(),
			vz: vz * 0.2 + (Math.random() - 0.5) * 1.5,
			life: 1.2 + k,
			size: 1.1 + k * 0.6,
			grow: 2.4,
			r: 0.62,
			g: 0.55,
			b: 0.42,
			drag: 1.5,
			alpha: 0.3 + k * 0.15,
		})
	}
	/** A puff from the exhaust pipes: thin and grey at idle, darker and denser under `load` (0–1). */
	exhaust(x: number, y: number, z: number, load: number) {
		const c = 0.32 - 0.16 * load
		this.emit({
			x,
			y,
			z,
			vx: (Math.random() - 0.5) * 0.5,
			vy: 1 + Math.random(),
			vz: (Math.random() - 0.5) * 0.5,
			life: 1 + load * 0.6,
			size: 0.45 + load * 0.25,
			grow: 1.2 + load * 0.6,
			r: c,
			g: c,
			b: c,
			drag: 1,
			alpha: 0.3 + load * 0.2,
		})
	}

	/**
	 * Black smoke from the pipes (the throttle kicked, a gear shifted up): thrown back along (bx, bz), rising and
	 * spreading as it goes. `k` (0–1) is how heavily the engine smokes (a diesel most).
	 */
	soot(x: number, y: number, z: number, bx: number, bz: number, k: number) {
		const c = 0.025 + Math.random() * 0.035
		this.emit({
			x,
			y,
			z,
			vx: bx * 1.8 + (Math.random() - 0.5) * 0.6,
			vy: 1.8 + Math.random() * 1.2,
			vz: bz * 1.8 + (Math.random() - 0.5) * 0.6,
			life: 1.1 + Math.random() * 0.6,
			size: 0.4 + 0.2 * k,
			grow: 0.9 + 0.5 * k,
			r: c,
			g: c,
			b: c,
			drag: 1.4,
			alpha: 0.6 + 0.25 * k,
		})
	}
}
