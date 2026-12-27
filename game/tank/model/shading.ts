import * as THREE from 'three'
import { TANK_LOOK } from '../../config'

// Shading worked into a vehicle's model when it is built, so the picture costs nothing more per frame: the shade
// of its own recesses in the vertex colours, the worn edges of its plates as a vertex attribute the material reads
// (`tankSurface` in `textures.ts`), the soot of the muzzle, and the soft shade under the belly.

/** Another part of the vehicle that shades this one: its geometry and where its frame sits in this part's frame. */
export interface Occluder {
	geo: THREE.BufferGeometry
	offset: THREE.Vector3
}

const O = TANK_LOOK.occlusion

/** Rays of a cosine-weighted hemisphere about +z. */
const RAYS: [number, number, number][] = Array.from({ length: O.rays }, (_, i) => {
	const u = (i + 0.5) / O.rays
	const a = i * 2.399963
	const r = Math.sqrt(u)
	return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]
})

/** Shade per vertex of a part already worked out: the model of a vehicle is the same every time it is built. */
const shades = new Map<string, Float32Array>()

/**
 * Darken the vertex colours of `geo` where the vehicle's own shapes (the part itself and `others`) and the ground
 * close the sky off: under an overhang, in a corner between plates, low between the tracks. `groundY` is the height
 * of the part's frame over the ground; `key` names the part for the cache.
 */
export function shadeRecesses(key: string, geo: THREE.BufferGeometry, groundY: number, others: Occluder[] = []) {
	const pos = geo.attributes.position
	let shade = shades.get(key)
	if (shade?.length !== pos.count) shades.set(key, (shade = occlusion(geo, groundY, others)))
	const col = geo.attributes.color
	const c = col.array as Float32Array
	for (let i = 0; i < pos.count; i++) {
		const o = i * col.itemSize
		c[o] *= shade[i]
		c[o + 1] *= shade[i]
		c[o + 2] *= shade[i]
	}
}

