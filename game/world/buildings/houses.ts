import * as THREE from 'three'
import { BUILDING_KIT, STRUCTURES, type Material } from '../../config'
import { C, footprintClear, groundUnder, type BuildContext } from './builder'
import { ends, gable, gambrel, rafters } from './roofs'

// The village houses and barns. The game has several forms of each (BUILDING_KIT.houseForms / barnForms); a map
// builds only the few its kit rolled, so one map's villages do not look like the next one's. The main box of every
// form is the same w × d (the collider, and the size the village layout keeps clear); what a form adds (a porch, a
// wing, a lean-to) gets a collider of its own and is left out where it would stand on a road or in water.

/** Local (lx, lz) → world for a box turned by `rot` (the builder's convention): x across the ridge, z along it. */
export function boxFrame(x: number, z: number, rot: number) {
	const c = Math.cos(rot)
	const s = Math.sin(rot)
	return (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c]
}

/** What the map's houses are built of: logs, stone (a mountain pass) or brick and plaster. */
export function houseMaterial(ctx: BuildContext): Material {
	const wall = STRUCTURES.houseStyle[ctx.t.archetype][0]
	return wall === 'log' || wall === 'logDark' ? 'wood' : wall === 'stone' ? 'stone' : 'brick'
}

/** A roof colour: under snow in winter, else the colour a little lighter or darker by the house. */
export function roofColor(ctx: BuildContext, base: THREE.Color): THREE.Color {
	if (ctx.t.season === 'winter') return C.snow
	return base.clone().multiplyScalar(1 + (ctx.look() - 0.5) * 2 * BUILDING_KIT.roofTone)
}

/** A hipped roof over a w × d box, its eaves at y: four slopes up to a ridge along the longer side. */
export function hipRoof(w: number, h: number, d: number): THREE.BufferGeometry {
	const hw = w / 2
	const hd = d / 2
	const ridge = Math.max(0, hd - hw) // half length of the ridge (a pyramid when the box is square)
	const c = [
		[-hw, 0, -hd],
		[hw, 0, -hd],
		[hw, 0, hd],
		[-hw, 0, hd],
		[0, h, -ridge],
		[0, h, ridge],
	]
	const tris = [
		[0, 4, 1], // the two ends
		[2, 5, 3],
		[1, 4, 5], // the two long slopes
		[1, 5, 2],
		[3, 5, 4],
		[3, 4, 0],
		[0, 1, 2], // closed underneath
		[0, 2, 3],
	]
	const pos: number[] = []
	const a = new THREE.Vector3()
	const b = new THREE.Vector3()
	const n = new THREE.Vector3()
	tris.forEach(([i, j, k], t) => {
		a.set(c[j][0] - c[i][0], c[j][1] - c[i][1], c[j][2] - c[i][2])
		b.set(c[k][0] - c[i][0], c[k][1] - c[i][1], c[k][2] - c[i][2])
		// Slopes face up, the floor down
		const up = n.crossVectors(a, b).y > 0
		const order = up === t < 6 ? [i, j, k] : [i, k, j]
		for (const v of order) pos.push(...c[v])
	})
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.computeVertexNormals()
	return geo
}

/** A matrix: at (x, y, z), turned `rot` about the vertical, then tilted `roll` about the box's own depth axis. */
export const tilted = (x: number, y: number, z: number, rot: number, roll: number) =>
	new THREE.Matrix4().makeRotationY(rot).multiply(new THREE.Matrix4().makeRotationZ(roll)).setPosition(x, y, z)

export interface Body {
	x: number
	z: number
	rot: number
	w: number
	d: number
	y: number
	h: number
	at: (lx: number, lz: number) => [number, number]
	/** How far the wall's face stands out of the box (the log ends of a log house). */
	skin: number
}

