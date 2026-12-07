import * as THREE from 'three'
import { CROWNS, TREES, TWIGS, type TreeLook } from '../../config'
import type { Season, TreeSpecies } from '../terrain'

/** One geometry from several parts, positions only (normals recomputed). */
export function mergePositions(parts: THREE.BufferGeometry[], snowFrom = Infinity): THREE.BufferGeometry {
	const pos: number[] = []
	const snow: number[] = []
	parts.forEach((g, i) => {
		const p = (g.index ? g.toNonIndexed() : g).attributes.position.array as Float32Array
		pos.push(...p)
		for (let k = 0; k < p.length / 3; k++) snow.push(i >= snowFrom ? 1 : 0)
	})
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	// The parts from `snowFrom` on are snow caps (see `shade`)
	if (snowFrom < parts.length) geo.setAttribute('snow', new THREE.Float32BufferAttribute(snow, 1))
	geo.computeVertexNormals()
	return geo
}

const fract = (v: number) => v - Math.floor(v)

/**
 * A faceted lump of leaves: an icosahedron (20 faces) with every corner pulled in or out a little, `r` wide and
 * `r · sy` tall, centred at (x, y, z). The same `seed` gives the same lump.
 */
function lump(r: number, sy: number, y: number, x = 0, z = 0, seed = 0): THREE.BufferGeometry {
	const g = new THREE.IcosahedronGeometry(1, 0)
	const p = g.attributes.position as THREE.BufferAttribute
	const v = new THREE.Vector3()
	for (let i = 0; i < p.count; i++) {
		v.fromBufferAttribute(p, i)
		// By the corner's own place, so the faces that share it stay joined
		const k = fract(Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + seed * 4.1) * 43758.5453)
		v.multiplyScalar(1 + (k - 0.5) * 2 * CROWNS.jitter)
		p.setXYZ(i, v.x, v.y, v.z)
	}
	return g
		.rotateY(seed * 1.7)
		.scale(r, r * sy, r)
		.translate(x, y, z)
}

/** Several lumps as one crown: [radius, height share, y, x, z] each. */
const lumps = (...parts: [r: number, sy: number, y: number, x?: number, z?: number][]) =>
	mergePositions(parts.map(([r, sy, y, x, z], i) => lump(r, sy, y, x, z, i + 1)))

/**
 * A conifer: stacked six-sided cones, [radius, height, foot] each, every one turned and set a little off the stem.
 * `snow`: a cap of snow over the top of every tier, the needles showing below it.
 */
function tiers(snow: boolean, ...parts: [r: number, h: number, y: number][]): THREE.BufferGeometry {
	const cone = (k: number, open: boolean) =>
		parts.map(([r, h, y], i) =>
			new THREE.ConeGeometry(r * k, h * k, 6, 1, open)
				.rotateY(i * 0.9)
				// A cap shares the tier's tip and lies just over its slope
				.translate(
					Math.sin(i * 2.4) * r * 0.08,
					y + h - (h * k) / 2 + (open ? 0.12 : 0),
					Math.cos(i * 2.4) * r * 0.08,
				),
		)
	const green = cone(1, false)
	return snow ? mergePositions([...green, ...cone(CROWNS.snowCap, true)], green.length) : mergePositions(green)
}

interface SpeciesDef extends TreeLook {
	/** `snow`: the winter crown of a conifer that keeps its needles. */
	crown(snow: boolean): THREE.BufferGeometry
	/** A leafless crown (winter, and some trees in autumn): bare branches; a conifer that keeps its needles has none. */
	bare?: () => THREE.BufferGeometry
}

/**
 * Tree species: the trunk is shared (scaled and tinted per instance), each species has its own crown mesh, faceted
 * and flat shaded: lumps of leaves or tiers of needles. Trunk proportions and colours come from the config (TREES).
 */
