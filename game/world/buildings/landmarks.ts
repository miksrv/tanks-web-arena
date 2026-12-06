import * as THREE from 'three'
import { FORD, ROAD_LOOK, ROADS } from '../../config'
import { UNIT_SCALE } from '../../core/math'
import { mulberry32 } from '../../core/noise'
import { PALETTE, WATER_LEVEL, type Crossing, type Terrain } from '../terrain'
import type { RoadExit } from '../terrain/roads'
import { ALL_STATES, C, groundUnder, STATE_BIT, type BuildContext } from './builder'
import { tilted } from './houses'

/**
 * Road bridge: deck on piers with abutments at both ends, a stone parapet or a timber rail, the roadway on the deck.
 * A destructible structure whose states are drawn by hand: hit, it loses parapets and gets scorched; broken, most of
 * the parapet is gone and the deck is holed but still carries a tank; destroyed, the whole deck is down (nothing on
 * it carries a tank any more): the end spans hang from the abutments into the river, the middle ones lie on the bed
 * and the middle piers are stumps.
 */
export function bridge(ctx: BuildContext, c: Crossing) {
	ctx.structure(c.style === 'stone' ? 'stone' : 'wood', () => bridgeStates(ctx, c), c)
}

function bridgeStates(ctx: BuildContext, c: Crossing) {
	const { t, b } = ctx
	const rnd = mulberry32(Math.floor(c.x * 31.7 + c.z * 17.3) ^ 0x2545f491)
	const rot = Math.atan2(-c.nz, c.nx) // builder's local x axis along the bridge normal
	const stone = c.style === 'stone'
	const L = c.half
	const hw = c.hw
	const H = c.h
	const at = (along: number, across: number): [number, number] => [
		c.x + c.nx * along - c.nz * across,
		c.z + c.nz * along + c.nx * across,
	]
	const S = STATE_BIT
	const standing = S[4] | S[3] | S[2]
	const deck = stone ? C.concrete : C.plank
	const road = new THREE.Color(ROAD_LOOK.colors[t.season].road)
	const scorch = C.rubble.clone().multiplyScalar(0.35)
	b.mask = ALL_STATES
	for (const s of [-1, 1]) {
		const [x, z] = at(s * (L + 1), 0)
		b.box(3, 6, 2 * hw + 1, stone ? C.stone : C.timber, x, H - 3.8, z, rot) // abutment
		// The roadway runs on from the deck onto the embankment, where the road's own ribbon takes it over
		const [rx, rz] = at(s * (L + 1.5), 0)
		b.box(3, 0.06, ROAD_LOOK.half * 2, road, rx, H + 0.03, rz, rot)
	}
	// The deck in spans: all of them go when the bridge is destroyed
	const n = Math.max(3, Math.round((2 * L) / 7))
	const span = (2 * L) / n
	for (let i = 0; i < n; i++) {
		const along = -L + span * (i + 0.5)
		const [x, z] = at(along, 0)
		b.mask = standing
		b.box(span + 0.02, 0.8, 2 * hw, deck, x, H - 0.4, z, rot)
		b.box(span + 0.02, 0.06, ROAD_LOOK.half * 2, road, x, H + 0.03, z, rot)
	}
	// What a hit and a heavier one leave on the deck: scorch marks, then holes
	for (const [st, count] of [
		[3, 2],
		[2, 5],
	] as const) {
		b.mask = st === 3 ? S[3] | S[2] : S[2]
		for (let k = 0; k < count; k++) {
			const [x, z] = at((rnd() - 0.5) * 1.6 * L, (rnd() - 0.5) * (hw * 1.2))
			const r = 1.2 + rnd() * 1.6
			b.box(r, 0.05, r * (0.6 + rnd() * 0.6), scorch, x, H + 0.07, z, rot + rnd())
		}
	}
	// Destroyed: each end span hangs from its abutment down into the river; the wreck of the middle lies on the bed
	b.mask = S[1]
	for (const s of [-1, 1]) {
		const tilt = 0.55
		const reach = span * 0.9
		const mid = s * (L - (reach / 2) * Math.cos(tilt))
		const [x, z] = at(mid, 0)
		const y = H - 0.4 - (reach / 2) * Math.sin(tilt)
		b.shape(new THREE.BoxGeometry(reach, 0.8, 2 * hw), deck, tilted(x, y, z, rot, s * tilt))
	}
	for (let k = 0; k < n; k++) {
		const [x, z] = at((rnd() - 0.5) * 1.4 * L, (rnd() - 0.5) * hw * 1.6)
		const g = t.ground(x, z)
		b.shape(
			new THREE.BoxGeometry(span * (0.5 + rnd() * 0.5), 0.8, 2 * hw * (0.4 + rnd() * 0.4)),
			deck,
			tilted(x, g + 0.2, z, rot + (rnd() - 0.5), (rnd() - 0.5) * 0.6),
		)
	}
	// Piers down to the river bed; the middle ones are stumps once the bridge is down
	const piers = Math.max(2, Math.round(L / 8))
	for (let i = -piers + 1; i <= piers - 1; i++) {
		const along = (i * L) / piers
		const [x, z] = at(along, 0)
		const g = t.ground(x, z) - 0.5
		const ph = H - 0.8 - g
		if (ph <= 0) continue
		const middle = Math.abs(along) < L - span
		const stump = ph * (0.3 + rnd() * 0.3)
		for (const [mask, h] of middle
			? ([
					[standing, ph],
					[S[1], stump],
				] as const)
			: ([[ALL_STATES, ph]] as const)) {
			b.mask = mask
			if (stone) {
				b.box(2.4, h, 2 * hw - 1, C.stone, x, g + h / 2, z, rot)
				continue
			}
			for (const s of [-1, 1]) {
				const [px, pz] = at(along, s * (hw - 1))
				b.box(0.6, h, 0.6, C.timber, px, g + h / 2, pz, rot)
			}
		}
	}
	// Parapets or rails in lengths: every hit takes some of them away, the deck takes the rest down with it
	const lengths = Math.max(4, Math.round((2 * L) / 5))
	const piece = (2 * L) / lengths
	for (const s of [-1, 1]) {
		for (let k = 0; k < lengths; k++) {
			const along = -L + piece * (k + 0.5)
			const r = rnd()
			b.mask = S[4] | (r < 0.7 ? S[3] : 0) | (r < 0.35 ? S[2] : 0)
			const [x, z] = at(along, s * (hw - 0.3))
			if (stone) {
				b.box(piece + 0.02, 1.0, 0.5, C.stone, x, H + 0.5, z, rot)
				continue
			}
			b.box(piece + 0.02, 0.12, 0.14, C.timber, x, H + 1.05, z, rot)
			const [px, pz] = at(along - piece / 2 + 0.3, s * (hw - 0.3))
			b.box(0.22, 1.1, 0.22, C.timber, px, H + 0.55, pz, rot)
		}
	}
	b.mask = null
}

