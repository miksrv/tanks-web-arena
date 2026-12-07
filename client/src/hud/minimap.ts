import { CAPTURE, FORD, HUD, WORLD, WORLD_HALF } from '@game/config'
import type { CaptureZone } from '@game/match/capture'
import type { RespawnTicket } from '@game/match/reserves'
import { Spotting } from '@game/match/spotting'
import type { Tank } from '@game/tank/tank'
import { fordTint } from '@game/world/buildings/landmarks'
import { PALETTE, type Arena, type Biome, type Crossing, type Terrain } from '@game/world/terrain'

type Rgb = [number, number, number]

const SIZE = HUD.minimap.size // drawing units: the map's side
const RES = HUD.minimap.res // canvas pixels per unit
const PAINT = HUD.minimap.colors
const SAT = HUD.minimap.saturation
const OUTLINE = 'rgba(10, 12, 14, 0.85)'
/** Half the side of the mapped square, m: the battlefield up to the foot of the mountains, not the ridge around it. */
const mapHalf = () => WORLD_HALF - WORLD.mountainBand + HUD.minimap.rim
/** The square the live map shows: the whole battlefield, or the battle's own square (a breakthrough's sector). */
const view = { x: 0, z: 0, half: mapHalf() }
// A point beyond the shown square is drawn on its edge
const onMap = (v: number, half: number) => Math.max(0, Math.min(SIZE, ((v + half) * SIZE) / (half * 2)))
const mx = (x: number) => onMap(x - view.x, view.half)
const mz = (z: number) => onMap(z - view.z, view.half)
/** The backdrop is always the whole battlefield. */
const baked = (v: number) => onMap(v, mapHalf())
/** Drawing units per metre of the live map. */
const scale = () => SIZE / (view.half * 2)

const hexToRgb = (h: string): Rgb => [
	parseInt(h.slice(1, 3), 16),
	parseInt(h.slice(3, 5), 16),
	parseInt(h.slice(5, 7), 16),
]

function biomeColors(terrain: Terrain): Record<Biome, Rgb> {
	const pal = PALETTE[terrain.season]
	const col: Record<Biome, Rgb> = {
		field: hexToRgb(pal.field),
		meadow: hexToRgb(pal.meadow),
		forest: hexToRgb(pal.forest),
		mountain: hexToRgb(pal.mountain),
		road: hexToRgb(pal.road),
		water: [50, 100, 140],
		mud: hexToRgb(pal.mud),
		village: hexToRgb(pal.village),
		town: hexToRgb(pal.town),
		base: hexToRgb(pal.base),
		sand: hexToRgb(pal.sand),
		rail: [70, 64, 58],
	}
	if (terrain.season === 'winter') {
		col.forest = [150, 165, 150]
		col.road = [120, 112, 105]
	}
	return col
}

/** Relief shading: mountains darken with height, lowland gets a gentle lift. */
function shadeOf(biome: Biome, h: number): number {
	if (biome === 'mountain') return 0.6 + Math.min(0.5, (h - 20) / 80)
	return 0.85 + 0.15 * Math.min(1, Math.max(0, (h - 2) / 25))
}

/** Bridges as light bars across the river, fords as bands of its light shallow water across it (as in the battle). */
function drawCrossings(ctx: CanvasRenderingContext2D, terrain: Terrain) {
	for (const cr of terrain.crossings) {
		if (cr.kind === 'bridge') {
			ctx.strokeStyle = '#f2e8cc'
			ctx.lineWidth = 2.5
			ctx.lineCap = 'round'
			ctx.beginPath()
			ctx.moveTo(baked(cr.x - cr.nx * cr.half), baked(cr.z - cr.nz * cr.half))
			ctx.lineTo(baked(cr.x + cr.nx * cr.half), baked(cr.z + cr.nz * cr.half))
			ctx.stroke()
		} else {
			// A shade lighter than in the battle: the map is small and seen at a glance
			const reach = terrain.riverWidth / 2 + 6
			ctx.strokeStyle = `#${fordTint(terrain).offsetHSL(0, 0.05, HUD.minimap.fordLighter).getHexString()}`
			ctx.lineWidth = baked(FORD.edge * 2) - baked(0)
			ctx.lineCap = 'butt'
			ctx.beginPath()
			ctx.moveTo(baked(cr.x - cr.nx * reach), baked(cr.z - cr.nz * reach))
			ctx.lineTo(baked(cr.x + cr.nx * reach), baked(cr.z + cr.nz * reach))
			ctx.stroke()
		}
	}
}

function context2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = c.getContext('2d')
	if (!ctx) throw new Error('2D canvas is not available')
	return ctx
}

