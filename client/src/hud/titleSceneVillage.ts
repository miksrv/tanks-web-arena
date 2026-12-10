import * as THREE from 'three'
import { TITLE_SCENE } from '@game/config'
import { MergedGeometryBuilder, placeEuler, placeY } from '@game/core/geometryBuilder'
import { mulberry32 } from '@game/core/noise'
import { riverZ, type Height } from './titleSceneBuild'

// The village beyond the river with its church, the bridge to it, and the hedgehogs on the hill of the main screen's scene (`titleSceneBuild.ts`)

const S = TITLE_SCENE
const V = S.villageLook

class Parts extends MergedGeometryBuilder {
	box(w: number, h: number, d: number, m: THREE.Matrix4, color: THREE.ColorRepresentation) {
		this.addTemp(new THREE.BoxGeometry(w, h, d), new THREE.Color(color), m)
	}

	geo(g: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.ColorRepresentation) {
		this.addTemp(g, new THREE.Color(color), m)
	}
}

const pick = <T>(rnd: () => number, list: readonly T[]) => list[Math.floor(rnd() * list.length)]

/** A gable roof `w` long (x), `d` deep (z) and `h` high, its eaves at y 0: a prism laid along x. */
function gable(w: number, d: number, h: number): THREE.BufferGeometry {
	const s = new THREE.Shape()
	s.moveTo(-d / 2, 0)
	s.lineTo(d / 2, 0)
	s.lineTo(0, h)
	s.closePath()
	return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(Math.PI / 2)
}

/**
 * A log house (izba) at (x, z): walls, a gable roof with overhanging eaves, a brick chimney, windows with carved
 * frames, lit from inside in the evening (on `glow`). A burnt one is the chimney and the stove left standing among
 * charred stumps of the walls. A fence runs along its front.
 */
function izba(
	p: Parts,
	glow: Parts,
	rnd: () => number,
	height: Height,
	x: number,
	z: number,
	rot: number,
	burnt: boolean,
) {
	const y = height(x, z) - 0.2
	const base = placeY(x, y, z, rot).scale(new THREE.Vector3(V.scale, V.scale, V.scale))
	const at = (dx: number, dy: number, dz: number, ry = 0) =>
		base
			.clone()
			.multiply(new THREE.Matrix4().makeTranslation(dx, dy, dz))
			.multiply(new THREE.Matrix4().makeRotationY(ry))
	const w = 6 + rnd() * 1.5
	const d = 5 + rnd() * 1
	const wh = 2.8 + rnd() * 0.3
	const chimney = (w / 2) * (rnd() < 0.5 ? -0.35 : 0.35)
	if (burnt) {
		p.box(1, 5 + rnd(), 1, at(chimney, 2.6, 0), pick(rnd, V.brick))
		p.box(1.8, 1, 1.5, at(chimney, 0.5, 0), V.stove)
		for (let i = 0; i < 9; i++) {
			const len = 1.5 + rnd() * 3.5
			const m = at((rnd() - 0.5) * w, 0.25 + rnd() * 0.4, (rnd() - 0.5) * d, rnd() * 3).multiply(
				new THREE.Matrix4().makeRotationZ((rnd() - 0.5) * 0.5),
			)
			p.box(len, 0.25, 0.25, m, V.charred)
		}
		// Stumps of the log walls round the corners
		for (const sx of [-1, 1])
			for (const sz of [-1, 1]) p.box(0.4, 0.6 + rnd() * 1.4, 0.4, at((sx * w) / 2, 0.5, (sz * d) / 2), V.charred)
	} else {
		const logs = pick(rnd, V.logs)
		p.box(w, wh, d, at(0, wh / 2, 0), logs)
		// The ends of the logs at the corners
		for (const sx of [-1, 1])
			for (const sz of [-1, 1])
				p.box(0.35, wh, 0.35, at((sx * (w + 0.2)) / 2, wh / 2, (sz * (d + 0.2)) / 2), V.logEnds)
		const roof = pick(rnd, V.roofs)
		p.geo(gable(w + 0.9, d + 1.1, 2.2 + rnd() * 0.4), at(0, wh, 0), roof)
		// The gable's boards
		for (const sx of [-1, 1]) p.geo(gable(0.08, d - 0.3, 2), at((sx * w) / 2, wh, 0), logs)
		p.box(0.8, 2.4, 0.8, at(chimney, wh + 1.4, 0.6), pick(rnd, V.brick))
		// Windows along the front (toward +z) and one in the gable: frames, and the light inside
		const n = 3
		for (let i = 0; i < n; i++) {
			const u = -w / 2 + ((i + 0.5) * w) / n
			p.box(1, 1.15, 0.12, at(u, 1.55, d / 2 + 0.04), V.frame)
			const lit = rnd() < V.litShare
			;(lit ? glow : p).box(0.72, 0.85, 0.08, at(u, 1.55, d / 2 + 0.08), lit ? V.light : V.dark)
		}
		for (const sx of [-1, 1]) {
			const lit = rnd() < V.litShare
			;(lit ? glow : p).box(0.08, 0.75, 0.62, at((sx * (w + 0.1)) / 2, 1.5, 0), lit ? V.light : V.dark)
		}
	}
	// A picket fence along the front, with gaps
	const fz = d / 2 + 3 + rnd() * 1.5
	for (let i = 0; i < 14; i++) {
		if (rnd() < 0.12) continue
		const u = -w / 2 - 1 + i * ((w + 2) / 13)
		p.box(0.12, 1.1 + rnd() * 0.2, 0.06, at(u, 0.55, fz), burnt ? V.charred : V.fence)
	}
	if (rnd() < 0.85) {
		p.box(w + 2, 0.08, 0.06, at(0, 0.4, fz), burnt ? V.charred : V.fence)
		p.box(w + 2, 0.08, 0.06, at(0, 0.85, fz), burnt ? V.charred : V.fence)
	}
	// A woodpile or a haystack beside it
	if (!burnt && rnd() < 0.6) {
		const side = rnd() < 0.5 ? -1 : 1
		p.geo(new THREE.ConeGeometry(1.4, 2.6, 7), at(side * (w / 2 + 2.5), 1.3, -d / 4), V.hay)
	}
}

