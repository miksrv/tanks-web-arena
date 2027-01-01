import * as THREE from 'three'
import type { TankDef } from '@game/config'
import { TankBuilder, hullDims } from '@game/tank/model/builder'
import { buildCasemate } from '@game/tank/model/turret'
import { wheelLayout } from '@game/tank/model/wheels'
import type { TankView } from '@game/tank/tankView'

// A vehicle's plan, worked out from its own 3D model: each part is laid on a grid seen from above, its outline is
// traced round the cells it covers, and the edges of its plates that are not hidden under something are its lines.

/** m a cell of the grid. */
const CELL = 0.03
/** m an outline may stray from the cells it was traced round. */
const SMOOTH = 0.035
/** m²: a smaller patch (an aerial, a hook) is left out of the outline. */
const SPECK = 0.02
/** Degrees between two plates that make an edge, and the shortest edge drawn, m. */
const CREASE = 28
const SHORTEST = 0.28
/** m an edge may lie under the surface over it and still be seen. */
const SUNK = 0.03

/** A part seen from above: SVG path data, m (x: − = the left side, y: − = the nose). */
export interface PartPlan {
	outline: string
	lines: string
}

export interface PlanRect {
	x: number
	y: number
	w: number
	h: number
}

export interface TankPlan {
	hull: PartPlan
	/** The tracks' bands, or a lorry's wheels (a half-track has both), by side. */
	running: { left: PlanRect[]; right: PlanRect[] }
	/** The turret or launcher in its own frame (its axis at 0, 0); a casemate's in the hull's; with its box. */
	tower: PartPlan & { box: PlanRect }
	/** The gun in the turret's frame. */
	gun: PartPlan
	/** The axis the turret (a casemate: the gun) turns about. */
	pivot: { x: number; y: number }
	/** The hull with its tracks. */
	body: PlanRect
	/** m from the axis to the far end of whatever turns. */
	reach: number
}

interface Piece {
	geometry: THREE.BufferGeometry
	at?: THREE.Vector3
}

const num = (v: number) => String(Math.round(v * 100) / 100)

/** The pieces' triangles as plan corners (x, y, height), nine numbers each. */
function triangles(pieces: Piece[]): Float32Array {
	const flat = pieces.map(({ geometry, at }) => {
		const g = geometry.index ? geometry.toNonIndexed() : geometry
		const p = g.attributes.position
		const out = new Float32Array(p.count * 3)
		for (let i = 0; i < p.count; i++) {
			out[i * 3] = -(p.getX(i) + (at?.x ?? 0))
			out[i * 3 + 1] = -(p.getZ(i) + (at?.z ?? 0))
			out[i * 3 + 2] = p.getY(i) + (at?.y ?? 0)
		}
		return out
	})
	const all = new Float32Array(flat.reduce((n, f) => n + f.length, 0))
	let o = 0
	for (const f of flat) {
		all.set(f, o)
		o += f.length
	}
	return all
}

/** The top surface of a part on the grid: −Infinity where there is nothing. */
class HeightGrid {
	readonly w: number
	readonly h: number
	readonly x0: number
	readonly y0: number
	readonly top: Float32Array

	constructor(tris: Float32Array) {
		let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
		for (let i = 0; i < tris.length; i += 3) {
			x0 = Math.min(x0, tris[i])
			x1 = Math.max(x1, tris[i])
			y0 = Math.min(y0, tris[i + 1])
			y1 = Math.max(y1, tris[i + 1])
		}
		// An empty rim all round, so that every outline closes
		this.x0 = x0 - CELL * 2
		this.y0 = y0 - CELL * 2
		this.w = Math.ceil((x1 - x0) / CELL) + 4
		this.h = Math.ceil((y1 - y0) / CELL) + 4
		this.top = new Float32Array(this.w * this.h).fill(-Infinity)
		for (let i = 0; i < tris.length; i += 9) this.lay(tris, i)
	}

