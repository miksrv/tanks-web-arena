import * as THREE from 'three'
import { placeY } from '../../core/geometryBuilder'
import { C, groundUnder, type BuildContext } from './builder'
import { boxFrame, gables, hipRoof, roofColor, turned } from './houses'
import { arch, ends, gable, rafters } from './roofs'

// Buildings a map may roll (BUILDING_KIT): brick houses, warehouses, chapels and water towers. The game has several forms
// of each on the same ground; a map builds the one or two its kit holds.

/** One of the forms the map's kit holds. */
const oneOf = (ctx: BuildContext, forms: readonly number[]) => forms[Math.floor(ctx.look() * forms.length)]

/**
 * Two-storey brick or plaster house, two rows of windows, a chimney. Form 0 has a cornice between the floors and a gable
 * roof, form 1 a timber upper floor on a brick one under a hipped roof, form 2 a stair bay up its long front.
 */
export function brickHouse(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('brick', () => {
		const { t, b, rnd } = ctx
		const w = 7 + rnd() * 1.5
		const d = 9 + rnd() * 2
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const h = 6
		const at = boxFrame(x, z, rot)
		const wall = rnd() < 0.6 ? C.brick : C.plaster
		const form = oneOf(ctx, t.kit.brickForms)
		b.box(w + 0.24, 0.7, d + 0.24, C.stone, x, y + 0.25, z, rot)
		const roof = roofColor(ctx, rnd() < 0.5 ? C.roof : C.roofGrey)
		if (form === 1) {
			b.box(w - 0.1, 3, d - 0.1, wall, x, y + 1.5, z, rot)
			b.box(w, h - 3, d, C.plank, x, y + 3 + (h - 3) / 2, z, rot)
			b.box(w + 0.16, 0.22, d + 0.16, C.timber, x, y + 3.05, z, rot)
			for (const i of [-1, 1]) {
				for (const j of [-1, 1]) {
					const [px, pz] = at((i * w) / 2, (j * d) / 2)
					b.box(0.3, h - 3, 0.3, C.timber, px, y + 3 + (h - 3) / 2, pz, rot)
				}
			}
			b.shape(hipRoof(w + 1.1, 2.4, d + 1.1), roof, turned(x, y + h, z, rot))
		} else {
			b.box(w, h, d, wall, x, y + h / 2, z, rot)
			b.box(w + 0.2, 0.2, d + 0.2, C.brickDark, x, y + 3.1, z, rot) // cornice
			b.box(w + 0.3, 0.25, d + 0.3, C.brickDark, x, y + h - 0.1, z, rot) // eaves
			b.prism(w + 0.9, 2.4, d + 0.7, roof, x, y + h, z, rot)
			gables(ctx, at, rot, wall, y + h, [w + 0.9, 2.4, d + 0.7])
		}
		if (form === 2) {
			// The stair bay on both long fronts: a pilaster of wall with a tall window, under a gable of its own
			b.box(w + 0.5, h + 0.9, 2.6, wall, x, y + (h + 0.9) / 2, z, rot)
			b.prism(3.2, 1.3, w + 0.8, roof, x, y + h + 0.9, z, rot + Math.PI / 2)
			b.box(w + 0.6, 3.4, 0.9, C.window, x, y + 4, z, rot)
		}
		const [ex, ez] = at(0, d / 2 + 0.03)
		b.box(1.1, 2.2, 0.06, C.timber, ex, y + 1.4, ez, rot) // door
		for (const side of [1, -1]) {
			for (const fy of [1.6, 4.5]) {
				for (let k = -1; k <= 1; k++) {
					if (form === 2 && k === 0) continue
					const [wx, wz] = at(side * (w / 2 + 0.03), k * d * 0.3)
					b.box(0.05, 1.1, 0.8, C.window, wx, y + fy, wz, rot)
					const [sx, sz] = at(side * (w / 2 + 0.06), k * d * 0.3)
					b.box(0.14, 0.1, 1.1, C.trim, sx, y + fy - 0.62, sz, rot) // sill
				}
			}
		}
		const [cx, cz] = at(-w * 0.2, d * 0.3)
		b.box(0.7, 1.6, 0.7, C.brickDark, cx, y + h + 1.8, cz, rot) // chimney
		ctx.place('brickHouse', x, z, w, d, rot, y, h + 2.4)
	})
}

/**
 * Warehouse, long and low, plank or brick, wide doors in both gable ends. Form 0 has a plain gable roof, form 1 a
 * barrel roof of sheet iron on low walls, form 2 a loading dock along one side under a canopy, form 3 is a brick store
 * with piers, its gable ends raised over the roof.
 */