/** Windows with light frames on both long sides at height `wy`, `n` a side. */
export function windows(ctx: BuildContext, m: Body, n: number, wy: number, size = 0.9, trim = true) {
	const { b } = ctx
	for (const side of [1, -1]) {
		for (let k = 0; k < n; k++) {
			const lz = n === 1 ? 0 : (k / (n - 1) - 0.5) * m.d * 0.62
			const [wx, wz] = m.at(side * (m.w / 2 + m.skin + (trim ? 0.06 : 0.04)), lz)
			b.box(0.05, size, size * 0.85, C.window, wx, m.y + wy, wz, m.rot)
			if (!trim) continue
			// The frame in the map's trim colour, a sill under it
			const [fx, fz] = m.at(side * (m.w / 2 + m.skin + 0.02), lz)
			b.box(0.05, size + 0.3, size * 0.85 + 0.3, C[ctx.t.kit.trim], fx, m.y + wy, fz, m.rot)
			const [sx, sz] = m.at(side * (m.w / 2 + m.skin + 0.1), lz)
			b.box(0.2, 0.08, size * 0.85 + 0.44, C.trim, sx, m.y + wy - size / 2 - 0.16, sz, m.rot)
		}
	}
}

/**
 * The walls of the main box. Log houses are laid in courses, every other one longer along one side and the rest
 * along the other, so the log ends cross at the corners; other styles are a plain box.
 */
export function walls(ctx: BuildContext, m: Body, color: THREE.Color, logs: boolean) {
	const { b } = ctx
	if (!logs) {
		b.box(m.w, m.h, m.d, color, m.x, m.y + m.h / 2, m.z, m.rot)
		return
	}
	const n = BUILDING_KIT.logCourses
	const hc = m.h / n
	const dark = color.clone().multiplyScalar(0.86)
	for (let i = 0; i < n; i++) {
		const odd = i % 2 === 1
		const y = m.y + hc * (i + 0.5)
		b.box(m.w + (odd ? 0.4 : 0), hc, m.d + (odd ? 0 : 0.4), odd ? dark : color, m.x, y, m.z, m.rot)
	}
}

type At = (lx: number, lz: number) => [number, number]

/**
 * The gable ends of a roof `rw` wide, `rh` high and `rd` long whose eaves are at `y0`: a wall-coloured triangle set
 * into each end of the roof prism (the roof's edge shows round it as the barge boards), with a small attic window.
 */
export function gables(
	ctx: BuildContext,
	at: At,
	rot: number,
	color: THREE.Color,
	y0: number,
	[rw, rh, rd]: [number, number, number],
) {
	const { b } = ctx
	const k = 0.84
	for (const end of [1, -1]) {
		const [gx, gz] = at(0, end * (rd / 2 + 0.01))
		b.prism(rw * k, rh * k, 0.08, color, gx, y0 + 0.02, gz, rot)
		const [wx, wz] = at(0, end * (rd / 2 + 0.06))
		b.box(0.6, 0.6, 0.06, C.window, wx, y0 + rh * 0.3, wz, rot)
	}
}

/** A brick chimney with a cap, its foot at `y0`. */
export function chimney(ctx: BuildContext, x: number, y0: number, z: number, rot: number, h: number) {
	ctx.b.box(0.65, h, 0.65, C.brickDark, x, y0 + h / 2, z, rot)
	ctx.b.box(0.85, 0.14, 0.85, C.stone, x, y0 + h + 0.05, z, rot)
}

type YardThing = (ctx: BuildContext, x: number, z: number, y: number, rot: number) => void
export const turned = (x: number, y: number, z: number, rot: number) =>
	new THREE.Matrix4().makeRotationY(rot).setPosition(x, y, z)

