import { rnd, TAU, type ParticlePool } from './particlePool'

// The parts blasts are put together from: sparks, the flash, the fireball, thrown earth, dust.

/** Sparks: small, fast, glowing all their life, falling. */
export function sparks(
	pool: ParticlePool,
	x: number,
	y: number,
	z: number,
	n: number,
	speed: number,
	life: number,
	size = 0.16,
) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * TAU
		const e = Math.random() * 1.3
		const s = rnd(0.35, 1) * speed
		const l = rnd(0.5, 1) * life
		pool.emit({
			x,
			y,
			z,
			vx: Math.cos(a) * Math.cos(e) * s,
			vy: Math.sin(e) * s + 2,
			vz: Math.sin(a) * Math.cos(e) * s,
			life: l,
			size: size * rnd(0.7, 1.3),
			r: 0.9,
			g: 0.3,
			b: 0.08,
			gravity: 14,
			drag: 0.8,
			hot: l * 1.6,
			glow: 1,
		})
	}
}

/** A low ring of dust racing outward over the ground: the blast wave's skirt. */
export function skirt(pool: ParticlePool, x: number, y: number, z: number, n: number, speed: number, size: number) {
	for (let i = 0; i < n; i++) {
		const a = ((i + Math.random()) / n) * TAU
		const s = rnd(0.7, 1.2) * speed
		pool.emit({
			x: x + Math.cos(a) * 0.5,
			y: y + 0.3,
			z: z + Math.sin(a) * 0.5,
			vx: Math.cos(a) * s,
			vy: rnd(0.3, 1.2),
			vz: Math.sin(a) * s,
			life: rnd(1.3, 2.3),
			size,
			grow: size * 1.6,
			r: 0.52,
			g: 0.46,
			b: 0.37,
			drag: 3.2,
			alpha: 0.38,
		})
	}
}

/** The fireball: glowing puffs bursting outward and up, each cooling into a puff of dark smoke. */
export function fireball(pool: ParticlePool, x: number, y: number, z: number, n: number, k: number, tone: number) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * TAU
		const e = Math.random() * 1.45
		const s = rnd(2, 8) * k
		pool.emit({
			x: x + Math.cos(a) * 0.6 * k,
			y: y + rnd(0, 0.8) * k,
			z: z + Math.sin(a) * 0.6 * k,
			vx: Math.cos(a) * Math.cos(e) * s,
			vy: Math.sin(e) * s + 2.5 * k,
			vz: Math.sin(a) * Math.cos(e) * s,
			life: rnd(1.6, 2.8),
			size: rnd(1.6, 2.6) * k,
			grow: rnd(2.4, 3.6) * k,
			r: tone,
			g: tone * 0.93,
			b: tone * 0.86,
			drag: 2.1,
			alpha: 0.85,
			hot: rnd(0.55, 1),
			glow: 0.75,
		})
	}
}

/** The flash itself: a white-hot ball for a moment. */
export function burst(pool: ParticlePool, x: number, y: number, z: number, size: number, life = 0.14) {
	for (let i = 0; i < 2; i++)
		pool.emit({ x, y, z, life, size, grow: (size * 1.5) / life, r: 1, g: 0.6, b: 0.2, hot: life * 2.5, glow: 1 })
}

/** Clods of earth thrown up in a cone, falling back. */
export function earth(pool: ParticlePool, x: number, y: number, z: number, n: number, height: number, spread: number) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * TAU
		const s = rnd(0.6, 4.5) * spread
		const tone = rnd(0.8, 1.15)
		pool.emit({
			x,
			y: y + 0.2,
			z,
			vx: Math.cos(a) * s,
			vy: rnd(5, 9 + 6 * height),
			vz: Math.sin(a) * s,
			life: rnd(0.9, 1.7),
			size: rnd(0.22, 0.42) + 0.1 * height,
			r: 0.2 * tone,
			g: 0.15 * tone,
			b: 0.1 * tone,
			gravity: 18,
		})
	}
}

/** The dust a hit leaves standing over the spot. */
export function dustColumn(pool: ParticlePool, x: number, y: number, z: number, n: number, big: number) {
	for (let i = 0; i < n; i++)
		pool.emit({
			x: x + (Math.random() - 0.5) * (0.6 + big),
			y: y + 0.5,
			z: z + (Math.random() - 0.5) * (0.6 + big),
			vx: (Math.random() - 0.5) * 3,
			vy: rnd(1.5, 4.5) * (1 + 0.6 * big),
			vz: (Math.random() - 0.5) * 3,
			life: rnd(1.6, 2.6) + big,
			size: 1.1 + big,
			grow: 1.9 + big * 1.4,
			r: 0.53,
			g: 0.47,
			b: 0.38,
			drag: 1.2,
			alpha: 0.55,
		})
}