	private lay(t: Float32Array, i: number) {
		const ax = (t[i] - this.x0) / CELL - 0.5
		const ay = (t[i + 1] - this.y0) / CELL - 0.5
		const bx = (t[i + 3] - this.x0) / CELL - 0.5
		const by = (t[i + 4] - this.y0) / CELL - 0.5
		const cx = (t[i + 6] - this.x0) / CELL - 0.5
		const cy = (t[i + 7] - this.y0) / CELL - 0.5
		const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
		if (Math.abs(area) < 1e-6) return // on edge from above
		const e = -1e-4
		for (let y = Math.ceil(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++)
			for (let x = Math.ceil(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
				const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area
				const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area
				if (u < e || v < e || u + v > 1 - e) continue
				const z = t[i + 2] + u * (t[i + 5] - t[i + 2]) + v * (t[i + 8] - t[i + 2])
				const at = y * this.w + x
				if (z > this.top[at]) this.top[at] = z
			}
	}

	full(x: number, y: number): boolean {
		return x >= 0 && y >= 0 && x < this.w && y < this.h && this.top[y * this.w + x] > -Infinity
	}

	/** The lowest of the surface about a point: an edge on the brink of a step counts as seen. */
	under(x: number, y: number): number {
		const cx = Math.floor((x - this.x0) / CELL)
		const cy = Math.floor((y - this.y0) / CELL)
		let low = Infinity
		for (let j = -1; j <= 1; j++)
			for (let i = -1; i <= 1; i++) {
				const at = (cy + j) * this.w + cx + i
				low = Math.min(low, this.top[at] ?? -Infinity)
			}
		return low
	}
}

type Point = [number, number]

/** Every closed line between the covered cells and the empty ones, in grid corners (the outer ones only). */
function loops(g: HeightGrid): Point[][] {
	// The sides of covered cells against empty ones, each walked with the cell on its right; by where it starts
	const next = new Map<number, number[]>()
	const W = g.w + 1
	const side = (x0: number, y0: number, x1: number, y1: number) => {
		const from = y0 * W + x0
		const list = next.get(from)
		if (list) list.push(y1 * W + x1)
		else next.set(from, [y1 * W + x1])
	}
	for (let y = 0; y < g.h; y++)
		for (let x = 0; x < g.w; x++) {
			if (!g.full(x, y)) continue
			if (!g.full(x, y - 1)) side(x, y, x + 1, y)
			if (!g.full(x + 1, y)) side(x + 1, y, x + 1, y + 1)
			if (!g.full(x, y + 1)) side(x + 1, y + 1, x, y + 1)
			if (!g.full(x - 1, y)) side(x, y + 1, x, y)
		}
	const out: Point[][] = []
	for (const start of next.keys()) {
		const loop: Point[] = []
		let at = start
		for (let to = next.get(at)?.pop(); to !== undefined; to = next.get(at)?.pop()) {
			loop.push([at % W, Math.floor(at / W)])
			at = to
		}
		if (loop.length < 4) continue
		let area = 0
		loop.forEach(([x, y], i) => {
			const [nx, ny] = loop[(i + 1) % loop.length]
			area += x * ny - nx * y
		})
		// A hole runs the other way round: the outline is filled over it
		if ((area / 2) * CELL * CELL > SPECK) out.push(loop)
	}
	return out
}

/** Douglas–Peucker: the line without the points that lie within `SMOOTH` of it. */
function simplify(p: Point[]): Point[] {
	if (p.length < 3) return p
	const [ax, ay] = p[0]
	const [bx, by] = p[p.length - 1]
	const len = Math.hypot(bx - ax, by - ay)
	let far = 0
	let k = 0
	for (let i = 1; i < p.length - 1; i++) {
		const [x, y] = p[i]
		const d = len ? Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / len : Math.hypot(x - ax, y - ay)
		if (d > far) {
			far = d
			k = i
		}
	}
	if (far <= SMOOTH) return [p[0], p[p.length - 1]]
	return [...simplify(p.slice(0, k + 1)).slice(0, -1), ...simplify(p.slice(k))]
}

function outlineOf(g: HeightGrid): string {
	return loops(g)
		.map((loop) => {
			// The middles of the cells' sides: a slanting edge is a line, not a stair
			const pts = loop.map(([x, y], i): Point => {
				const [nx, ny] = loop[(i + 1) % loop.length]
				return [g.x0 + ((x + nx) / 2) * CELL, g.y0 + ((y + ny) / 2) * CELL]
			})
			// Cut where two far points are: a closed line has no ends to hold on to
			const half = pts.length >> 1
			const line = [...simplify(pts.slice(0, half + 1)), ...simplify([...pts.slice(half), pts[0]]).slice(1, -1)]
			return `M${line.map(([x, y]) => `${num(x)},${num(y)}`).join('L')}Z`
		})
		.join('')
}

/** The plates' edges that are seen from above, each once. */
function linesOf(pieces: Piece[], g: HeightGrid): string {
	const seen = new Set<string>()
	for (const { geometry, at } of pieces) {
		const edges = new THREE.EdgesGeometry(geometry, CREASE)
		const p = edges.attributes.position
		for (let i = 0; i < p.count; i += 2) {
			const a = [-(p.getX(i) + (at?.x ?? 0)), -(p.getZ(i) + (at?.z ?? 0)), p.getY(i) + (at?.y ?? 0)]
			const b = [-(p.getX(i + 1) + (at?.x ?? 0)), -(p.getZ(i + 1) + (at?.z ?? 0)), p.getY(i + 1) + (at?.y ?? 0)]
			if (Math.hypot(a[0] - b[0], a[1] - b[1]) < SHORTEST) continue
			const hidden = [0.1, 0.3, 0.5, 0.7, 0.9].some((k) => {
				const x = a[0] + (b[0] - a[0]) * k
				const y = a[1] + (b[1] - a[1]) * k
				return g.under(x, y) > a[2] + (b[2] - a[2]) * k + SUNK
			})
			if (hidden) continue
			const ends = [`${num(a[0])},${num(a[1])}`, `${num(b[0])},${num(b[1])}`].sort()
			seen.add(`M${ends[0]}L${ends[1]}`)
		}
		edges.dispose()
	}
	return [...seen].join('')
}

function partPlan(pieces: Piece[]): PartPlan & { box: PlanRect; reach: number } {
	const tris = triangles(pieces)
	if (!tris.length) return { outline: '', lines: '', box: { x: 0, y: 0, w: 0, h: 0 }, reach: 0 }
	const g = new HeightGrid(tris)
	let reach = 0
	for (let i = 0; i < tris.length; i += 3) reach = Math.max(reach, Math.hypot(tris[i], tris[i + 1]))
	return {
		outline: outlineOf(g),
		lines: linesOf(pieces, g),
		box: { x: g.x0 + CELL * 2, y: g.y0 + CELL * 2, w: (g.w - 4) * CELL, h: (g.h - 4) * CELL },
		reach,
	}
}

/** Worked out once per vehicle: its model is the same every battle. */
const plans = new Map<string, TankPlan>()

export function tankPlan(def: TankDef, view: TankView): TankPlan {
	let plan = plans.get(def.id)
	if (!plan) plans.set(def.id, (plan = draw(def, view)))
	return plan
}

function draw(def: TankDef, view: TankView): TankPlan {
	const s = def.shape
	const dims = hullDims(s)
	const parts = view.planParts()
	const mounts = parts.mounts.flatMap((m) => (m.geometry ? [{ geometry: m.geometry, at: m.at }] : []))
	const hull = partPlan([{ geometry: parts.hull }, ...mounts])

	// A casemate is drawn into the hull's mesh: built once more, alone, for its own outline
	let tower: ReturnType<typeof partPlan>
	if (parts.turret) tower = partPlan([{ geometry: parts.turret }])
	else {
		const b = new TankBuilder()
		buildCasemate(b, s, dims.top, new THREE.Color())
		const geometry = b.build()
		tower = partPlan([{ geometry }])
		geometry.dispose()
	}
	const gun = partPlan([{ geometry: parts.gun, at: parts.gunAt }])

	const running: TankPlan['running'] = { left: [], right: [] }
	const track = wheelLayout(dims).track
	let [z0, z1] = [0, 0]
	if (track) {
		z0 = track.rear.z - track.rear.r
		z1 = track.front.z + track.front.r
		const band = { y: -z1, w: dims.trackW, h: z1 - z0 }
		running.left.push({ x: -s.hullW / 2, ...band })
		running.right.push({ x: s.hullW / 2 - dims.trackW, ...band })
	}
	for (const w of parts.wheels) {
		if (track && w.z > z0 && w.z < z1) continue // inside the track
		running[w.side > 0 ? 'left' : 'right'].push({ x: -w.x - w.w / 2, y: -w.z - w.r, w: w.w, h: w.r * 2 })
	}

	const boxes = [hull.box, ...running.left, ...running.right]
	const x = Math.min(...boxes.map((b) => b.x))
	const y = Math.min(...boxes.map((b) => b.y))
	return {
		hull,
		running,
		tower,
		gun,
		pivot: { x: -parts.pivot.x, y: -parts.pivot.z },
		body: {
			x,
			y,
			w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
			h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
		},
		reach: Math.max(gun.reach, parts.turret ? tower.reach : 0),
	}
}