/** A tent roof: a four-sided pyramid `w` wide and `h` high, its foot at y 0. */
const tent = (w: number, h: number) =>
	new THREE.ConeGeometry(w / Math.SQRT2, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0)

/** An onion dome `r` wide on its neck at y 0, with a cross on top. */
function onion(p: Parts, m: THREE.Matrix4, r: number, color: string, cross: string) {
	const pts: THREE.Vector2[] = []
	for (let i = 0; i <= 12; i++) {
		const t = i / 12
		// Swells out over the neck and draws in to a point
		const w = r * Math.sin(Math.PI * Math.min(1, t * 1.25)) * (1 - 0.65 * t ** 2) + r * 0.25 * (1 - t) ** 3
		pts.push(new THREE.Vector2(Math.max(0.02, w), t * r * 2.3))
	}
	p.geo(new THREE.LatheGeometry(pts, 10), m, color)
	const top = r * 2.3
	p.box(0.12, 1.4, 0.12, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, top + 0.6, 0)), cross)
	p.box(0.7, 0.1, 0.1, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, top + 0.85, 0)), cross)
}

/** The village church: a white nave and apse, a drum with an onion dome, a bell tower over the porch. */
function church(p: Parts, glow: Parts, height: Height) {
	const c = V.church
	const base = placeY(c.x, height(c.x, c.z) - 0.4, c.z, c.heading).scale(new THREE.Vector3(c.scale, c.scale, c.scale))
	const at = (dx: number, dy: number, dz: number) =>
		base.clone().multiply(new THREE.Matrix4().makeTranslation(dx, dy, dz))
	// The nave, along z; the apse at the back (−z), the bell tower at the front
	p.box(8, 7, 11, at(0, 3.5, 0), c.walls)
	p.geo(gable(11.6, 8.8, 2.6).rotateY(Math.PI / 2), at(0, 7, 0), c.roof)
	p.geo(new THREE.CylinderGeometry(3, 3, 5.5, 10, 1, false, 0, Math.PI), at(0, 2.75, -5.5), c.walls)
	p.geo(new THREE.SphereGeometry(3.05, 10, 4, 0, Math.PI, 0, Math.PI / 2), at(0, 5.5, -5.5), c.roof)
	// The drum and the dome over the middle of the nave
	p.geo(new THREE.CylinderGeometry(1.6, 1.7, 3, 10), at(0, 9.6, -0.5), c.walls)
	onion(p, at(0, 11.1, -0.5), 1.9, c.dome, c.cross)
	// The bell tower: two tiers, the open belfry, a tent roof with a small dome
	p.box(4.4, 10, 4.4, at(0, 5, 7.4), c.walls)
	p.box(3.6, 3.2, 3.6, at(0, 11.6, 7.4), c.walls)
	p.box(3.7, 1.6, 3.7, at(0, 11.8, 7.4), '#2a2624') // the belfry's openings, dark
	p.box(4, 0.3, 4, at(0, 13.3, 7.4), c.walls)
	p.geo(tent(3.8, 4), at(0, 13.4, 7.4), c.roof)
	onion(p, at(0, 17.2, 7.4), 0.7, c.dome, c.cross)
	// Tall windows down the sides, one with a candle's light
	for (const sx of [-1, 1])
		for (let i = 0; i < 3; i++) {
			const lit = sx === 1 && i === 1
			;(lit ? glow : p).box(0.08, 2, 0.8, at(sx * 4.03, 3.8, -3.5 + i * 3.5), lit ? V.light : V.dark)
		}
}