/** The colour of a ford's shallow water: the river's, toward the beach's sand, a shade lighter. */
export function fordTint(t: Terrain): THREE.Color {
	const ground = PALETTE[t.season]
	return new THREE.Color(ground.water)
		.lerp(new THREE.Color(ground.sand), FORD.shallowWater)
		.offsetHSL(0, 0, FORD.lighter)
}

/** (across the river, along it) → world, at a crossing. */
function fordFrame(c: Crossing) {
	return (a: number, s: number): [number, number] => [c.x + c.nx * a - c.nz * s, c.z + c.nz * a + c.nx * s]
}

/**
 * The fords' shallow water: a light, see-through sheet just over the river's own water across each ford, its edges
 * along the river wavering and fading into the deep water. One mesh for all of them; null on a map with none.
 */
export function fordShallows(t: Terrain): THREE.Mesh | null {
	const fords = t.crossings.filter((c) => c.kind === 'ford')
	if (!fords.length) return null
	const tint = fordTint(t)
	const pos: number[] = []
	const col: number[] = []
	const idx: number[] = []
	const w = t.riverWidth / 2 + 6
	const NA = 16
	const NS = 8
	for (const c of fords) {
		const at = fordFrame(c)
		const wobble = (k: number) => Math.sin(c.x * 0.37 + c.z * 0.11 + k * 2.3)
		const first = pos.length / 3
		for (let i = 0; i <= NA; i++) {
			const a = -w + (2 * w * i) / NA
			const edge = FORD.edge + wobble(i) * 1.2
			for (let j = 0; j <= NS; j++) {
				const s = edge * (-1 + (2 * j) / NS)
				const [x, z] = at(a, s)
				pos.push(x, WATER_LEVEL + 0.04, z)
				const fade = Math.min(1, (edge - Math.abs(s)) / FORD.fade)
				col.push(tint.r, tint.g, tint.b, FORD.shallowOpacity * fade * fade * (3 - 2 * fade))
			}
		}
		for (let i = 0; i < NA; i++)
			for (let j = 0; j < NS; j++) {
				const v = first + i * (NS + 1) + j
				idx.push(v, v + 1, v + NS + 1, v + 1, v + NS + 2, v + NS + 1)
			}
	}
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
	geo.setIndex(idx)
	geo.computeVertexNormals()
	const material = new THREE.MeshStandardMaterial({
		vertexColors: true,
		transparent: true,
		depthWrite: false,
		roughness: 0.4,
		metalness: 0.1,
		side: THREE.DoubleSide,
	})
	const mesh = new THREE.Mesh(geo, material)
	mesh.receiveShadow = true
	// Over the river's water, itself see-through
	mesh.renderOrder = 1
	return mesh
}