function nearestShade(
	tris: number[],
	near: number[],
	ox: number,
	oy: number,
	oz: number,
	dx: number,
	dy: number,
	dz: number,
	hit: number,
) {
	for (let j = 0; j < near.length && hit > 0; j++) {
		const t = near[j]
		// Möller–Trumbore, both faces
		const e1x = tris[t + 3]
		const e1y = tris[t + 4]
		const e1z = tris[t + 5]
		const e2x = tris[t + 6]
		const e2y = tris[t + 7]
		const e2z = tris[t + 8]
		const px = dy * e2z - dz * e2y
		const py = dz * e2x - dx * e2z
		const pz = dx * e2y - dy * e2x
		const det = e1x * px + e1y * py + e1z * pz
		if (det > -1e-9 && det < 1e-9) continue
		const inv = 1 / det
		const sx = ox - tris[t]
		const sy = oy - tris[t + 1]
		const sz = oz - tris[t + 2]
		const u = (sx * px + sy * py + sz * pz) * inv
		if (u < 0 || u > 1) continue
		const qx = sy * e1z - sz * e1y
		const qy = sz * e1x - sx * e1z
		const qz = sx * e1y - sy * e1x
		const w = (dx * qx + dy * qy + dz * qz) * inv
		if (w < 0 || u + w > 1) continue
		const d = (e2x * qx + e2y * qy + e2z * qz) * inv
		if (d > 0 && d < hit) hit = d
	}
	return hit
}
function occlusionGrid(geo: THREE.BufferGeometry, others: Occluder[]) {
	const R = O.reach
	// Every triangle that may shade the part, in its frame: a corner and two edges each
	const tris: number[] = []
	const lo = [Infinity, Infinity, Infinity]
	const hi = [-Infinity, -Infinity, -Infinity]
	for (const { geo: g, offset } of [{ geo, offset: new THREE.Vector3() }, ...others]) {
		const p = g.attributes.position.array as Float32Array
		const d = [offset.x, offset.y, offset.z]
		for (let i = 0; i < p.length; i += 9) {
			for (let k = 0; k < 3; k++) {
				const a = p[i + k] + d[k]
				tris.push(a)
				lo[k] = Math.min(lo[k], a, p[i + 3 + k] + d[k], p[i + 6 + k] + d[k])
				hi[k] = Math.max(hi[k], a, p[i + 3 + k] + d[k], p[i + 6 + k] + d[k])
			}
			for (let k = 0; k < 3; k++) tris.push(p[i + 3 + k] - p[i + k])
			for (let k = 0; k < 3; k++) tris.push(p[i + 6 + k] - p[i + k])
		}
	}
	// A grid of cells one reach wide: a vertex looks through the cells round it only
	const n = lo.map((v, k) => Math.max(1, Math.ceil((hi[k] - v) / R)))
	const cell = (v: number, k: number) => Math.min(n[k] - 1, Math.max(0, Math.floor((v - lo[k]) / R)))
	const cells: number[][] = Array.from({ length: n[0] * n[1] * n[2] }, () => [])
	for (let t = 0; t < tris.length; t += 9) {
		const a = [0, 0, 0]
		const b = [0, 0, 0]
		for (let k = 0; k < 3; k++) {
			const v0 = tris[t + k]
			const v1 = v0 + tris[t + 3 + k]
			const v2 = v0 + tris[t + 6 + k]
			a[k] = cell(Math.min(v0, v1, v2), k)
			b[k] = cell(Math.max(v0, v1, v2), k)
		}
		for (let x = a[0]; x <= b[0]; x++)
			for (let y = a[1]; y <= b[1]; y++)
				for (let z = a[2]; z <= b[2]; z++) cells[(x * n[1] + y) * n[2] + z].push(t)
	}
	const seen = new Int32Array(tris.length / 9).fill(-1)
	// A ball round each triangle: most of those in the cells about a vertex are out of its reach, or behind it
	const ball = new Float32Array((tris.length / 9) * 4)
	for (let t = 0; t < tris.length; t += 9) {
		const cx = tris[t] + (tris[t + 3] + tris[t + 6]) / 3
		const cy = tris[t + 1] + (tris[t + 4] + tris[t + 7]) / 3
		const cz = tris[t + 2] + (tris[t + 5] + tris[t + 8]) / 3
		const r = Math.max(
			Math.hypot(tris[t] - cx, tris[t + 1] - cy, tris[t + 2] - cz),
			Math.hypot(tris[t] + tris[t + 3] - cx, tris[t + 1] + tris[t + 4] - cy, tris[t + 2] + tris[t + 5] - cz),
			Math.hypot(tris[t] + tris[t + 6] - cx, tris[t + 1] + tris[t + 7] - cy, tris[t + 2] + tris[t + 8] - cz),
		)
		ball.set([cx, cy, cz, r], (t / 9) * 4)
	}
	return { tris, n, cell, cells, seen, ball }
}
function occlusion(geo: THREE.BufferGeometry, groundY: number, others: Occluder[]): Float32Array {
	const R = O.reach
	const { tris, n, cell, cells, seen, ball } = occlusionGrid(geo, others)
	const near: number[] = []

	const pos = geo.attributes.position.array as Float32Array
	const nrm = geo.attributes.normal.array as Float32Array
	const out = new Float32Array(pos.length / 3)
	const done = new Map<string, number>()
	let stamp = 0
	for (let v = 0; v < out.length; v++) {
		const nx = nrm[v * 3]
		const ny = nrm[v * 3 + 1]
		const nz = nrm[v * 3 + 2]
		const id = `${Math.round(pos[v * 3] * 500)},${Math.round(pos[v * 3 + 1] * 500)},${Math.round(pos[v * 3 + 2] * 500)},${Math.round(nx * 8)},${Math.round(ny * 8)},${Math.round(nz * 8)}`
		const known = done.get(id)
		if (known !== undefined) {
			out[v] = known
			continue
		}
		const ox = pos[v * 3] + nx * O.lift
		const oy = pos[v * 3 + 1] + ny * O.lift
		const oz = pos[v * 3 + 2] + nz * O.lift
		// The triangles within reach
		near.length = 0
		stamp++
		const o = [ox, oy, oz]
		const a = o.map((c, k) => cell(c - R, k))
		const b = o.map((c, k) => cell(c + R, k))
		for (let x = a[0]; x <= b[0]; x++)
			for (let y = a[1]; y <= b[1]; y++)
				for (let z = a[2]; z <= b[2]; z++)
					for (const t of cells[(x * n[1] + y) * n[2] + z]) {
						const i = t / 9
						if (seen[i] === stamp) continue
						seen[i] = stamp
						const cx = ball[i * 4] - ox
						const cy = ball[i * 4 + 1] - oy
						const cz = ball[i * 4 + 2] - oz
						const r = ball[i * 4 + 3]
						if (cx * cx + cy * cy + cz * cz > (R + r) * (R + r)) continue
						if (cx * nx + cy * ny + cz * nz < -r) continue
						near.push(t)
					}
		// A frame about the normal
		const s = Math.abs(ny) < 0.9 ? 1 / Math.hypot(nz, nx) : 1 / Math.hypot(ny, nz)
		const [tx, ty, tz] = Math.abs(ny) < 0.9 ? [nz * s, 0, -nx * s] : [0, -nz * s, ny * s]
		const bx = ny * tz - nz * ty
		const by = nz * tx - nx * tz
		const bz = nx * ty - ny * tx
		let closed = 0
		for (const [rx, ry, rz] of RAYS) {
			const dx = tx * rx + bx * ry + nx * rz
			const dy = ty * rx + by * ry + ny * rz
			const dz = tz * rx + bz * ry + nz * rz
			let hit = dy < -1e-4 ? Math.max(0, (oy + groundY) / -dy) : R
			hit = nearestShade(tris, near, ox, oy, oz, dx, dy, dz, hit)
			if (hit < R) closed += 1 - hit / R
		}
		const k = Math.max(O.floor, 1 - (O.strength * closed) / RAYS.length)
		done.set(id, k)
		out[v] = k
	}
	return out
}

