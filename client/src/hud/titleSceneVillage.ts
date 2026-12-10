import * as THREE from 'three'
import { TITLE_SCENE } from '@game/config'
import { MergedGeometryBuilder, placeEuler, placeY } from '@game/core/geometryBuilder'
import { mulberry32 } from '@game/core/noise'
import { BuildingBuilder, type BuildContext } from '@game/world/buildings/builder'
import { woodChurch } from '@game/world/buildings/village'
import type { Terrain } from '@game/world/terrain'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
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

/**
 * The village church: the game's own wooden tent church (`woodChurch`), built on flat ground at the origin with no
 * colliders, then set on the hill's ground at its place, larger than life like the houses. One window lit from inside.
 */
function church(height: Height): THREE.Group {
	const c = V.church
	const b = new BuildingBuilder()
	const flat = { height: () => 0, season: 'autumn', kit: { trim: c.trim } } as unknown as Terrain
	const ctx: BuildContext = {
		t: flat,
		b,
		rnd: () => 0.5, // a fixed scene: nothing in it is rolled
		look: () => 0.5,
		place: () => undefined, // no colliders in a picture
		list: [],
		structure: (_m, build) => build(),
		rubble: false,
	}
	woodChurch(ctx, 0, 0, 0)
	const parts = b.buildSectors()
	const geo = parts.length === 1 ? parts[0] : mergeGeometries(parts)
	if (geo !== parts[0]) for (const g of parts) g.dispose()
	const m = placeY(c.x, height(c.x, c.z) - 0.2, c.z, c.heading).scale(new THREE.Vector3(c.scale, c.scale, c.scale))
	const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
	body.castShadow = body.receiveShadow = true
	// The window on the camera's side (−x of the church), just over the dark one `woodChurch` draws
	const glow = new THREE.Mesh(
		new THREE.BoxGeometry(0.06, 1.6, 0.7).translate(-3.47, 2.5, 0.5),
		new THREE.MeshBasicMaterial({ color: V.light, toneMapped: false }),
	)
	const group = new THREE.Group()
	group.add(body, glow)
	group.applyMatrix4(m)
	return group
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
	bridge(p)
	hedgehogs(p, rnd, height)
	const lit = new THREE.Mesh(p.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
	lit.castShadow = lit.receiveShadow = true
	const windows = new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
	const group = new THREE.Group()
	group.add(lit, windows, church(height))
	return group
}