/** Paint the minimap backdrop for a terrain (≈ 200k samples); install it with `Minimap.setBackdrop`. */
export function bakeMinimap(terrain: Terrain): HTMLCanvasElement {
	const c = document.createElement('canvas')
	const n = SIZE * RES
	c.width = c.height = n
	const ctx = context2d(c)
	const img = ctx.createImageData(n, n)
	const d = img.data
	const col = biomeColors(terrain)
	const half = mapHalf()
	for (let j = 0; j < n; j++) {
		for (let i = 0; i < n; i++) {
			const x = -half + (i / n) * half * 2
			const z = -half + (j / n) * half * 2
			const b = terrain.biome(x, z)
			const shade = shadeOf(b, terrain.height(x, z))
			const [r, g, bb] = col[b]
			// Richer than the palette, as the battle's picture is graded
			const grey = 0.3 * r + 0.59 * g + 0.11 * bb
			const k = (j * n + i) * 4
			d[k] = (grey + (r - grey) * SAT) * shade
			d[k + 1] = (grey + (g - grey) * SAT) * shade
			d[k + 2] = (grey + (bb - grey) * SAT) * shade
			d[k + 3] = 255
		}
	}
	ctx.putImageData(img, 0, 0)
	ctx.scale(RES, RES)
	drawCrossings(ctx, terrain)
	return c
}

/** The live minimap: backdrop, spotted tanks, the player's arrow and view cone. */
export class Minimap {
	private readonly ctx: CanvasRenderingContext2D
	private backdrop: HTMLCanvasElement | null = null
	private timer = 0
	/** Team signal pings: expanding rings that fade out. */
	private pings: { x: number; z: number; color: string; life: number }[] = []
	/** The waiting player's choice of where to come back, drawn over the map while it is enlarged. */
	pick: RespawnTicket | null = null
	/** The pointer of the enlarged map, in drawing units; null until the map is next unfolded. */
	private pointer: { x: number; y: number } | null = null
	/** The place under the pointer (index in the ticket), -1 for none. */
	private over = -1

	constructor(private readonly canvas: HTMLCanvasElement) {
		canvas.width = canvas.height = SIZE * RES
		this.ctx = context2d(canvas)
	}

	setBackdrop(c: HTMLCanvasElement) {
		this.backdrop = c
		this.timer = 0
	}

	ping(x: number, z: number, color: string) {
		this.pings.push({ x, z, color, life: HUD.minimap.pingLife })
		this.timer = 0
	}

	/** `arena`: the battle's square to show instead of the whole map (a breakthrough's sector), or null. */
	setView(arena: Arena | null) {
		const { x, z, half } = arena ?? { x: 0, z: 0, half: mapHalf() }
		if (view.x === x && view.z === z && view.half === half) return
		Object.assign(view, { x, z, half })
		this.timer = 0
	}

	/** `crossings`: the map's, a bridge brought down is crossed out. */
	update(
		dt: number,
		player: Tank,
		tanks: Tank[],
		zones: readonly CaptureZone[],
		time: number,
		crossings: readonly Crossing[],
	) {
		for (const p of this.pings) p.life -= dt
		this.pings = this.pings.filter((p) => p.life > 0)
		this.timer -= dt
		// The enlarged map carries the mouse pointer: it is redrawn every frame
		if (this.timer > 0 && !this.pick) return
		this.timer = HUD.minimap.redrawInterval
		this.draw(player, tanks, zones, time, crossings)
	}

	private draw(
		player: Tank,
		tanks: Tank[],
		zones: readonly CaptureZone[],
		time: number,
		crossings: readonly Crossing[],
	) {
		if (!this.backdrop) return
		const ctx = this.ctx
		ctx.setTransform(1, 0, 0, 1, 0, 0)
		// The shown square, cut out of the baked battlefield (what lies beyond the battlefield stays dark)
		const n = this.backdrop.width
		const half = mapHalf()
		const k = n / (half * 2)
		const side = view.half * 2 * k
		ctx.fillStyle = OUTLINE
		ctx.fillRect(0, 0, n, n)
		ctx.drawImage(
			this.backdrop,
			(view.x - view.half + half) * k,
			(view.z - view.half + half) * k,
			side,
			side,
			0,
			0,
			n,
			n,
		)
		ctx.setTransform(RES, 0, 0, RES, 0, 0)
		for (const c of crossings) if (c.down) this.drawFallen(c)
		for (const z of zones) this.drawZone(z)
		for (const t of tanks) {
			if (t !== player && Spotting.visibleTo(player.team, t, time)) this.drawTank(t)
		}
		if (player.alive) this.drawPlayer(player)
		for (const p of this.pings) this.drawPing(p)
		if (this.pick) this.drawPick(this.pick, PAINT.team[player.team], time)
		else this.pointer = null
	}