/** What stands in a yard (BUILDING_KIT.yard): each map has a few of these kinds. */
const YARD: YardThing[] = [
	// A woodpile under a plank cover
	(ctx, x, z, y, rot) => {
		ctx.b.box(2.6, 1.1, 0.9, C.timber, x, y + 0.55, z, rot)
		ctx.b.box(2.9, 0.1, 1.2, C.roofGrey, x, y + 1.2, z, rot)
		ctx.place('wall', x, z, 2.6, 0.9, rot, y, 1.2)
	},
	// An outhouse
	(ctx, x, z, y, rot) => {
		ctx.b.box(1.2, 2.1, 1.2, C.plank, x, y + 1.05, z, rot)
		ctx.b.shape(new THREE.BoxGeometry(1.6, 0.1, 1.5), roofColor(ctx, C.roofGrey), tilted(x, y + 2.25, z, rot, 0.25))
		ctx.b.box(0.06, 1.7, 0.7, C.timber, x + 0.62 * Math.cos(rot), y + 0.9, z - 0.62 * Math.sin(rot), rot)
		ctx.place('barn', x, z, 1.2, 1.2, rot, y, 2.3)
	},
	// A root cellar: an earth mound with a plank front
	(ctx, x, z, y, rot) => {
		const mound = new THREE.SphereGeometry(1, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.2, 1.5, 2.6)
		ctx.b.shape(mound, ctx.t.season === 'winter' ? C.snow : C.earth, turned(x, y, z, rot))
		ctx.b.box(1.5, 1.5, 0.3, C.plank, x + 2.5 * Math.sin(rot), y + 0.75, z + 2.5 * Math.cos(rot), rot)
		ctx.place('wall', x, z, 3.4, 4.2, rot, y, 1.3)
	},
	// A small shed with a single slope
	(ctx, x, z, y, rot) => {
		ctx.b.box(2.6, 2, 2.2, C.plank, x, y + 1, z, rot)
		ctx.b.shape(new THREE.BoxGeometry(3.1, 0.12, 2.7), roofColor(ctx, C.roofGrey), tilted(x, y + 2.25, z, rot, 0.2))
		ctx.b.box(0.06, 1.7, 0.9, C.timber, x + 1.32 * Math.cos(rot), y + 0.9, z - 1.32 * Math.sin(rot), rot)
		ctx.place('barn', x, z, 2.6, 2.2, rot, y, 2.4)
	},
	// A cart: a box on two wheels
	(ctx, x, z, y, rot) => {
		ctx.b.box(1.5, 0.6, 2.6, C.plank, x, y + 0.95, z, rot)
		for (const s of [-1, 1]) {
			const wheel = new THREE.CylinderGeometry(0.6, 0.6, 0.12, 8).rotateZ(Math.PI / 2)
			ctx.b.shape(
				wheel,
				C.timber,
				turned(x + s * 0.85 * Math.cos(rot), y + 0.6, z - s * 0.85 * Math.sin(rot), rot),
			)
		}
		ctx.place('wall', x, z, 1.7, 2.6, rot, y, 1.3)
	},
	// A table and a bench
	(ctx, x, z, y, rot) => {
		ctx.b.box(1.8, 0.1, 0.8, C.plank, x, y + 0.75, z, rot)
		ctx.b.box(0.15, 0.75, 0.6, C.timber, x, y + 0.37, z, rot)
		ctx.b.box(1.8, 0.08, 0.3, C.plank, x - 0.8 * Math.sin(rot), y + 0.45, z - 0.8 * Math.cos(rot), rot)
	},
]

/** One of the map's yard things beside the house, where there is room for it. */
function yard(ctx: BuildContext, m: Body) {
	const kinds = ctx.t.kit.yard
	if (ctx.look() > BUILDING_KIT.yardChance) return
	const kind = kinds[Math.floor(ctx.look() * kinds.length)]
	const side = ctx.look() < 0.5 ? 1 : -1
	const [x, z] = m.at(side * (m.w / 2 + 6.5 + ctx.look() * 1.5), (ctx.look() - 0.5) * m.d)
	const rot = m.rot + (ctx.look() - 0.5) * 0.5
	if (!footprintClear(ctx.t, x, z, 4.4, 4.4, rot)) return
	if (ctx.list.some((o) => o.box.pushCircle(x, z, 2.6, scratch))) return
	YARD[kind](ctx, x, z, ctx.t.height(x, z) - 0.15, rot)
}

