import * as THREE from 'three'
import { HANGAR, type HangarLook, type Nation } from '@game/config'
import { MergedGeometryBuilder, placeEuler, placeY } from '@game/core/geometryBuilder'

const { half, height, bay, dado, pad } = HANGAR
const BAYS = Math.round((2 * half) / bay)
const WINDOW = { y: 5.5, w: bay - 2, h: 1.8 }
const GATE = { w: 2 * bay - 2.4, h: 4.2 }
const LAMP_Y = 5.3
const TRUSS = { low: height - 1.6, high: height - 0.25 }

/** Small deterministic generator: the props stand the same way every time. */
function random(seed: number) {
	let s = seed >>> 0
	return () => {
		s = (s + 0x6d2b79f5) >>> 0
		let t = Math.imul(s ^ (s >>> 15), 1 | s)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

/**
 * A place by wall `k` (0 = the gate wall, then round the hall): `u` metres along it, `y` up, `w` out of it into the
 * hall, turned by `rot` about the vertical. Its z axis looks into the hall.
 */
function onWall(k: number, u: number, y: number, w: number, rot = 0): THREE.Matrix4 {
	const a = (k * Math.PI) / 2
	const z = -half + w
	return placeY(u * Math.cos(a) + z * Math.sin(a), y, -u * Math.sin(a) + z * Math.cos(a), a + rot)
}

class Parts extends MergedGeometryBuilder {
	box(w: number, h: number, d: number, m: THREE.Matrix4, color: THREE.ColorRepresentation) {
		this.addTemp(new THREE.BoxGeometry(w, h, d), new THREE.Color(color), m)
	}

	geo(g: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.ColorRepresentation) {
		this.addTemp(g, new THREE.Color(color), m)
	}
}

const shade = (color: string, k: number) => new THREE.Color(color).multiplyScalar(k)

function star(radius: number): THREE.ShapeGeometry {
	const s = new THREE.Shape()
	for (let i = 0; i < 10; i++) {
		const r = i % 2 ? radius * 0.38 : radius
		const a = Math.PI / 2 + (i * Math.PI) / 5
		if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r)
		else s.moveTo(Math.cos(a) * r, Math.sin(a) * r)
	}
	return new THREE.ShapeGeometry(s)
}

function floor(p: Parts, look: HangarLook) {
	p.geo(new THREE.PlaneGeometry(2 * half, 2 * half), placeEuler(0, 0, 0, -Math.PI / 2, 0, 0), look.floor)
	for (let i = 1; i < 2 * BAYS; i++) {
		const at = -half + (i * bay) / 2
		p.box(2 * half, 0.012, 0.07, placeY(0, 0.006, at), look.seam)
		p.box(0.07, 0.012, 2 * half, placeY(at, 0.006, 0), look.seam)
	}
	// The turntable: a low disc with a painted ring, and dashes on the floor round it
	p.geo(new THREE.CylinderGeometry(pad.radius, pad.radius, pad.height, 56), placeY(0, pad.height / 2, 0), look.pad)
	const flat = (y: number) => placeEuler(0, y, 0, -Math.PI / 2, 0, 0)
	p.geo(new THREE.RingGeometry(pad.ring[0], pad.ring[1], 72), flat(pad.height + 0.004), '#e0ae36')
	const dashes = 20
	for (let i = 0; i < dashes; i++) {
		const a = (i / dashes) * Math.PI * 2
		p.geo(
			new THREE.RingGeometry(pad.marks, pad.marks + 0.2, 5, 1, a, (Math.PI / dashes) * 1.1),
			flat(0.014),
			'#c9c6bd',
		)
	}
}

function roof(p: Parts, glow: Parts, look: HangarLook) {
	p.geo(new THREE.PlaneGeometry(2 * half, 2 * half), placeEuler(0, height, 0, Math.PI / 2, 0, 0), look.roof)
	const rise = TRUSS.high - TRUSS.low
	const step = bay / 2
	const brace = Math.hypot(step, rise)
	for (let i = 0; i <= BAYS; i++) {
		const z = -half + i * bay
		p.box(2 * half, 0.3, 0.3, placeY(0, TRUSS.low, z), look.steel)
		p.box(2 * half, 0.3, 0.3, placeY(0, TRUSS.high, z), look.steel)
		for (let j = 0; j < 2 * BAYS; j++) {
			const x = -half + (j + 0.5) * step
			const lean = Math.atan2(rise, step) * (j % 2 ? -1 : 1)
			p.box(brace, 0.16, 0.16, placeEuler(x, (TRUSS.low + TRUSS.high) / 2, z, 0, 0, lean), look.steel)
		}
	}
	// Lamps under the trusses: a cord, a tin shade and a bulb
	const cord = TRUSS.low - LAMP_Y
	for (let i = 0; i <= BAYS; i++) {
		for (let j = 1; j < BAYS; j++) {
			const x = -half + j * bay
			const z = -half + i * bay
			p.box(0.05, cord, 0.05, placeY(x, LAMP_Y + cord / 2, z), look.trim)
			p.geo(new THREE.ConeGeometry(0.75, 0.42, 12), placeY(x, LAMP_Y, z), look.trim)
			glow.geo(new THREE.CircleGeometry(0.6, 12), placeEuler(x, LAMP_Y - 0.215, z, Math.PI / 2, 0, 0), look.bulb)
			glow.geo(new THREE.SphereGeometry(0.17, 8, 6), placeY(x, LAMP_Y - 0.26, z), look.bulb)
		}
	}
}

function gate(p: Parts, look: HangarLook) {
	p.box(GATE.w, GATE.h, 0.2, onWall(0, 0, GATE.h / 2, 0.1), look.gate)
	const rib = shade(look.gate, 0.72)
	for (let y = 0.5; y < GATE.h; y += 1.05) p.box(GATE.w, 0.1, 0.3, onWall(0, 0, y, 0.12), rib)
	p.box(0.12, GATE.h, 0.34, onWall(0, 0, GATE.h / 2, 0.12), look.trim)
	// Its frame and the rail the leaves hang from
	for (const u of [-1, 1])
		p.box(0.4, GATE.h + 0.4, 0.5, onWall(0, (u * (GATE.w + 0.4)) / 2, GATE.h / 2 + 0.2, 0.25), look.steel)
	p.box(GATE.w + 1.6, 0.36, 0.5, onWall(0, 0, GATE.h + 0.2, 0.25), look.steel)
}

function windowAt(p: Parts, glow: Parts, look: HangarLook, k: number, u: number) {
	const { y, w, h } = WINDOW
	glow.box(w, h, 0.06, onWall(k, u, y, 0.03), look.glass)
	p.box(w + 0.3, 0.16, 0.2, onWall(k, u, y + h / 2, 0.1), look.steel)
	p.box(w + 0.5, 0.2, 0.32, onWall(k, u, y - h / 2, 0.14), look.steel)
	for (const s of [-1, 1]) p.box(0.16, h, 0.2, onWall(k, u + (s * w) / 2, y, 0.1), look.steel)
	for (let i = 1; i < 5; i++) p.box(0.07, h, 0.12, onWall(k, u - w / 2 + (i * w) / 5, y, 0.08), look.steel)
	p.box(w, 0.07, 0.12, onWall(k, u, y, 0.08), look.steel)
}

/** A banner on the wall with the nation's sign: the star, or the bar cross with its white rim. */
function banner(p: Parts, look: HangarLook, nation: Nation, k: number, u: number) {
	const w = 2.3
	const h = 3
	const y = 2.8
	p.box(w, h, 0.06, onWall(k, u, y, 0.42), look.cloth)
	p.box(w + 0.5, 0.1, 0.1, onWall(k, u, y + h / 2 + 0.03, 0.42), look.trim)
	if (nation === 'ussr') {
		p.geo(star(0.72), onWall(k, u, y + 0.2, 0.46), look.emblem)
		return
	}
	const arm = (len: number, wide: number, w0: number, color: string) => {
		p.box(len, wide, 0.02, onWall(k, u, y, w0), color)
		p.box(wide, len, 0.02, onWall(k, u, y, w0), color)
	}
	if (look.emblemRim) arm(1.56, 0.52, 0.46, look.emblemRim)
	arm(1.38, 0.34, 0.475, look.emblem)
}

const up = (m: THREE.Matrix4, x: number, y: number, z: number) =>
	m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z))

