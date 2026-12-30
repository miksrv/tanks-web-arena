import * as THREE from 'three'
import { DESTRUCTION, type Material, type StructureState } from '../../config'
import { mulberry32 } from '../../core/noise'
import { OBB } from '../obb'
import type { Crossing } from '../terrain'
import { C, STATE_BIT, type Building, type BuildingBuilder, type BoxSpec, type Piece } from './builder'

const D = DESTRUCTION

/**
 * A destructible building or bridge: everything one generator call drew and placed. Its state (4 whole … 1
 * destroyed) comes from its hit points; the colliders follow it (lower walls, none at all, or a heap), and the
 * geometry of all four states is in the scenery mesh, each piece drawn only in the states it belongs to.
 */
export interface Structure {
	/** Its number: its index in `Buildings.structures` + 1 (0 tags what is no structure). */
	id: number
	material: Material
	/** A town building: destroyed, it is a heap of rubble that still stops shells and the view. */
	rubble: boolean
	/** The crossing it carries, for a bridge. */
	bridge: Crossing | null
	/** Its footprint in its own frame, from its ground (`base`) to its top: for blasts, rubble and the heap. */
	area: OBB
	base: number
	top: number
	/** Its colliders (indices in `Buildings.list`); `heap`: the heap's, −1 for none. */
	colliders: number[]
	heap: number
	hp: number
	maxHp: number
	state: StructureState
	/** World y where states 3 and 2 cut it. */
	cut3: number
	cut2: number
}

/** The state that `hp` of `max` leaves: a third of them lost per state, none left is 1. */
export function stateOf(hp: number, max: number): StructureState {
	if (hp <= 0) return 1
	return Math.min(4, 1 + Math.ceil((3 * hp) / max)) as StructureState
}

/** Hit points of a building of `material` whose colliders are `boxes` (`DESTRUCTION.hp`). */
export function buildingHp(material: Material, boxes: readonly Building[]): number {
	let volume = 0
	for (const b of boxes) volume += 4 * b.box.hw * b.box.hd * (b.top - b.box.y0 - 0.5)
	const { power, min, max, k } = D.hp
	return Math.round(Math.max(min, Math.min(max, k[material] * Math.max(1, volume) ** power)))
}

/** The footprint round `boxes` in the frame of the largest of them, from `base` to `top`. */
export function footprint(boxes: readonly Building[], base: number, top: number): OBB {
	let main = boxes[0].box
	for (const b of boxes) if (b.box.hw * b.box.hd > main.hw * main.hd) main = b.box
	const c = main.cos
	const s = main.sin
	let x0 = Infinity
	let x1 = -Infinity
	let z0 = Infinity
	let z1 = -Infinity
	for (const { box } of boxes) {
		for (const [i, j] of CORNERS) {
			const [wx, wz] = box.toWorld(i * box.hw, j * box.hd)
			const dx = wx - main.x
			const dz = wz - main.z
			const lx = dx * c - dz * s
			const lz = dx * s + dz * c
			x0 = Math.min(x0, lx)
			x1 = Math.max(x1, lx)
			z0 = Math.min(z0, lz)
			z1 = Math.max(z1, lz)
		}
	}
	const [cx, cz] = main.toWorld((x0 + x1) / 2, (z0 + z1) / 2)
	return new OBB(cx, cz, (x1 - x0) / 2, (z1 - z0) / 2, main.rot, base, top)
}
const CORNERS = [
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
] as const

/**
 * The top the cuts are measured from: a thin stack or lookout high over a building counts for little (its colliders'
 * tops weighed by their volumes, with `DESTRUCTION.cut.over` to spare), or its first state would leave the roof whole.
 */
export function bodyTop(boxes: readonly Building[], base: number, top: number): number {
	let volume = 0
	let sum = 0
	for (const { box, top: t } of boxes) {
		const v = box.hw * box.hd * (t - base)
		volume += v
		sum += v * (t - base)
	}
	return volume > 0 ? Math.min(top, base + (sum / volume) * D.cut.over) : top
}

/** Where states 3 and 2 cut a structure from `base` to `top` (`DESTRUCTION.cut`). */
export function cuts(base: number, top: number): [number, number] {
	const h = top - base
	return [base + Math.max(D.cut[3].min, h * D.cut[3].share), base + Math.max(D.cut[2].min, h * D.cut[2].share)]
}

/** Distance on the ground from (x, z) to the box (0 inside it). */
export function boxDist(b: OBB, x: number, z: number): number {
	const dx = x - b.x
	const dz = z - b.z
	const lx = Math.abs(dx * b.cos - dz * b.sin) - b.hw
	const lz = Math.abs(dx * b.sin + dz * b.cos) - b.hd
	return Math.hypot(Math.max(0, lx), Math.max(0, lz))
}