export function warehouse(ctx: BuildContext, x: number, z: number, rot: number, w: number, d: number) {
	const { t, b, rnd } = ctx
	const y = groundUnder(t, x, z, w, d, rot) - 0.3
	const at = boxFrame(x, z, rot)
	const form = oneOf(ctx, t.kit.storeForms)
	const wall = rnd() < 0.5 && form !== 3 ? C.plank : C.brick
	ctx.structure(wall === C.brick ? 'brick' : 'wood', () => {
		const roof = roofColor(ctx, C.roofGrey)
		const h = form === 1 ? 2.6 : 4
		// The dock takes its width from the building: the ground under the whole is the same
		const dock = form === 2 ? 2 : 0
		const side = ctx.look() < 0.5 ? 1 : -1
		const mid = (-side * dock) / 2
		const bw = w - dock
		const [mx, mz] = at(mid, 0)
		b.box(bw, h, d, wall, mx, y + h / 2, mz, rot)
		if (form === 1) {
			const p = arch(w + 0.4, 4)
			b.profile(p, d + 0.4, roof, x, y + h, z, rot)
			ends(ctx, at, rot, wall, y + h, p, d + 0.4)
			rafters(ctx, at, rot, y + h, arch(w, 3.8), d)
			// The seams of the sheet iron
			for (let k = -2; k <= 2; k++) {
				const [sx, sz] = at(0, k * d * 0.2)
				b.profile(arch(w + 0.56, 4.08), 0.16, C.slate, sx, y + h, sz, rot)
			}
		} else if (form === 3) {
			b.prism(w + 0.3, 2.2, d - 0.8, roof, x, y + h, z, rot)
			rafters(ctx, at, rot, y + h, gable(w, 2.1), d - 1)
			for (const end of [1, -1]) {
				const [ex, ez] = at(0, end * (d / 2 - 0.2))
				b.box(w + 0.1, 0.9, 0.5, wall, ex, y + h + 0.4, ez, rot)
				b.box(w * 0.62, 1, 0.5, wall, ex, y + h + 1.3, ez, rot)
				b.box(w * 0.3, 0.9, 0.5, wall, ex, y + h + 2.2, ez, rot)
				b.box(w * 0.3 + 0.2, 0.14, 0.66, C.trim, ex, y + h + 2.7, ez, rot)
			}
			for (const s of [1, -1]) {
				for (let k = 0; k < 6; k++) {
					const [px, pz] = at(s * (w / 2 + 0.08), (k / 5 - 0.5) * (d - 0.6))
					b.box(0.3, h, 0.6, C.brickDark, px, y + h / 2, pz, rot)
				}
			}
		} else {
			b.prism(bw + 0.8, 2.6, d + 0.6, roof, mx, y + h, mz, rot)
			gables(ctx, boxFrame(mx, mz, rot), rot, wall, y + h, [bw + 0.8, 2.6, d + 0.6])
			rafters(ctx, boxFrame(mx, mz, rot), rot, y + h, gable(bw, 2.4), d)
		}
		for (const end of [1, -1]) {
			const [dx, dz] = at(mid, end * (d / 2 + 0.06))
			b.box(3.2, Math.min(3, h - 0.3), 0.06, C.window, dx, y + Math.min(3, h - 0.3) / 2, dz, rot)
		}
		for (const s of [1, -1]) {
			for (let k = -2; k <= 2; k++) {
				const [wx, wz] = at(mid + s * (bw / 2 + 0.03), k * d * 0.2)
				b.box(0.05, 0.5, 1.0, C.window, wx, y + h - 0.7, wz, rot)
			}
		}
		if (dock) {
			const off = side * (w / 2 - dock / 2)
			const [px, pz] = at(off, 0)
			b.box(dock, 1.1, d * 0.94, C.concrete, px, y + 0.55, pz, rot)
			b.box(dock + 0.5, 0.14, d * 0.94, roof, px, y + 3.7, pz, rot)
			for (let k = 0; k < 4; k++) {
				const [qx, qz] = at(side * (w / 2 - 0.15), (k / 3 - 0.5) * d * 0.88)
				b.box(0.2, 2.6, 0.2, C.timber, qx, y + 2.4, qz, rot)
				if (k === 3) continue
				const [cx, cz] = at(off - side * 0.4, ((k + 0.5) / 3 - 0.5) * d * 0.88)
				b.box(1, 0.8 + (k % 2) * 0.3, 1.2, C.plank, cx, y + 1.5 + (k % 2) * 0.15, cz, rot)
			}
			ctx.place('warehouse', px, pz, dock, d * 0.94, rot, y, 1.7)
		}
		ctx.place('warehouse', mx, mz, bw, d, rot, y, h + (form === 1 ? 3.6 : 2.6))
	})
}