export const SPECIES: Record<TreeSpecies, SpeciesDef> = {
	// Pine: a tall bare stem, the tiers at its top
	pine: {
		...TREES.pine,
		crown: (snow) => tiers(snow, [2.7, 3.2, 4.6], [2.1, 3, 6.6], [1.4, 2.8, 8.4]),
	},
	// Spruce: narrow and dark, branches down to the ground
	spruce: {
		...TREES.spruce,
		crown: (snow) => tiers(snow, [2.6, 3.4, 1.8], [2.1, 3.2, 3.9], [1.6, 3, 5.9], [1.05, 3, 7.8]),
	},
	// Larch: airy tiers that turn gold in autumn and drop their needles for the winter
	larch: {
		...TREES.larch,
		crown: (snow) => tiers(snow, [2.2, 3.6, 3.4], [1.7, 3.4, 6], [1.1, 3.2, 8.4]),
		bare: () => twigs(1.5, 2.8, 8.2),
	},
	// Cypress: a dark, narrow column
	cypress: {
		...TREES.cypress,
		crown: () => lumps([1.05, 1.9, 3.4], [1, 1.9, 6], [0.72, 2, 8.5]),
	},
	// Umbrella pine: a flat crown on a tall bare trunk
	stonepine: {
		...TREES.stonepine,
		crown: () => lumps([3.2, 0.42, 8.2], [2.1, 0.45, 8.8, 0.9, 0.5]),
	},
	linden: {
		...TREES.linden,
		crown: () => lumps([2.6, 1, 6.2], [1.8, 0.9, 5.5, 1.6, 0.6], [1.7, 0.9, 5.9, -1.3, -1], [1.6, 1, 8]),
		bare: () => twigs(2.2, 1.3, 6.4),
	},
	birch: {
		...TREES.birch,
		crown: () => lumps([1.75, 1.4, 6.4], [1.25, 1.5, 8.5, 0.25, 0.1]),
		bare: () => twigs(1.5, 1.8, 7.2),
	},
	oak: {
		...TREES.oak,
		crown: () => lumps([3, 0.72, 5.3], [2.2, 0.7, 6, 1.7, 0.8], [2, 0.75, 6.4, -1.2, -0.9], [1.7, 0.7, 7.5]),
		bare: () => twigs(2.9, 0.8, 5.3),
	},
	// White acacia: a wide, flat-topped crown on a short trunk
	acacia: {
		...TREES.acacia,
		crown: () => lumps([3.2, 0.42, 5.3], [2.1, 0.45, 5.9, 1, -0.9]),
		bare: () => twigs(2.8, 0.45, 5.2),
	},
	// Alder: a dark, narrow egg
	alder: {
		...TREES.alder,
		crown: () => lumps([1.65, 1.7, 6.2], [1.1, 1.3, 8.6, 0.2, -0.2]),
		bare: () => twigs(1.3, 2, 6.4),
	},
	poplar: {
		...TREES.poplar,
		crown: () => lumps([1.35, 1.7, 5.8], [1.3, 1.7, 8.6], [0.95, 1.8, 11.2]),
		bare: () => twigs(1.1, 4.2, 8.6),
	},
	willow: {
		...TREES.willow,
		crown: willow,
		bare: () => twigs(2.5, 0.8, 4.9),
	},
	apple: {
		...TREES.apple,
		crown: () => lumps([2.4, 0.8, 3.5], [1.6, 0.8, 4.1, 0.9, 0.4]),
		bare: () => twigs(2.1, 0.85, 3.5),
	},
}

/** Willow: a drooping skirt of branches under a low dome. */
function willow(): THREE.BufferGeometry {
	return mergePositions([
		new THREE.CylinderGeometry(2.3, 3.5, 4.2, 7, 1, true).translate(0, 3.5, 0),
		lump(2.7, 0.7, 5.4),
	])
}

const UP = new THREE.Vector3(0, 1, 0)

/** One tapering limb from `a` to `b`, `r` thick at its foot. */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
	const dir = b.clone().sub(a)
	const len = dir.length()
	return new THREE.CylinderGeometry(r * 0.35, r, len, 4, 1, true)
		.translate(0, len / 2, 0)
		.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()))
		.translate(a.x, a.y, a.z)
}

/**
 * A leafless crown: the stem going on to the top and forked boughs fanning out of it, inside the ellipsoid the
 * leaves would fill (radius `r`, stretched `sy`, centred at height `y`). Cheaper than the leafy crown it replaces.
 */
function twigs(r: number, sy: number, y: number): THREE.BufferGeometry {
	const g = TWIGS
	const h = r * sy
	const foot = y - h
	const parts = [limb(new THREE.Vector3(0, foot - 1, 0), new THREE.Vector3(0, y + h, 0), g.stem)]
	for (let i = 0; i < g.boughs; i++) {
		const f = i / g.boughs
		const a = i * 2.4 // the golden angle: no two boughs above one another
		const from = new THREE.Vector3(0, foot + f * h * 1.3, 0)
		// Lower boughs reach to the side, upper ones are shorter and steeper
		const reach = r * (1 - 0.55 * f)
		const tip = new THREE.Vector3(Math.cos(a) * reach, from.y + reach * g.rise + h * 0.25, Math.sin(a) * reach)
		const mid = from.clone().lerp(tip, 0.55)
		const side = new THREE.Vector3(
			Math.cos(a + 1.1) * reach * 0.75,
			tip.y - h * 0.1,
			Math.sin(a + 1.1) * reach * 0.75,
		)
		parts.push(limb(from, tip, g.bough), limb(mid, side, g.bough * 0.6))
	}
	return mergePositions(parts)
}