/** A wooden crate of side `s` standing on `m`, with two straps. */
function crate(p: Parts, m: THREE.Matrix4, s: number, color: string) {
	const h = s * 0.72
	p.box(s, h, s, up(m, 0, h / 2, 0), color)
	const strap = shade(color, 0.7)
	for (const f of [0.22, 0.78]) p.box(s + 0.05, 0.09, s + 0.05, up(m, 0, h * f, 0), strap)
}

function drum(p: Parts, m: THREE.Matrix4, color: string) {
	p.geo(new THREE.CylinderGeometry(0.31, 0.31, 0.92, 12), up(m, 0, 0.46, 0), color)
	for (const y of [0.3, 0.62])
		p.geo(new THREE.CylinderGeometry(0.325, 0.325, 0.045, 12), up(m, 0, y, 0), shade(color, 0.75))
}

type Prop = (p: Parts, look: HangarLook, rnd: () => number, m: THREE.Matrix4) => void
const pick = <T>(rnd: () => number, list: T[]) => list[Math.floor(rnd() * list.length)]

/** What can stand in a slot by the wall. `m` is the slot's middle on the floor, 1.6 m wide, z into the hall. */
const PROPS: Record<string, Prop> = {
	/** A crate or two, sometimes one on top and a small one in front. */
	crates(p, look, rnd, m) {
		const s = 1 + rnd() * 0.4
		const turn = new THREE.Matrix4().makeRotationY((rnd() - 0.5) * 0.4)
		const at = up(m, 0, 0, 1.1).multiply(turn)
		crate(p, at, s, pick(rnd, look.crates))
		if (rnd() < 0.6) crate(p, up(at, 0, s * 0.72, 0).multiply(turn), s * 0.78, pick(rnd, look.crates))
		if (rnd() < 0.5) crate(p, up(m, (rnd() - 0.5) * 0.6, 0, 2.2), 0.7, pick(rnd, look.crates))
	},
	drums(p, look, rnd, m) {
		const color = pick(rnd, look.drums)
		const n = 2 + Math.floor(rnd() * 3)
		for (let i = 0; i < n; i++)
			drum(
				p,
				up(m, (i % 2) * 0.68 - 0.34, 0, 0.8 + Math.floor(i / 2) * 0.68),
				i === 3 ? pick(rnd, look.drums) : color,
			)
	},
	/** A rack of shelves with boxes on them. */
	rack(p, look, rnd, m) {
		const w = 1.5
		const h = 2.3
		for (const x of [-1, 1])
			for (const z of [0.42, 0.95]) p.box(0.07, h, 0.07, up(m, (x * w) / 2, h / 2, z), look.steel)
		for (let i = 0; i < 4; i++) {
			const y = 0.3 + i * 0.64
			p.box(w, 0.05, 0.6, up(m, 0, y, 0.685), look.trim)
			let x = -w / 2 + 0.1
			while (x < w / 2 - 0.3) {
				const bw = 0.25 + rnd() * 0.3
				const bh = 0.2 + rnd() * 0.28
				if (rnd() < 0.8) p.box(bw, bh, 0.4, up(m, x + bw / 2, y + 0.025 + bh / 2, 0.68), pick(rnd, look.crates))
				x += bw + 0.06
			}
		}
	},
	/** A workbench with a toolbox and a vice. */
	bench(p, look, rnd, m) {
		p.box(1.5, 0.08, 0.75, up(m, 0, 0.88, 0.8), look.steel)
		for (const x of [-0.68, 0.68])
			for (const z of [0.5, 1.1]) p.box(0.08, 0.86, 0.08, up(m, x, 0.43, z), look.steel)
		p.box(1.4, 0.05, 0.65, up(m, 0, 0.25, 0.8), look.trim)
		p.box(0.5, 0.22, 0.28, up(m, -0.35, 1.03, 0.75), pick(rnd, look.drums))
		p.box(0.16, 0.2, 0.3, up(m, 0.45, 1.02, 0.95), look.trim)
		p.box(0.45, 0.3, 0.4, up(m, 0.2, 0.43, 0.8), pick(rnd, look.crates))
	},
	/** Spare road wheels laid in a pile. */
	wheels(p, look, rnd, m) {
		const n = 2 + Math.floor(rnd() * 3)
		for (let i = 0; i < n; i++) {
			const at = up(m, (rnd() - 0.5) * 0.12, 0.11 + i * 0.23, 1 + (rnd() - 0.5) * 0.12)
			p.geo(new THREE.CylinderGeometry(0.44, 0.44, 0.2, 14), at, '#1c1c1c')
			p.geo(new THREE.CylinderGeometry(0.3, 0.3, 0.215, 12), at, look.crates[0])
		}
		if (rnd() < 0.5) drum(p, up(m, 0.55, 0, 0.55), pick(rnd, look.drums))
	},
	/** A row of fuel cans. */
	cans(p, look, rnd, m) {
		const color = pick(rnd, look.drums)
		const n = 3 + Math.floor(rnd() * 3)
		for (let i = 0; i < n; i++) {
			const at = up(m, -0.6 + i * 0.26, 0, 0.6 + (rnd() - 0.5) * 0.08)
			p.box(0.17, 0.44, 0.34, up(at, 0, 0.22, 0), color)
			p.box(0.1, 0.05, 0.2, up(at, 0, 0.47, 0), shade(color, 0.7))
		}
		crate(p, up(m, 0.1, 0, 1.4), 0.8, pick(rnd, look.crates))
	},
	/** Shells standing in an open box. */
	shells(p, look, rnd, m) {
		p.box(1.2, 0.3, 0.5, up(m, 0, 0.15, 0.8), pick(rnd, look.crates))
		for (let i = 0; i < 6; i++) {
			const at = up(m, -0.45 + i * 0.18, 0, 0.8)
			p.geo(new THREE.CylinderGeometry(0.06, 0.065, 0.55, 8), up(at, 0, 0.5, 0), '#a8873c')
			p.geo(new THREE.ConeGeometry(0.06, 0.22, 8), up(at, 0, 0.885, 0), '#3c3f3a')
		}
	},
}
const TALL = ['crates', 'crates', 'drums', 'drums', 'rack', 'bench', 'wheels', 'cans', 'shells']
const LOW = ['drums', 'wheels', 'cans', 'shells', 'crates']