/**
 * A stone footing under the walls. Under logs its top stays below the first course's (whose height depends on the
 * wall's), never in its plane: two faces in one plane flicker.
 */
export function footing(ctx: BuildContext, m: Body) {
	const top = m.skin > 0 ? 0.42 : 0.5
	ctx.b.box(m.w + 0.24, 0.6, m.d + 0.24, C.stone, m.x, m.y + top - 0.3, m.z, m.rot)
}

/** A plank door on the gable end at lz = `end` × d / 2. */
export function door(ctx: BuildContext, m: Body, end: number, wide = 1, tall = 2) {
	const [dx, dz] = m.at(0, end * (m.d / 2 + m.skin + 0.04))
	ctx.b.box(wide, tall, 0.06, C.timber, dx, m.y + 0.3 + tall / 2, dz, m.rot)
}

const scratch = { x: 0, z: 0 }

/** Whether an added part (a porch, a wing, a lean-to) may stand there: dry, off the roads, into no other building. */
export function annex(ctx: BuildContext, x: number, z: number, w: number, d: number, rot: number): boolean {
	if (!footprintClear(ctx.t, x, z, w, d, rot)) return false
	// The house it belongs to is the last collider placed: the part leans on that one
	const others = ctx.list.slice(0, -1)
	return !others.some((o) => o.box.pushCircle(x, z, Math.max(w, d) / 2, scratch))
}

/** A dwelling in the map's house style, in one of the forms its kit holds. */
export function dwelling(ctx: BuildContext, x: number, z: number, rot: number) {
	// The yard's shed or woodpile stands apart: not a part of the house, it outlasts it
	const built: { m?: Body } = {}
	ctx.structure(houseMaterial(ctx), () => {
		const { t, b, rnd } = ctx
		const w = 5 + rnd() * 2.5
		const d = 6 + rnd() * 3
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const forms = t.kit.houseForms
		const form = forms[Math.floor(ctx.look() * forms.length)]
		// Form 8 has its rooms over a stone store
		const h = form === 8 ? 4.2 : 2.8
		const [wallKey, roofKey] = STRUCTURES.houseStyle[t.archetype]
		const wall = C[wallKey]
		const roof = roofColor(ctx, C[roofKey])
		const logs = wallKey === 'log' || wallKey === 'logDark'
		const m: Body = { x, z, rot, w, d, y, h, at: boxFrame(x, z, rot), skin: logs ? 0.2 : 0 }
		footing(ctx, m)
		if (form === 8) {
			b.box(w + 0.1, 1.5, d + 0.1, C.stone, x, y + 0.75, z, rot)
			walls(ctx, { ...m, y: y + 1.5, h: h - 1.5 }, wall, logs)
		} else walls(ctx, m, wall, logs)
		// The roof: hipped (form 2), a gambrel over an attic (form 7), else a gable along the depth with the wall running up into its ends
		if (form === 2) b.shape(hipRoof(w + 1.1, 2.1, d + 1.1), roof, turned(x, y + h, z, rot))
		else if (form === 7) {
			const p = gambrel(w + 0.9, 2.8)
			b.profile(p, d + 0.8, roof, x, y + h - 0.05, z, rot)
			ends(ctx, m.at, rot, wall, y + h - 0.05, p, d + 0.8)
			for (const end of [1, -1]) {
				const [ax, az] = m.at(0, end * (d / 2 + 0.47))
				b.box(1.2, 1.1, 0.06, C[t.kit.trim], ax, y + h + 1.1, az, rot)
				b.box(0.9, 0.8, 0.1, C.window, ax, y + h + 1.1, az, rot)
			}
		} else {
			b.prism(w + 1, 2.1, d + 0.8, roof, x, y + h - 0.05, z, rot)
			gables(ctx, m.at, rot, wall, y + h - 0.05, [w + 1, 2.1, d + 0.8])
		}
		windows(ctx, m, d > 7.5 ? 3 : 2, form === 8 ? 3 : 1.7)
		if (form !== 8) rafters(ctx, m.at, rot, y + h, gable(w + 0.4, 2), d)
		const [cx, cz] = m.at(w * 0.2, -d * 0.15)
		chimney(ctx, cx, y + h + 0.6, cz, rot, form === 2 ? 2 : form === 7 ? 2.8 : 2.2)
		ctx.place('house', x, z, w, d, rot, y, h + (form === 7 ? 2.4 : 2))
		extras(ctx, m, form, wall, roof)
		built.m = m
	})
	if (built.m) yard(ctx, built.m)
}