/** Small chapel: plastered walls, a gable roof and a belfry with a spire over the door. */
export function chapel(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('brick', () => {
		const { t, b } = ctx
		const w = 5
		const d = 7.5
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const h = 4.2
		const at = boxFrame(x, z, rot)
		b.box(w + 0.24, 0.7, d + 0.24, C.stone, x, y + 0.25, z, rot)
		b.box(w, h, d, C.church, x, y + h / 2, z, rot)
		b.prism(w + 0.6, 2.2, d + 0.4, roofColor(ctx, C.roofGrey), x, y + h, z, rot)
		gables(ctx, at, rot, C.church, y + h, [w + 0.6, 2.2, d + 0.4])
		for (const side of [1, -1]) {
			for (const k of [-0.2, 0.25]) {
				const [wx, wz] = at(side * (w / 2 + 0.03), k * d)
				b.box(0.06, 1.9, 0.7, C.window, wx, y + 2.3, wz, rot)
			}
		}
		const [bx, bz] = at(0, -d / 2 + 1.2)
		b.box(2, 2.6, 2, C.church, bx, y + h + 1.3, bz, rot)
		b.shape(new THREE.ConeGeometry(1.4, 2.6, 4), C.dome, placeY(bx, y + h + 3.9, bz, rot + Math.PI / 4))
		b.box(0.12, 1.4, 0.12, C.church, bx, y + h + 5.9, bz)
		b.box(0.7, 0.12, 0.12, C.church, bx, y + h + 6.2, bz, rot)
		const [dx, dz] = at(0, -d / 2 - 0.03)
		b.box(1.2, 2.1, 0.05, C.window, dx, y + 1.05, dz, rot) // door
		ctx.place('chapel', x, z, w, d, rot, y, h + 2.2)
		ctx.place('chapel', bx, bz, 2, 2, rot, y, h + 5.2)
	})
}

/** Water tower, 15 m tall: a timber tank on a brick shaft, an iron tank on a timber trestle, or brick all the way up. */
export function waterTower(ctx: BuildContext, x: number, z: number, rot: number) {
	const form = ctx.t.kit.waterTowerForm
	ctx.structure(form === 1 ? 'wood' : 'brick', () => {
		const { t, b } = ctx
		const y = t.height(x, z) - 0.3
		const shaft = 10
		const at = boxFrame(x, z, rot)
		const roof = roofColor(ctx, C.roofGrey)
		if (form === 1) {
			for (const i of [-1, 1]) {
				for (const j of [-1, 1]) {
					const [px, pz] = at(i * 1.9, j * 1.9)
					b.box(0.45, shaft, 0.45, C.timber, px, y + shaft / 2, pz, rot)
				}
			}
			for (const up of [0.4, 3.4, 6.6]) {
				for (const k of [-1, 1]) {
					const [ax, az] = at(k * 1.9, 0)
					b.box(0.2, 0.3, 3.8, C.timber, ax, y + up, az, rot)
					const [cx, cz] = at(0, k * 1.9)
					b.box(3.8, 0.3, 0.2, C.timber, cx, y + up, cz, rot)
				}
			}
			// The pipe down the middle, the platform, the tank with its hoops
			b.box(0.6, shaft, 0.6, C.slate, x, y + shaft / 2, z, rot)
			b.box(5.4, 0.3, 5.4, C.plank, x, y + shaft + 0.1, z, rot)
			b.shape(new THREE.CylinderGeometry(2.5, 2.5, 3.6, 12), C.slate, placeY(x, y + shaft + 2, z, rot))
			for (const k of [0.7, 2, 3.3])
				b.shape(new THREE.CylinderGeometry(2.57, 2.57, 0.16, 12), C.stone, placeY(x, y + shaft + k, z, rot))
			b.shape(new THREE.ConeGeometry(2.8, 1.4, 12), roof, placeY(x, y + shaft + 4.5, z, rot))
			ctx.place('tower', x, z, 4.6, 4.6, rot, y, shaft + 5)
			return
		}
		if (form === 2) {
			b.shape(new THREE.CylinderGeometry(2.1, 2.5, shaft, 8), C.brick, placeY(x, y + shaft / 2, z, rot))
			b.shape(new THREE.CylinderGeometry(2.9, 2.1, 1.2, 8), C.brickDark, placeY(x, y + shaft + 0.6, z, rot))
			b.shape(new THREE.CylinderGeometry(2.9, 2.9, 2.6, 8), C.brick, placeY(x, y + shaft + 2.5, z, rot))
			b.shape(new THREE.CylinderGeometry(3.1, 3.1, 0.3, 8), C.trim, placeY(x, y + shaft + 3.8, z, rot))
			b.shape(new THREE.ConeGeometry(3.3, 2.6, 8), roof, placeY(x, y + shaft + 5.2, z, rot))
			for (const k of [0, 1]) b.box(k ? 5.5 : 0.7, 1.1, k ? 0.7 : 5.5, C.window, x, y + shaft + 2.5, z, rot)
			for (const up of [4, 7]) b.box(0.6, 1.1, 4.5, C.window, x, y + up, z, rot)
		} else {
			b.shape(new THREE.CylinderGeometry(2.0, 2.4, shaft, 8), C.brick, placeY(x, y + shaft / 2, z, rot))
			b.shape(new THREE.CylinderGeometry(3.2, 3.0, 3.6, 10), C.timber, placeY(x, y + shaft + 1.8, z, rot))
			b.shape(new THREE.ConeGeometry(3.6, 1.8, 10), roof, placeY(x, y + shaft + 4.5, z, rot))
		}
		const [dx, dz] = at(0, 2.3)
		b.box(1.1, 2.1, 0.3, C.window, dx, y + 1.05, dz, rot) // door
		ctx.place('tower', x, z, 5.6, 5.6, rot, y, shaft + 5.4)
	})
}