	/** Move the pointer of the enlarged map by `dx, dy` screen pixels; returns the place under it or -1. */
	movePointer(dx: number, dy: number): number {
		const pick = this.pick
		if (!pick) return -1
		const k = SIZE / (this.canvas.clientWidth || SIZE)
		const p = (this.pointer ??= { x: SIZE / 2, y: SIZE / 2 })
		p.x = Math.max(0, Math.min(SIZE, p.x + dx * k))
		p.y = Math.max(0, Math.min(SIZE, p.y + dy * k))
		const reach = (o: { zone: { radius: number } | null }) =>
			(o.zone?.radius ?? CAPTURE.radius) * scale() + HUD.minimap.pickReach
		this.over = pick.options.findIndex((o) => Math.hypot(mx(o.x) - p.x, mz(o.z) - p.y) < reach(o))
		return this.over
	}

	private drawPointer(p: { x: number; y: number }) {
		const ctx = this.ctx
		ctx.beginPath()
		ctx.moveTo(p.x, p.y)
		ctx.lineTo(p.x, p.y + 9)
		ctx.lineTo(p.x + 2.4, p.y + 6.8)
		ctx.lineTo(p.x + 6.4, p.y + 6.4)
		ctx.closePath()
		ctx.fillStyle = '#fff'
		ctx.fill()
		ctx.strokeStyle = '#111'
		ctx.lineWidth = 0.6
		ctx.stroke()
	}

	/**
	 * Where the waiting player may come back: every place has its key in a badge, an open one a ring that breathes,
	 * the chosen one a filled ring; a closed one is struck out.
	 */
	private drawPick(pick: RespawnTicket, color: string, time: number) {
		const ctx = this.ctx
		ctx.textAlign = 'center'
		ctx.textBaseline = 'middle'
		pick.options.forEach((o, i) => {
			const r = (o.zone?.radius ?? CAPTURE.radius) * scale()
			const x = mx(o.x)
			const y = mz(o.z)
			const chosen = i === pick.chosen
			if (o.open && i === this.over && !chosen) {
				ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
				ctx.beginPath()
				ctx.arc(x, y, r + 3, 0, Math.PI * 2)
				ctx.fill()
			}
			if (o.open) {
				ctx.strokeStyle = chosen ? '#fff' : color
				ctx.lineWidth = chosen ? 2 : 1
				ctx.beginPath()
				ctx.arc(x, y, r + (chosen ? 3 : 2.5 + Math.sin(time * 4 + i)), 0, Math.PI * 2)
				ctx.stroke()
			}
			if (chosen) {
				ctx.fillStyle = 'rgba(255, 255, 255, 0.3)'
				ctx.beginPath()
				ctx.arc(x, y, r + 3, 0, Math.PI * 2)
				ctx.fill()
			}
			// The key, above the circle
			const by = y - r - 8
			ctx.fillStyle = o.open ? (chosen ? '#fff' : 'rgba(14, 18, 16, 0.85)') : 'rgba(14, 18, 16, 0.55)'
			ctx.fillRect(x - 4.5, by - 4.5, 9, 9)
			ctx.fillStyle = o.open ? (chosen ? '#111' : '#fff') : 'rgba(255, 255, 255, 0.4)'
			ctx.font = `${HUD.fontStyle} 7px ${HUD.font}`
			ctx.fillText(String(i + 1), x, by + 0.5)
		})
		if (this.pointer) this.drawPointer(this.pointer)
		ctx.lineWidth = 1
	}

	private drawPing(p: { x: number; z: number; color: string; life: number }) {
		const ctx = this.ctx
		const k = 1 - p.life / HUD.minimap.pingLife
		ctx.globalAlpha = Math.min(1, p.life)
		ctx.strokeStyle = p.color
		ctx.lineWidth = 2
		for (const r of [4 + ((k * 3) % 1) * 12, 3]) {
			ctx.beginPath()
			ctx.arc(mx(p.x), mz(p.z), r, 0, Math.PI * 2)
			ctx.stroke()
		}
		ctx.globalAlpha = 1
		ctx.lineWidth = 1
	}

	/** A bridge brought down: a cross over it. */
	private drawFallen(c: Crossing) {
		const ctx = this.ctx
		const x = mx(c.x)
		const y = mz(c.z)
		const r = HUD.minimap.fallenBridge
		ctx.strokeStyle = PAINT.fallenBridge
		ctx.lineWidth = 1.6
		ctx.lineCap = 'round'
		ctx.beginPath()
		ctx.moveTo(x - r, y - r)
		ctx.lineTo(x + r, y + r)
		ctx.moveTo(x + r, y - r)
		ctx.lineTo(x - r, y + r)
		ctx.stroke()
	}