const E = TANK_LOOK.edges
/** "No worn edge here": far more than the width of the wear. */
const FAR = 100

/**
 * The `edge` attribute of a part: for each triangle, the distance in metres to those of its sides that are an
 * outward corner of the model (two plates meeting at an angle, or a plate's free rim). The material lightens the
 * paint along them. Sides inside a flat or a rounded surface, inner corners and faces too small to carry a worn
 * rim are left out.
 */
export function markEdges(geo: THREE.BufferGeometry) {
	const pos = geo.attributes.position.array as Float32Array
	// The same part of the same vehicle is built many times over: its edges are found once
	let sum = 0
	for (let i = 0; i < pos.length; i++) sum += pos[i] * (1 + (i % 7))
	const key = `${pos.length}:${sum.toFixed(2)}`
	let edge = edges.get(key)
	if (!edge) edges.set(key, (edge = findEdges(geo)))
	geo.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 3))
}

const edges = new Map<string, Float32Array>()

function meshTopology(pos: Float32Array, count: number) {
	const face = new Float32Array(count * 3)
	const mid = new Float32Array(count * 3)
	const area = new Float32Array(count)
	const point = (v: number) =>
		`${Math.round(pos[v * 3] * 2000)},${Math.round(pos[v * 3 + 1] * 2000)},${Math.round(pos[v * 3 + 2] * 2000)}`
	/** Sides by their two end points: the triangle and its two vertices there, the lesser point first. */
	const sides = new Map<string, [number, number, number][]>()
	for (let t = 0; t < count; t++) {
		const o = t * 9
		const ux = pos[o + 3] - pos[o]
		const uy = pos[o + 4] - pos[o + 1]
		const uz = pos[o + 5] - pos[o + 2]
		const vx = pos[o + 6] - pos[o]
		const vy = pos[o + 7] - pos[o + 1]
		const vz = pos[o + 8] - pos[o + 2]
		const x = uy * vz - uz * vy
		const y = uz * vx - ux * vz
		const z = ux * vy - uy * vx
		const len = Math.hypot(x, y, z)
		area[t] = len
		face.set([x / (len || 1), y / (len || 1), z / (len || 1)], t * 3)
		for (let k = 0; k < 3; k++) mid[t * 3 + k] = (pos[o + k] + pos[o + 3 + k] + pos[o + 6 + k]) / 3
		const keys = [point(t * 3), point(t * 3 + 1), point(t * 3 + 2)]
		for (let j = 0; j < 3; j++) {
			const a = (j + 1) % 3
			const b = (j + 2) % 3
			const [p, q] = keys[a] < keys[b] ? [a, b] : [b, a]
			const key = `${keys[p]}|${keys[q]}`
			const list = sides.get(key)
			if (list) list.push([t, t * 3 + p, t * 3 + q])
			else sides.set(key, [[t, t * 3 + p, t * 3 + q]])
		}
	}
	return { face, mid, area, sides }
}
function findEdges(geo: THREE.BufferGeometry): Float32Array {
	const pos = geo.attributes.position.array as Float32Array
	const nrm = geo.attributes.normal.array as Float32Array
	const count = pos.length / 9
	const { face, mid, area, sides } = meshTopology(pos, count)
	const cos = Math.cos((E.angle * Math.PI) / 180)
	const same = (a: number, b: number) =>
		nrm[a * 3] * nrm[b * 3] + nrm[a * 3 + 1] * nrm[b * 3 + 1] + nrm[a * 3 + 2] * nrm[b * 3 + 2] > 0.98
	/**
	 * The surface runs on past the side p–q of triangle t (j: its third vertex): just beyond it, in the triangle's own
	 * plane, lies another face that looks nearly the same way. So the two halves of one plate, plates laid end to end
	 * and the short plates of a mudguard's arc have no worn edge between them, whatever shapes they were built from.
	 */
	const continues = (t: number, p: number, q: number, j: number): boolean => {
		const ex = pos[q * 3] - pos[p * 3]
		const ey = pos[q * 3 + 1] - pos[p * 3 + 1]
		const ez = pos[q * 3 + 2] - pos[p * 3 + 2]
		const ee = ex * ex + ey * ey + ez * ez || 1
		// Out of the triangle, square to the side
		let ox = (pos[p * 3] + pos[q * 3]) / 2 - pos[j * 3]
		let oy = (pos[p * 3 + 1] + pos[q * 3 + 1]) / 2 - pos[j * 3 + 1]
		let oz = (pos[p * 3 + 2] + pos[q * 3 + 2]) / 2 - pos[j * 3 + 2]
		const along = (ox * ex + oy * ey + oz * ez) / ee
		ox -= ex * along
		oy -= ey * along
		oz -= ez * along
		const ol = E.beyond / (Math.hypot(ox, oy, oz) || 1)
		let met = 0
		for (const f of [0.25, 0.5, 0.75]) {
			const x = pos[p * 3] + ex * f + ox * ol
			const y = pos[p * 3 + 1] + ey * f + oy * ol
			const z = pos[p * 3 + 2] + ez * f + oz * ol
			for (let u = 0; u < count; u++) {
				if (u === t) continue
				const nx = face[u * 3]
				const ny = face[u * 3 + 1]
				const nz = face[u * 3 + 2]
				if (nx * face[t * 3] + ny * face[t * 3 + 1] + nz * face[t * 3 + 2] < cos) continue
				const o = u * 9
				const wx = x - pos[o]
				const wy = y - pos[o + 1]
				const wz = z - pos[o + 2]
				if (Math.abs(wx * nx + wy * ny + wz * nz) > E.near) continue
				const ax = pos[o + 3] - pos[o]
				const ay = pos[o + 4] - pos[o + 1]
				const az = pos[o + 5] - pos[o + 2]
				const bx = pos[o + 6] - pos[o]
				const by = pos[o + 7] - pos[o + 1]
				const bz = pos[o + 8] - pos[o + 2]
				const aa = ax * ax + ay * ay + az * az
				const ab = ax * bx + ay * by + az * bz
				const bb = bx * bx + by * by + bz * bz
				const wa = wx * ax + wy * ay + wz * az
				const wb = wx * bx + wy * by + wz * bz
				const det = aa * bb - ab * ab || 1
				const v = (bb * wa - ab * wb) / det
				const w = (aa * wb - ab * wa) / det
				if (v < -0.01 || w < -0.01 || v + w > 1.01) continue
				met++
				break
			}
		}
		return met >= 2
	}
	const edge = new Float32Array(count * 9).fill(FAR)
	for (const list of sides.values()) {
		for (const [t, p, q] of list) {
			let free = true
			let sharp = false
			for (const [u, p2, q2] of list) {
				if (u === t) continue
				const dx = mid[u * 3] - mid[t * 3]
				const dy = mid[u * 3 + 1] - mid[t * 3 + 1]
				const dz = mid[u * 3 + 2] - mid[t * 3 + 2]
				// The same triangle turned inside out (the inner face of an open compartment's wall) is no neighbour
				if (dx * dx + dy * dy + dz * dz < 1e-8) continue
				free = false
				if (same(p, p2) && same(q, q2)) continue
				const dot =
					face[t * 3] * face[u * 3] + face[t * 3 + 1] * face[u * 3 + 1] + face[t * 3 + 2] * face[u * 3 + 2]
				const outward = dx * face[t * 3] + dy * face[t * 3 + 1] + dz * face[t * 3 + 2] < -1e-5
				if (dot < cos && outward) sharp = true
			}
			if (!free && !sharp) continue
			// The vertex opposite the side stands this far from it; the two on it at zero
			const j = t * 9 + 3 - p - q // the third vertex of the triangle
			const len = Math.hypot(
				pos[p * 3] - pos[q * 3],
				pos[p * 3 + 1] - pos[q * 3 + 1],
				pos[p * 3 + 2] - pos[q * 3 + 2],
			)
			const h = area[t] / (len || 1)
			if (h < E.width * E.smallest) continue
			if (continues(t, p, q, j)) continue
			const slot = j - t * 3
			edge[t * 9 + slot] = 0
			edge[t * 9 + 3 + slot] = 0
			edge[t * 9 + 6 + slot] = 0
			edge[j * 3 + slot] = h
		}
	}
	return edge
}