/**
 * Bakes light and snow into a crown as vertex colours (multiplied by the tree's own colour): every face is one tone,
 * darker low in the crown and underneath, where the leaves above shade it; with `snow`, the faces that look up are
 * snow white whatever the tree's colour (`under`: that colour, divided out again).
 */
function shade(geo: THREE.BufferGeometry, snow: THREE.Color | null, under: THREE.Color): THREE.BufferGeometry {
	const p = geo.attributes.position as THREE.BufferAttribute
	const { min, max } = new THREE.Box3().setFromBufferAttribute(p)
	const col = new Float32Array(p.count * 3)
	const caps = geo.attributes.snow as THREE.BufferAttribute | undefined
	const a = new THREE.Vector3()
	const b = new THREE.Vector3()
	const c = new THREE.Vector3()
	const n = new THREE.Vector3()
	for (let i = 0; i < p.count; i += 3) {
		a.fromBufferAttribute(p, i)
		b.fromBufferAttribute(p, i + 1)
		c.fromBufferAttribute(p, i + 2)
		n.subVectors(b, a).cross(c.sub(a)).normalize()
		const high = ((a.y + b.y) / 2 - min.y) / (max.y - min.y || 1)
		const tone =
			CROWNS.shade + (1 - CROWNS.shade) * THREE.MathUtils.clamp(0.55 * high + 0.45 * (n.y * 0.5 + 0.5), 0, 1)
		// Snow: the caps of a tiered conifer, else the faces that look up
		const white = snow && (caps ? caps.getX(i) > 0 : n.y > CROWNS.snowFacing)
		for (let k = 0; k < 3; k++) {
			const o = (i + k) * 3
			col[o] = white ? snow.r / under.r : tone
			col[o + 1] = white ? snow.g / under.g : tone
			col[o + 2] = white ? snow.b / under.b : tone
		}
	}
	geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
	geo.deleteAttribute('snow')
	return geo
}

const SNOW = new THREE.Color(CROWNS.snow)

/** The crown a species wears in a season; `leafless`: this tree has dropped its leaves already (autumn). */
export function crownGeometry(sp: TreeSpecies, season: Season, leafless = false): THREE.BufferGeometry {
	const d = SPECIES[sp]
	const winter = season === 'winter'
	if ((winter || leafless) && d.bare) return shade(d.bare(), null, SNOW)
	// Needles under snow
	return shade(d.crown(winter), winter ? SNOW : null, new THREE.Color(d.winter))
}

/** A species that stands leafless in winter (a conifer that keeps its needles does not). */
export const shedsLeaves = (sp: TreeSpecies) => !!SPECIES[sp].bare

/** Crown colour of one tree: summer greens with a little spread, autumn yellow to red, winter needles or branches. */
export function crownColor(sp: TreeSpecies, season: Season, rnd: () => number, out: THREE.Color): THREE.Color {
	const d = SPECIES[sp]
	// Evergreens have no autumn colour (lightness 0); a larch is a conifer that does
	if (season === 'autumn' && d.autumn[2] > 0) {
		const [h0, h1, l] = d.autumn
		// Some trees of every species turn any colour from red to gold, so a wood is never one tone
		if (rnd() < CROWNS.autumnMix) return out.setHSL(0.01 + rnd() * 0.12, 0.85, 0.36 + rnd() * 0.1)
		return out.setHSL(h0 + rnd() * (h1 - h0), 0.8, Math.min(l, 0.4) + rnd() * 0.1)
	}
	if (season === 'winter') return out.set(d.winter).offsetHSL(0, 0, (rnd() - 0.5) * 0.1)
	if (season === 'spring' && !d.conifer) {
		// Young leaves, lighter and yellower than summer's; now and then a tree in blossom
		if (rnd() < CROWNS.blossomShare) return out.set(CROWNS.blossom).offsetHSL((rnd() - 0.5) * 0.04, 0, 0)
		return out.set(d.leaf).offsetHSL(-0.025 + (rnd() - 0.5) * 0.05, 0.06, 0.07 + (rnd() - 0.5) * 0.1)
	}
	return out.set(d.leaf).offsetHSL((rnd() - 0.5) * 0.06, 0, (rnd() - 0.5) * 0.12)
}
