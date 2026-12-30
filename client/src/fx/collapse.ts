import type { Material } from '@game/config'
import { rnd, TAU, type ParticlePool } from './particlePool'

/** The dust, the chunks and the smoke of a building coming down a state (`Particles.collapse`). */
export function collapseCloud(
	pool: ParticlePool,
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
		pool.emit({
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
		pool.emit({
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
		pool.emit({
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