/** Powder soot: the parts of the gun that lie wholly within `reach` of the muzzle go dark. */
export function sootMuzzle(geo: THREE.BufferGeometry, muzzleZ: number) {
	const { reach, tone } = TANK_LOOK.soot
	const pos = geo.attributes.position.array as Float32Array
	const col = geo.attributes.color
	const c = col.array as Float32Array
	for (let t = 0; t < pos.length; t += 9) {
		if (Math.min(pos[t + 2], pos[t + 5], pos[t + 8]) < muzzleZ - reach) continue
		for (let v = t / 3; v < t / 3 + 3; v++) for (let k = 0; k < 3; k++) c[v * col.itemSize + k] *= tone
	}
}

let patch: { geometry: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial } | null = null

/**
 * The soft shade on the ground under a vehicle `w` wide and `l` long: one flat patch that rides with the hull. It
 * seats the vehicle on the ground where the sun's shadow is faint, or too far from the camera to be drawn at all.
 */
export function contactShade(w: number, l: number): THREE.Mesh {
	const C = TANK_LOOK.contact
	if (!patch) {
		const size = 64
		const data = new Uint8Array(size * size * 4)
		for (let y = 0; y < size; y++)
			for (let x = 0; x < size; x++) {
				const u = Math.abs(((x + 0.5) / size) * 2 - 1)
				const v = Math.abs(((y + 0.5) / size) * 2 - 1)
				const r = (u ** 4 + v ** 4) ** 0.25
				const k = Math.min(1, Math.max(0, (1 - r) / (1 - C.core)))
				data[(y * size + x) * 4 + 3] = 255 * k * k * (3 - 2 * k)
			}
		const blob = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
		blob.magFilter = blob.minFilter = THREE.LinearFilter
		blob.needsUpdate = true
		const material = new THREE.MeshBasicMaterial({
			color: '#000000',
			map: blob,
			transparent: true,
			opacity: C.opacity,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			polygonOffsetUnits: -4,
		})
		patch = { geometry: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material }
	}
	const mesh = new THREE.Mesh(patch.geometry, patch.material)
	mesh.scale.set(w + C.margin * 2, 1, l + C.margin * 2)
	mesh.position.y = C.y
	return mesh
}