/** A heap in a corner of the hall: crates in three tiers with drums beside them. */
function heap(p: Parts, look: HangarLook, rnd: () => number, x: number, z: number) {
	const base = placeY(x, 0, z, Math.atan2(x, z) + (rnd() - 0.5) * 0.4)
	const s = 1.2
	for (let tier = 0; tier < 3; tier++)
		for (let i = 0; i < 3 - tier; i++)
			crate(
				p,
				up(base, (i - (2 - tier) / 2) * (s + 0.08), tier * s * 0.72, 0).multiply(
					new THREE.Matrix4().makeRotationY((rnd() - 0.5) * 0.2),
				),
				s,
				pick(rnd, look.crates),
			)
	for (let i = 0; i < 3; i++) drum(p, up(base, -1.4 + i * 0.7, 0, -1.3), pick(rnd, look.drums))
	crate(p, up(base, 1.3, 0, -1.5), 0.9, pick(rnd, look.crates))
}

function walls(p: Parts, glow: Parts, look: HangarLook, nation: Nation) {
	const rnd = random(look.seed)
	for (let k = 0; k < 4; k++) {
		p.box(2 * half, height - dado, 0.5, onWall(k, 0, (height + dado) / 2, -0.25), look.wall)
		p.box(2 * half, dado, 0.6, onWall(k, 0, dado / 2, -0.2), look.dado)
		p.box(2 * half, 0.14, 0.68, onWall(k, 0, dado, -0.2), look.trim)
		for (let i = 0; i <= BAYS; i++) p.box(0.7, height, 0.6, onWall(k, -half + i * bay, height / 2, 0.3), look.steel)
		for (let i = 0; i < BAYS; i++) {
			const u = -half + (i + 0.5) * bay
			windowAt(p, glow, look, k, u)
			const inGate = k === 0 && Math.abs(u) < bay
			if (inGate) continue
			// The banners hang beside the gate and in the middle of the side walls; only low things stand under them
			const flagged = k === 0 ? Math.abs(u) < 2 * bay : k % 2 === 1 && Math.abs(u) < bay
			if (flagged) banner(p, look, nation, k, u)
			// Three slots between the pillars; the ones in the corners belong to the heaps
			for (const slot of [-1, 0, 1]) {
				const at = u + slot * 1.75
				if (Math.abs(at) > half - 3.2 || rnd() < 0.08) continue
				PROPS[pick(rnd, flagged ? LOW : TALL)](p, look, rnd, onWall(k, at, 0, 0))
			}
		}
	}
	gate(p, look)
	for (const x of [-1, 1]) for (const z of [-1, 1]) heap(p, look, rnd, x * (half - 2.6), z * (half - 2.6))
}

/** Where the hall's lamps that really shine hang: four toward the corners, over the stores by the walls. */
export const HANGAR_LAMPS = [-1, 1].flatMap((x) =>
	[-1, 1].map((z) => new THREE.Vector3(x * 2 * bay, LAMP_Y - 0.4, z * 2 * bay)),
)

/**
 * One nation's hangar as two meshes: everything lit (a single geometry with vertex colours) and what glows (the
 * windows and the bulbs). The caller owns the group and calls `dispose` with it.
 */
export function buildHangar(nation: Nation): { group: THREE.Group; dispose: () => void } {
	const look: HangarLook = HANGAR.looks[nation]
	const lit = new Parts()
	const glow = new Parts()
	floor(lit, look)
	roof(lit, glow, look)
	walls(lit, glow, look, nation)

	const body = new THREE.Mesh(lit.build(), new THREE.MeshLambertMaterial({ vertexColors: true }))
	body.receiveShadow = true
	const lights = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
	const group = new THREE.Group()
	group.add(body, lights)
	return {
		group,
		dispose() {
			for (const m of [body, lights]) {
				m.geometry.dispose()
				m.material.dispose()
			}
		},
	}
}
