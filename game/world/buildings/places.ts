import { BUILDING_KIT, POINTS } from '../../config'
import type { NeutralPoint } from '../terrain'
import { footprintClear, type BuildContext } from './builder'
import { warehouse, waterTower } from './kit'
import { ruin } from './ruins'
import { church, house, stoneWall } from './village'

const TAU = Math.PI * 2

/**
 * Puts up to `n` buildings on the ring around a point (outside its circle): each try rolls a bearing and a distance,
 * and `build` is called where a `w` × `d` footprint is clear of roads, lanes and what already stands (`room` m apart).
 */
function onRing(
	ctx: BuildContext,
	p: NeutralPoint,
	n: number,
	[w, d, room]: readonly [number, number, number],
	build: (x: number, z: number, rot: number) => void,
) {
	const { t, rnd } = ctx
	const [r0, r1] = POINTS.ring
	for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
		const a = rnd() * TAU
		const r = r0 + rnd() * (r1 - r0)
		const x = p.x + Math.cos(a) * r
		const z = p.z + Math.sin(a) * r
		// Gable end or long side to the circle, a little askew
		const rot = -a + (rnd() < 0.5 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.4
		if (!footprintClear(t, x, z, w, d, rot)) continue
		if (ctx.list.some((b) => Math.hypot(b.box.x - x, b.box.z - z) < room)) continue
		build(x, z, rot)
		k++
	}
}

/** Low stone walls round the circle's edge, along it: cover for a tank on the point. */
function wallsAround(ctx: BuildContext, p: NeutralPoint, n: number) {
	const { rnd } = ctx
	const a0 = rnd() * TAU
	for (let k = 0; k < n; k++) {
		const a = a0 + (k * TAU) / n + (rnd() - 0.5) * 0.6
		const r = POINTS.ring[0] - 4
		stoneWall(ctx, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, a + Math.PI / 2, 12 + rnd() * 6)
	}
}

/** A hamlet: a few houses and barns round the circle, garden walls at its edge. */
function hamlet(ctx: BuildContext, p: NeutralPoint) {
	const { rnd } = ctx
	const [lo, hi] = POINTS.houses
	onRing(ctx, p, lo + Math.floor(rnd() * (hi - lo + 1)), [10.8, 14.6, 16], (x, z, rot) =>
		house(ctx, x, z, rot, rnd() < 0.3 ? 'barn' : 'house'),
	)
	wallsAround(ctx, p, POINTS.walls)
}

/** A shelled church with its yard wall, and the shells of two houses beside it. */
function churchyard(ctx: BuildContext, p: NeutralPoint) {
	const { rnd } = ctx
	onRing(ctx, p, 1, [8.6, 14.4, 18], (x, z, rot) => {
		church(ctx, x, z, rot, true)
		// The yard wall: three sides, the fourth open
		const open = Math.floor(rnd() * 4)
		for (let k = 0; k < 4; k++) {
			if (k === open) continue
			const a = -rot + (k * Math.PI) / 2
			stoneWall(ctx, x + Math.cos(a) * 15, z + Math.sin(a) * 15, a + Math.PI / 2, 18)
		}
	})
	onRing(ctx, p, 2, [15, 15, 20], (x, z, rot) =>
		ruin(ctx, x, z, 8 + rnd() * 5, 8 + rnd() * 5, rot, BUILDING_KIT.damage.point),
	)
}

/** A kolkhoz yard: two long warehouses and a water tower, a wall or two. */
function yard(ctx: BuildContext, p: NeutralPoint) {
	const { rnd } = ctx
	onRing(ctx, p, 2, [10, 21, 24], (x, z, rot) => warehouse(ctx, x, z, rot, 9 + rnd(), 17 + rnd() * 4))
	onRing(ctx, p, 1, [6, 6, 12], (x, z, rot) => waterTower(ctx, x, z, rot))
	wallsAround(ctx, p, POINTS.walls - 1)
}

/**
 * What stands at each of a frontline's middle points. The town is a settlement of its own, a height and a grove are
 * the ground and the trees (the terrain's and the props'), an open point is bare.
 */
export function pointPlaces(ctx: BuildContext) {
	for (const p of ctx.t.neutrals) {
		if (p.place === 'hamlet') hamlet(ctx, p)
		else if (p.place === 'church') churchyard(ctx, p)
		else if (p.place === 'yard') yard(ctx, p)
	}
}