/** A box's local (along its width, along its depth) → world, as `BuildingBuilder.box` turns it. */
const frame = (p: { x: number; z: number; rot: number }) => {
	const c = Math.cos(p.rot)
	const s = Math.sin(p.rot)
	return (lx: number, lz: number): [number, number] => [p.x + lx * c + lz * s, p.z - lx * s + lz * c]
}

/**
 * Draw the four states of structure `s` from the pieces it was built of. State 4 is every piece as built. Each lower
 * state keeps what stands below its cut; a box across the cut is broken off in uneven steps (a wide solid one as a
 * hollow shell of four walls), anything else across it is gone unless it stands on the ground, when it is squashed
 * down to the cut. State 1 keeps only the footing; each state adds its rubble, a town building's state 1 its heap.
 */
export function drawStates(b: BuildingBuilder, s: Structure, pieces: readonly Piece[]) {
	const rnd = mulberry32(Math.floor(s.area.x * 73.13 + s.area.z * 19.71) ^ 0x5bd1e995)
	const cut = [0, s.base + D.cut.footing, s.cut2, s.cut3, Infinity]
	const h = s.top - s.base
	// The highest a whole wide box stands in each state: its top gets a dark lid there, the inside of the shell
	const lids: Piece[][] = [[], [], [], []]
	for (const p of pieces) {
		if (p.mask !== null) {
			emitPiece(b, p, s.id, p.mask)
			continue
		}
		let mask = STATE_BIT[4]
		for (const st of [3, 2, 1] as const) if (p.hi <= cut[st] + 0.02) mask |= STATE_BIT[st]
		emitPiece(b, p, s.id, mask)
		for (const st of [3, 2, 1] as const) {
			if (mask & STATE_BIT[st]) {
				if (st > 1 && wide(p.box)) lids[st].push(p)
				continue
			}
			if (p.lo >= cut[st] - 0.05) continue
			if (p.box) breakBox(b, s, p.box, p.color, st, cut[st], p.hi, rnd)
			else if (p.lo < s.base + h * 0.25) squash(b, s, p, STATE_BIT[st], cut[st])
		}
	}
	for (const st of [3, 2] as const) {
		const top = Math.max(-Infinity, ...lids[st].map((p) => p.hi))
		for (const p of lids[st]) if (p.hi > top - 0.05 && p.box) lid(b, s, p.box, STATE_BIT[st])
	}
	// A bridge's wreck is drawn by hand (it lies in the river, not on a ground of its own)
	if (!s.bridge) rubble(b, s, rnd)
}

/** A box at least `DESTRUCTION.shell` wide: a solid block of a building, which breaks as a shell of walls. */
const wide = (p: BoxSpec | null): p is BoxSpec => !!p && Math.min(p.w, p.d) >= D.shell.width

function emitPiece(b: BuildingBuilder, p: Piece, id: number, mask: number) {
	if (p.box) b.emitBox(p.box, p.color, id, mask)
	else if (p.geo && p.m) b.emit(p.geo, p.color, p.m, id, mask)
}

/** A piece standing on the ground, squashed down to the cut (a cylinder of a tower comes out shorter). */
function squash(b: BuildingBuilder, s: Structure, p: Piece, bit: number, cut: number) {
	if (!p.geo || !p.m || cut - p.lo < 0.15) return
	const k = (cut - p.lo) / (p.hi - p.lo)
	const m = new THREE.Matrix4()
		.makeTranslation(0, p.lo, 0)
		.multiply(new THREE.Matrix4().makeScale(1, k, 1))
		.multiply(new THREE.Matrix4().makeTranslation(0, -p.lo, 0))
		.multiply(p.m)
	b.emit(p.geo, p.color, m, s.id, bit)
}

/** How high a piece broken off at `cut` stands in state `st`, from its bottom `lo` (its top was `hi`). */
function brokenHeight(st: number, lo: number, cut: number, hi: number, rnd: () => number): number {
	if (st === 3) return cut - lo + rnd() * D.cut.jag * (hi - cut)
	if (st === 2) return rnd() < 0.2 ? Math.min(0.6, cut - lo) : Math.min(hi - lo, (cut - lo) * (0.75 + rnd() * 0.5))
	return Math.min(cut - lo, 0.2 + rnd() * 0.35)
}

/**
 * A box across the cut of state `st`: a wide solid one turns into a shell of four walls, a long one into pieces of
 * uneven heights, a short one into one piece; trims and window panes (too thin or too low to break) are gone.
 */