/** What a form adds to the plain house: a porch, a wing, a lean-to or a garret; and the door. */
function extras(ctx: BuildContext, m: Body, form: number, wall: THREE.Color, roof: THREE.Color) {
	const { b } = ctx
	const { w, d, y, h, rot } = m
	const end = ctx.look() < 0.5 ? 1 : -1
	const side = ctx.look() < 0.5 ? 1 : -1
	if (form === 1) {
		// A porch on a gable end, the door in it
		const [px, pz] = m.at(0, end * (d / 2 + 1))
		if (annex(ctx, px, pz, 2.4, 2, rot)) {
			b.box(2.4, 2.2, 2, wall, px, y + 1.1, pz, rot)
			b.prism(2.9, 0.9, 2.3, roof, px, y + 2.2, pz, rot)
			const [dx, dz] = m.at(0, end * (d / 2 + 2.03))
			b.box(0.9, 1.8, 0.06, C.timber, dx, y + 1.2, dz, rot)
			ctx.place('house', px, pz, 2.4, 2, rot, y, 2.6)
			return
		}
	} else if (form === 3) {
		// A wing across the house: an L in plan, its own gable to the side
		const ww = 3.4
		const wd = d * 0.55
		const [px, pz] = m.at(side * (w / 2 + ww / 2), -end * d * 0.2)
		if (annex(ctx, px, pz, ww, wd, rot)) {
			b.box(ww, h, wd, wall, px, y + h / 2, pz, rot)
			b.prism(wd + 0.7, 1.7, ww + 0.5, roof, px, y + h, pz, rot + Math.PI / 2)
			const [wx, wz] = m.at(side * (w / 2 + ww + 0.04), -end * d * 0.2)
			b.box(0.05, 0.9, 0.8, C.window, wx, y + 1.7, wz, rot)
			ctx.place('house', px, pz, ww, wd, rot, y, h + 1.6)
		}
	} else if (form === 4) {
		// A lean-to store along one side under a single slope
		const lw = 2.2
		const ld = d * 0.7
		const [px, pz] = m.at(side * (w / 2 + lw / 2), 0)
		if (annex(ctx, px, pz, lw, ld, rot)) {
			b.box(lw, 1.9, ld, C.plank, px, y + 0.95, pz, rot)
			b.shape(new THREE.BoxGeometry(lw + 0.5, 0.14, ld + 0.4), roof, tilted(px, y + 2.25, pz, rot, -side * 0.3))
			ctx.place('house', px, pz, lw, ld, rot, y, 2.3)
		}
	} else if (form === 5) {
		// A garret: a small gabled room on the roof with a window to the front
		const [gx, gz] = m.at(side * w * 0.2, 0)
		b.box(1.7, 1.2, 1.9, wall, gx, y + h + 0.9, gz, rot + Math.PI / 2)
		b.prism(2.2, 0.8, 2.1, roof, gx, y + h + 1.5, gz, rot + Math.PI / 2)
		const [wx, wz] = m.at(side * (w * 0.2 + 0.98), 0)
		b.box(0.05, 0.7, 0.7, C.window, wx, y + h + 0.95, wz, rot)
	}
	if (form === 6) {
		// A veranda along one side: a deck and a rail under a roof on posts
		const vd = d * 0.8
		const [px, pz] = m.at(side * (w / 2 + 1), 0)
		if (annex(ctx, px, pz, 2, vd, rot)) {
			b.box(1.9, 0.4, vd, C.plank, px, y + 0.35, pz, rot)
			b.shape(new THREE.BoxGeometry(2.4, 0.12, vd + 0.4), roof, tilted(px, y + 2.65, pz, rot, -side * 0.2))
			const [rx, rz] = m.at(side * (w / 2 + 1.85), 0)
			b.box(0.08, 0.6, vd, C[ctx.t.kit.trim], rx, y + 0.95, rz, rot)
			for (let k = 0; k < 4; k++) {
				const [qx, qz] = m.at(side * (w / 2 + 1.85), (k / 3 - 0.5) * (vd - 0.2))
				b.box(0.16, 2, 0.16, C.timber, qx, y + 1.4, qz, rot)
			}
			ctx.place('house', px, pz, 2, vd, rot, y, 1.3)
		}
	} else if (form === 8) {
		// The door is upstairs: a covered flight of steps along the end leads to it
		const [px, pz] = m.at(side * (w / 2 - 1.5), end * (d / 2 + 0.9))
		const up: Body = { ...m, y: y + 1.5 }
		if (annex(ctx, px, pz, 3, 1.6, rot)) {
			for (let k = 0; k < 4; k++) {
				const [sx, sz] = m.at(side * (w / 2 - 0.4 - k * 0.7), end * (d / 2 + 0.9))
				b.box(0.7, 0.45 * (k + 1), 1.4, C.plank, sx, y + 0.225 * (k + 1), sz, rot)
			}
			b.shape(new THREE.BoxGeometry(3.4, 0.12, 1.9), roof, tilted(px, y + 3.9, pz, rot, -side * 0.35))
			const [qx, qz] = m.at(side * (w / 2 - 0.1), end * (d / 2 + 1.6))
			b.box(0.16, 3.3, 0.16, C.timber, qx, y + 1.65, qz, rot)
			ctx.place('house', px, pz, 3, 1.6, rot, y, 1.8)
		}
		door(ctx, up, end, 0.95, 1.8)
		return
	}
	door(ctx, m, end, 0.95, 1.9)
}