	/**
	 * A capture circle, as on the strip under the clock: a disc in its holder's colour (grey: nobody's) with its
	 * letter; a capture is an arc around it in the taker's colour.
	 */
	private drawZone(z: CaptureZone) {
		const ctx = this.ctx
		const r = HUD.minimap.pointR
		const x = mx(z.x)
		const y = mz(z.z)
		// A breakthrough's sector that is not fought over now is drawn faint; a base nobody can take has no letter
		ctx.globalAlpha = z.locked && !z.fixed ? 0.5 : 1
		ctx.beginPath()
		ctx.arc(x, y, r, 0, Math.PI * 2)
		ctx.fillStyle = z.owner === -1 ? PAINT.neutral : PAINT.team[z.owner]
		ctx.fill()
		ctx.lineWidth = 1
		ctx.strokeStyle = OUTLINE
		ctx.stroke()
		ctx.fillStyle = '#fff'
		ctx.font = `${HUD.fontStyle} 10px ${HUD.font}`
		// Centred by the letter's own ink, not by the font's line box (which sits capitals off the middle)
		ctx.textAlign = 'left'
		ctx.textBaseline = 'alphabetic'
		const m = ctx.measureText(z.label)
		const tx = x - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2
		const ty = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
		ctx.fillText(z.label, tx, ty)
		ctx.globalAlpha = 1
		if (z.points <= 0 || z.capturing === null) return
		const from = -Math.PI / 2
		ctx.lineWidth = 2
		ctx.strokeStyle = OUTLINE
		ctx.beginPath()
		ctx.arc(x, y, r + 2.2, 0, Math.PI * 2)
		ctx.stroke()
		ctx.strokeStyle = PAINT.team[z.capturing]
		ctx.beginPath()
		ctx.arc(x, y, r + 2.2, from, from + (z.points / CAPTURE.points) * Math.PI * 2)
		ctx.stroke()
		ctx.lineWidth = 1
	}

	/** A dot with a dark rim (it reads on any ground) and a stub along the hull. */
	private drawTank(t: Tank) {
		const ctx = this.ctx
		const x = mx(t.pos.x)
		const y = mz(t.pos.z)
		const colour = t.alive ? PAINT.team[t.team] : PAINT.wreck
		if (t.alive) {
			ctx.lineCap = 'round'
			for (const [width, style] of [
				[3.4, OUTLINE],
				[1.6, colour],
			] as const) {
				ctx.lineWidth = width
				ctx.strokeStyle = style
				ctx.beginPath()
				ctx.moveTo(x, y)
				ctx.lineTo(x + t.fx * 6.5, y + t.fz * 6.5)
				ctx.stroke()
			}
		}
		ctx.beginPath()
		ctx.arc(x, y, t.alive ? 3.3 : 2.6, 0, Math.PI * 2)
		ctx.fillStyle = colour
		ctx.fill()
		ctx.lineWidth = 1
		ctx.strokeStyle = OUTLINE
		ctx.stroke()
	}

	private drawPlayer(player: Tank) {
		const ctx = this.ctx
		const px = mx(player.pos.x)
		const pz = mz(player.pos.z)
		const { fx, fz } = player
		// The view sector: what this crew can spot, to its range and width (narrow through the gun sight)
		const heading = -player.viewYaw + Math.PI / 2
		const half = player.viewHalf
		ctx.fillStyle = 'rgba(255,255,255,0.12)'
		ctx.beginPath()
		ctx.moveTo(px, pz)
		ctx.arc(px, pz, player.viewRange * scale(), heading - half, heading + half)
		ctx.closePath()
		ctx.fill()
		// Arrow
		ctx.fillStyle = '#fff'
		ctx.strokeStyle = OUTLINE
		ctx.lineWidth = 1.2
		ctx.lineJoin = 'round'
		ctx.beginPath()
		ctx.moveTo(px + fx * 7, pz + fz * 7)
		ctx.lineTo(px - fx * 4.5 + fz * 4, pz - fz * 4.5 - fx * 4)
		ctx.lineTo(px - fx * 2, pz - fz * 2)
		ctx.lineTo(px - fx * 4.5 - fz * 4, pz - fz * 4.5 + fx * 4)
		ctx.closePath()
		ctx.fill()
		ctx.stroke()
		ctx.lineWidth = 1
	}
}