function breakBox(
	b: BuildingBuilder,
	s: Structure,
	p: BoxSpec,
	color: THREE.Color,
	st: 1 | 2 | 3,
	cut: number,
	hi: number,
	rnd: () => number,
) {
	if (Math.min(p.w, p.d) < 0.15 || p.h < 0.6) return
	const lo = p.y - p.h / 2
	const bit = STATE_BIT[st]
	const at = frame(p)
	/** A wall `len` long along its local x (`alongW`) or z, centred at (lx, lz), in steps. */
	const wall = (lx: number, lz: number, len: number, thick: number, alongW: boolean) => {
		const n = len > 3 ? Math.max(2, Math.round(len / 2.6)) : 1
		for (let i = 0; i < n; i++) {
			const off = ((i + 0.5) / n - 0.5) * len
			const hh = brokenHeight(st, lo, cut, hi, rnd)
			if (hh < 0.12) continue
			const [x, z] = at(lx + (alongW ? off : 0), lz + (alongW ? 0 : off))
			const w = alongW ? len / n : thick
			const d = alongW ? thick : len / n
			b.emitBox({ w, h: hh, d, x, y: lo + hh / 2, z, rot: p.rot }, color, s.id, bit)
		}
	}
	if (wide(p) && p.h >= D.shell.height) {
		const t = D.shell.wall
		wall(0, p.d / 2 - t / 2, p.w, t, true)
		wall(0, -p.d / 2 + t / 2, p.w, t, true)
		wall(p.w / 2 - t / 2, 0, p.d - 2 * t, t, false)
		wall(-p.w / 2 + t / 2, 0, p.d - 2 * t, t, false)
		return
	}
	if (p.w >= p.d) wall(0, 0, p.w, p.d, true)
	else wall(0, 0, p.d, p.w, false)
}

/** A dark lid on the top of a wide box left standing open to the sky: from above, the inside of the shell. */
function lid(b: BuildingBuilder, s: Structure, p: BoxSpec, bit: number) {
	const t = D.shell.wall
	if (p.w <= 2 * t || p.d <= 2 * t) return
	b.emitBox({ ...p, w: p.w - 2 * t, d: p.d - 2 * t, h: 0.06, y: p.y + p.h / 2 + 0.02 }, INSIDE, s.id, bit)
}
const INSIDE = C.rubble.clone().multiplyScalar(0.45)
const CHAR = C.timber.clone().multiplyScalar(0.5)

/**
 * What each state leaves on the ground: lumps of brick or charred timber inside the footprint, more the worse it
 * is, kept in the lower states too; in state 1 a low mound, or a town building's heap.
 */
function rubble(b: BuildingBuilder, s: Structure, rnd: () => number) {
	const a = s.area
	const at = frame(a)
	const color = s.material === 'wood' ? CHAR : C.rubble
	const area = 4 * a.hw * a.hd
	const lumps = (n: number, size: number, mask: number, y: number) => {
		for (let i = 0; i < n; i++) {
			const [x, z] = at((rnd() - 0.5) * a.hw * 1.6, (rnd() - 0.5) * a.hd * 1.6)
			const sz = size * (0.6 + rnd() * 0.8)
			const m = new THREE.Matrix4().compose(
				new THREE.Vector3(x, y + sz * 0.2, z),
				new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(), rnd() * 6, rnd())),
				new THREE.Vector3(sz * 1.1, sz * 0.4, sz * 0.85),
			)
			b.emit(LUMP, color, m, s.id, mask)
		}
	}
	const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)))
	// The floor is a little under the ground round it (`groundUnder`): rubble lies on the ground, not in it
	const floor = s.base + 0.3
	lumps(clamp(area / 60, 1, 4), 0.55, STATE_BIT[3] | STATE_BIT[2] | STATE_BIT[1], floor)
	lumps(clamp(area / 35, 2, 6), 0.75, STATE_BIT[2] | STATE_BIT[1], floor)
	const tall = s.rubble ? D.heap : 0.9
	const mound = (lx: number, lz: number, sx: number, sy: number, sz: number, turn: number) => {
		const [x, z] = at(lx, lz)
		const m = new THREE.Matrix4().compose(
			new THREE.Vector3(x, s.base - 0.1, z),
			new THREE.Quaternion().setFromAxisAngle(UP, a.rot + turn),
			new THREE.Vector3(sx, sy, sz),
		)
		b.emit(MOUND, color, m, s.id, STATE_BIT[1])
	}
	if (!s.rubble) {
		mound(0, 0, a.hw * 0.8, tall, a.hd * 0.8, 0)
		lumps(clamp(area / 25, 3, 8), 0.7, STATE_BIT[1], s.base + tall * 0.6)
		return
	}
	// A town building's heap: a broad mound with a higher one on it toward a corner, chunks all over
	mound(0, 0, a.hw * 0.95, tall, a.hd * 0.95, 0)
	const cx = (rnd() - 0.5) * a.hw * 0.6
	const cz = (rnd() - 0.5) * a.hd * 0.6
	mound(cx, cz, a.hw * 0.55, tall * 1.25, a.hd * 0.55, rnd() * 3)
	lumps(clamp(area / 12, 6, 14), 1.1, STATE_BIT[1], s.base + tall * 0.7)
}
const UP = new THREE.Vector3(0, 1, 0)
/** A chunk of rubble: few faces, it is drawn many times over. */
const LUMP = new THREE.OctahedronGeometry(1, 0)
const MOUND = new THREE.SphereGeometry(1, 7, 2, 0, Math.PI * 2, 0, Math.PI / 2)