/** A barn in the map's house style, in one of the forms its kit holds. */
export function barn(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('wood', () => {
		const { t, b, rnd } = ctx
		const w = 7 + rnd() * 3
		const d = 10 + rnd() * 4
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const forms = t.kit.barnForms
		const form = forms[Math.floor(ctx.look() * forms.length)]
		const style = STRUCTURES.houseStyle[t.archetype]
		const wall = C[style[2]]
		const roof = roofColor(ctx, C[style[3]])
		const h = form === 3 ? 2.6 : 3.2
		const m: Body = { x, z, rot, w, d, y, h, at: boxFrame(x, z, rot), skin: 0 }
		if (form === 2) {
			// A hay shed: a roof on posts, the hay stacked under it
			for (const sx of [-1, 1]) {
				for (const sz of [-1, 0, 1]) {
					const [px, pz] = m.at(sx * (w / 2 - 0.2), sz * (d / 2 - 0.2))
					b.box(0.3, h, 0.3, C.timber, px, y + h / 2, pz, rot)
				}
			}
			b.box(w - 1.4, h * 0.7, d - 1.6, t.season === 'winter' ? C.hayPale : C.hay, x, y + h * 0.35, z, rot)
			b.prism(w + 1, 2, d + 0.8, roof, x, y + h, z, rot)
			ctx.place('barn', x, z, w, d, rot, y, h + 2.2)
			return
		}
		if (form === 4) {
			// A threshing barn: low walls under a steep hipped roof that is most of it
			const low = 2
			b.box(w - 0.4, low, d - 0.4, wall, x, y + low / 2, z, rot)
			b.shape(hipRoof(w + 0.8, 3.6, d + 0.8), roof, turned(x, y + low - 0.1, z, rot))
			rafters(ctx, m.at, rot, y + low, gable(w - 0.2, 3.2), d)
			for (const end of [1, -1]) door(ctx, { ...m, d: d - 0.4 }, end, 2.6, 1.7)
			ctx.place('barn', x, z, w - 0.4, d - 0.4, rot, y, 5.2)
			return
		}
		if (form === 5) {
			// A dairy barn: a gambrel roof over a hay loft and a feed silo at one corner
			const p = gambrel(w + 0.8, 3)
			b.box(w, h, d, wall, x, y + h / 2, z, rot)
			b.profile(p, d + 0.6, roof, x, y + h, z, rot)
			ends(ctx, m.at, rot, wall, y + h, p, d + 0.6)
			rafters(ctx, m.at, rot, y + h, gambrel(w, 2.8), d)
			windows(ctx, m, 4, 1.8, 0.6, false)
			const front = ctx.look() < 0.5 ? 1 : -1
			door(ctx, m, front, 2.8, 2.5)
			const [hx, hz] = m.at(0, front * (d / 2 + 0.36))
			b.box(1.3, 1.3, 0.08, C.window, hx, y + h + 1.2, hz, rot)
			ctx.place('barn', x, z, w, d, rot, y, h + 2.4)
			const [sx, sz] = m.at((ctx.look() < 0.5 ? 1 : -1) * (w / 2 + 1.4), -front * d * 0.3)
			if (!annex(ctx, sx, sz, 2.6, 2.6, rot)) return
			b.shape(new THREE.CylinderGeometry(1.3, 1.3, 6.2, 10), C.plank, turned(sx, y + 3.1, sz, rot))
			for (const k of [1.2, 3, 4.8])
				b.shape(new THREE.CylinderGeometry(1.36, 1.36, 0.14, 10), C.slate, turned(sx, y + k, sz, rot))
			b.shape(new THREE.ConeGeometry(1.6, 1.2, 10), roof, turned(sx, y + 6.8, sz, rot))
			ctx.place('barn', sx, sz, 2.4, 2.4, rot, y, 6.6)
			return
		}
		b.box(w, h, d, wall, x, y + h / 2, z, rot)
		rafters(ctx, m.at, rot, y + h, gable(w, 2), d)
		b.prism(w + 0.8, form === 3 ? 1.7 : 2.2, d + 0.6, roof, x, y + h, z, rot)
		gables(ctx, m.at, rot, wall, y + h, [w + 0.8, form === 3 ? 1.7 : 2.2, d + 0.6])
		ctx.place('barn', x, z, w, d, rot, y, h + 2.2)
		const end = ctx.look() < 0.5 ? 1 : -1
		if (form === 3) {
			// A cowshed: long and low, a row of small windows and vents on the ridge
			windows(ctx, m, 5, 1.7, 0.6, false)
			for (const k of [-1, 1]) {
				const [vx, vz] = m.at(0, k * d * 0.25)
				b.box(0.7, 0.7, 0.7, C.timber, vx, y + h + 1.75, vz, rot)
			}
			door(ctx, m, end, 1.6, 2)
			return
		}
		// Wide doors in a gable end, a hatch to the loft over them
		door(ctx, m, end, 2.8, 2.6)
		const [lx, lz] = m.at(0, end * (d / 2 + 0.04))
		b.box(0.9, 0.9, 0.06, C.window, lx, y + h + 0.6, lz, rot)
		if (form !== 1) return
		// A cart shed along one side under a single slope
		const side = ctx.look() < 0.5 ? 1 : -1
		const lw = 2.8
		const ld = d * 0.6
		const [px, pz] = m.at(side * (w / 2 + lw / 2), 0)
		if (!annex(ctx, px, pz, lw, ld, rot)) return
		b.box(lw, 2.1, ld, C.plank, px, y + 1.05, pz, rot)
		b.shape(new THREE.BoxGeometry(lw + 0.5, 0.14, ld + 0.4), roof, tilted(px, y + 2.5, pz, rot, -side * 0.28))
		ctx.place('barn', px, pz, lw, ld, rot, y, 2.5)
	})
}