/** Concrete pillbox: a squat box with a firing slit toward `rot`, sunk a little into the ground. */
export function bunker(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('concrete', () => {
		const { t, b } = ctx
		const y = t.height(x, z) - 0.7
		const w = 7
		const d = 5.5
		const h = 2.4
		const front = d / 2 + 0.03
		// A box turned by `rot` has its depth axis along the heading (sin rot, cos rot): the slit sits on that face
		b.box(w, h, d, C.concrete, x, y + h / 2, z, rot)
		b.box(w + 0.8, 0.4, d + 0.8, C.stone, x, y + h + 0.2, z, rot)
		b.box(3.2, 0.35, 0.1, C.window, x + Math.sin(rot) * front, y + h * 0.65, z + Math.cos(rot) * front, rot) // slit
		ctx.place('bunker', x, z, w + 0.8, d + 0.8, rot, y, h + 0.4)
	})
}

/**
 * The closed tunnel a road ends at: a stone portal in the mountainside with shut steel gates. Not built where the
 * rim behind it is too low to hold a tunnel (a coast's corner).
 */
export function tunnel(ctx: BuildContext, [ax, az, x, z]: RoadExit) {
	const { t, b } = ctx
	const T = ROADS.tunnel
	const l = Math.hypot(x - ax, z - az) || 1
	const ux = (x - ax) / l
	const uz = (z - az) / l
	const y = t.ground(x - ux * 4, z - uz * 4) - 0.3
	if (t.ground(x + ux * T.behind, z + uz * T.behind) - y < T.minRise) return
	// A box turned by `rot` has its depth along the road and its width across it
	const rot = Math.atan2(ux, uz)
	const at = (along: number, across: number): [number, number] => [
		x + ux * along + uz * across,
		z + uz * along - ux * across,
	]
	const w = T.width
	const h = T.height
	for (const s of [-1, 1]) {
		const [px, pz] = at(0, s * (w / 2 + 1.2))
		b.box(2.4, h + 2.6, 3.4, C.stone, px, y + (h + 2.6) / 2, pz, rot) // pier
		// The shoulders of the arch
		const [cx, cz] = at(-0.1, s * (w / 2 - 0.6))
		b.box(1.3, 1.3, 3.2, C.concrete, cx, y + h - 0.5, cz, rot)
		// A gate leaf with its cross bars
		const [gx, gz] = at(-0.5, s * (w / 4))
		b.box(w / 2 - 0.08, h - 0.2, 0.24, C.slate, gx, y + (h - 0.2) / 2, gz, rot)
		for (const k of [0.2, 0.5, 0.8]) {
			const [bx, bz] = at(-0.68, s * (w / 4))
			b.box(w / 2 - 0.3, 0.3, 0.14, C.rubble, bx, y + h * k, bz, rot)
		}
	}
	b.box(w + 4.8, 2.6, 3.4, C.stone, x, y + h + 1.3, z, rot) // lintel
	b.box(w + 5.6, 0.5, 4, C.concrete, x, y + h + 2.85, z, rot) // coping
	b.box(1.6, 1.1, 3.6, C.concrete, x, y + h + 0.45, z, rot) // keystone
	b.box(w, h, 0.5, C.window, x + ux * 0.6, y + h / 2, z + uz * 0.6, rot) // the dark behind the gates
	ctx.place('bunker', x, z, w + 4.8, 3.4, rot, y, h + 3.1)
}

/** Windmill: a tapered timber tower with a cap and four sails, facing `rot`. */
export function windmill(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('wood', () => {
		const { t, b } = ctx
		const y = groundUnder(t, x, z, 6, 6, rot) - 0.3
		const h = 9
		const fx = Math.sin(rot)
		const fz = Math.cos(rot)
		b.shape(
			new THREE.CylinderGeometry(2.0, 3.0, h, 8),
			C.timber,
			new THREE.Matrix4().makeTranslation(x, y + h / 2, z),
		)
		b.shape(new THREE.ConeGeometry(2.4, 2.2, 8), C.roofGrey, new THREE.Matrix4().makeTranslation(x, y + h + 1.1, z))
		b.box(0.5, 0.6, 1.0, C.window, x, y + 2.5, z, rot)
		const hx = x + fx * 2.6
		const hz = z + fz * 2.6
		const hy = y + h + 0.3
		const axle = new THREE.Matrix4().compose(
			new THREE.Vector3(x + fx * 1.3, hy, z + fz * 1.3),
			new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, rot, 0, 'YXZ')),
			UNIT_SCALE,
		)
		b.shape(new THREE.CylinderGeometry(0.2, 0.2, 2.8, 6), C.timber, axle)
		for (let k = 0; k < 4; k++) {
			const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot, (k * Math.PI) / 2 + 0.4, 'YXZ'))
			const off = new THREE.Vector3(0, 4.0, 0).applyQuaternion(q)
			const sail = new THREE.Matrix4().compose(
				new THREE.Vector3(hx + off.x, hy + off.y, hz + off.z),
				q,
				UNIT_SCALE,
			)
			b.shape(new THREE.BoxGeometry(0.9, 8, 0.12), C.plank, sail)
		}
		ctx.place('mill', x, z, 6, 6, rot, y, h + 2)
	})
}
