import { C, groundUnder, type BuildContext } from './builder'
import { boxFrame } from './houses'

/**
 * How badly the zone round (x, z) was hit, within [lo, hi]: 0 is whole, 1 flattened. It comes from the place alone,
 * so a zone has the same damage every time its map is built and no roll of the layout is spent on it.
 */
export function zoneDamage(x: number, z: number, [lo, hi]: readonly [number, number]): number {
	const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
	return lo + (s - Math.floor(s)) * (hi - lo)
}

/**
 * A burnt-out village house: the charred bottom logs round a floor of ash and the brick stove with its chimney,
 * which is all a fire leaves of a log house. The logs are low enough to shoot over and solid enough to stop a hull.
 */
export function burntHouse(ctx: BuildContext, x: number, z: number, rot: number) {
	ctx.structure('wood', () => {
		const { t, b, rnd } = ctx
		const w = 5 + rnd() * 2.5
		const d = 6 + rnd() * 3
		const y = groundUnder(t, x, z, w, d, rot) - 0.3
		const at = boxFrame(x, z, rot)
		const char = C.timber.clone().multiplyScalar(0.55)
		b.box(w + 0.24, 0.5, d + 0.24, C.stone, x, y + 0.2, z, rot)
		b.box(w - 0.6, 0.12, d - 0.6, C.rubble, x, y + 0.5, z, rot)
		// What is left of the four walls, each to its own height
		const sides: [number, number, number, number][] = [
			[-w / 2, 0, 0.45, d],
			[w / 2, 0, 0.45, d],
			[0, -d / 2, w, 0.45],
			[0, d / 2, w, 0.45],
		]
		for (const [lx, lz, ww, dd] of sides) {
			const h = 0.5 + rnd() * 1.3
			const [wx, wz] = at(lx, lz)
			b.box(ww, h, dd, char, wx, y + 0.4 + h / 2, wz, rot)
			ctx.place('ruin', wx, wz, ww, dd, rot, y, h + 0.4)
		}
		const [sx, sz] = at(w * 0.15, -d * 0.1)
		b.box(1.7, 1.6, 2.1, C.whitewash, sx, y + 1.2, sz, rot)
		b.box(0.75, 5.2, 0.75, C.brickDark, sx, y + 2.6, sz, rot)
		b.box(0.95, 0.14, 0.95, C.stone, sx, y + 5.25, sz, rot)
		ctx.place('ruin', sx, sz, 1.7, 2.1, rot, y, 2)
		ctx.place('ruin', sx, sz, 0.75, 0.75, rot, y, 5.2)
		// A fallen rafter or two
		for (let k = 0; k < 2; k++) {
			const [rx, rz] = at((rnd() - 0.5) * w * 0.6, (rnd() - 0.5) * d * 0.6)
			b.box(0.2, 0.2, 3 + rnd() * 2, char, rx, y + 0.7, rz, rot + rnd() * 3)
		}
	})
}