/**
 * The stone bridge on the street into the village: a humped deck from bank to bank over round arches, the piers
 * between them standing in the water, a parapet along each side.
 */
function bridge(p: Parts) {
	const b = S.bridge
	const r = S.ground.river
	const half = r.half + r.banks + 4
	const foot = S.ground.valley + 0.2
	const top = (u: number) => foot + b.rise * (1 - (u / half) ** 2)
	/** A strip under the deck's line, from `lift` over it down to `floor(u)`. */
	const strip = (lift: number, floor: (u: number) => number) => {
		const s = new THREE.Shape()
		const n = 24
		for (let i = 0; i <= n; i++) {
			const u = -half + (2 * half * i) / n
			if (i) s.lineTo(u, top(u) + lift)
			else s.moveTo(u, top(u) + lift)
		}
		for (let i = n; i >= 0; i--) {
			const u = -half + (2 * half * i) / n
			s.lineTo(u, floor(u))
		}
		s.closePath()
		return s
	}
	const body = strip(0, () => -r.depth)
	// The arches: openings from the river's bed up to a half circle under the deck
	let u = -(b.arches.reduce((sum, a) => sum + 2 * a, 0) + b.pier * (b.arches.length - 1)) / 2
	for (const a of b.arches) {
		const hole = new THREE.Path()
		hole.moveTo(u, -r.depth + 0.5)
		hole.lineTo(u, 0.4)
		hole.absarc(u + a, 0.4, a, Math.PI, 0, true)
		hole.lineTo(u + 2 * a, -r.depth + 0.5)
		hole.closePath()
		body.holes.push(hole)
		u += 2 * a + b.pier
	}
	// The shapes lie along x: turned to span the river (z), their thickness across it (x)
	const laid = (s: THREE.Shape, depth: number, x: number) =>
		new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 })
			.translate(0, 0, x - depth / 2)
			.rotateY(Math.PI / 2)
	const m = placeY(b.x, 0, riverZ(b.x))
	p.geo(laid(body, b.width, 0), m, b.stone)
	for (const side of [-1, 1])
		p.geo(
			laid(
				strip(0.9, (v) => top(v)),
				0.45,
				(side * (b.width - 0.45)) / 2,
			),
			m,
			b.parapet,
		)
}

/** Czech hedgehogs: three crossed beams. */
function hedgehogs(p: Parts, rnd: () => number, height: Height) {
	for (let i = 0; i < 6; i++) {
		const x = 22 + i * 7 + (rnd() - 0.5) * 3
		const z = -12 - i * 2 + (rnd() - 0.5) * 3
		const y = height(x, z) + 0.75
		const r = rnd() * 3
		for (const [rx, ry] of [
			[0, 0],
			[0.78, 0],
			[0.78, 1.57],
		])
			p.box(0.16, 2.4, 0.16, placeEuler(x, y, z, rx, ry + r, rx ? 0 : 0.78), '#3a3632')
	}
}

/** The village, the bridge and the hedgehogs: one lit mesh, and one of the windows' light. */
export function village(height: Height): THREE.Group {
	const rnd = mulberry32(S.seed + 9)
	const p = new Parts()
	const glow = new Parts()
	for (const [x, z, rot, burnt] of S.village) izba(p, glow, rnd, height, x, z, rot, burnt)
	church(p, glow, height)
	bridge(p)
	hedgehogs(p, rnd, height)
	const lit = new THREE.Mesh(p.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
	lit.castShadow = lit.receiveShadow = true
	const windows = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
	const group = new THREE.Group()
	group.add(lit, windows)
	return group
}
