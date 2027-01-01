import { COMBAT, CREW_ROLES, HUD, type CrewRole, type TankDef } from '@game/config'
import { RAD_TO_DEG } from '@game/core/math'
import type { Tank } from '@game/tank/tank'
import { $, setAttr, setStyle } from './dom'
import { tankPlan, type PlanRect, type TankPlan } from './tankPlan'

const S = HUD.status

/** What a shell may strike, as the diagram shows it: a plate of the hull, its roof, a track or the turret. */
const HIT_ZONES = ['front', 'rear', 'left', 'right', 'top', 'trackL', 'trackR', 'turret'] as const
export type HitZone = (typeof HIT_ZONES)[number]

/** The diagram on the screen, CSS px. */
const WIDE = 92
const TALL = 132
/** px a gun shows past it on any side, in the panel's padding; the rest of a long one is cut off. */
const OVERHANG = 5
/**
 * Every vehicle is drawn about as long: `px` for one of `m`, a longer one a little more and a shorter one a little
 * less (the power `grow` of the difference; 1 would be one scale for all).
 */
const LENGTH = { px: 82, m: 6.3, grow: 0.35 }
/** px from the middle to the arc that shows the side a hit came from. */
const ARC = 54

const n = (v: number) => v.toFixed(2)
const path = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`
const rect = (cls: string, r: PlanRect) =>
	`<rect class="${cls}" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="0.08"/>`
const part = (name: string, inner: string, cls = '') => `<g data-part="${name}"${cls && ` class="${cls}"`}>${inner}</g>`

/** The diagram's place on the vehicle: m a CSS px, the picture's middle, and the middle of the hull along it. */
interface Frame {
	px: number
	x: number
	y: number
	hullY: number
}

function frame(plan: TankPlan, d: TankDef): Frame {
	const { body, pivot, reach } = plan
	const end = body.y + body.h
	// A launcher's rails lie over the rear; any other gun ahead
	const launcher = d.shape.launcher !== undefined
	const length = launcher ? Math.max(end, pivot.y + reach) - body.y : body.h
	const top = launcher ? body.y : Math.min(body.y, pivot.y - reach)
	// Hull and gun fit in the picture's height with the gun ahead; turned aside, a long one is cut off at its edge
	const px = Math.max(
		length / (LENGTH.px * (length / LENGTH.m) ** LENGTH.grow),
		(body.y + length - top) / (TALL + OVERHANG * 2),
	)
	const hullY = body.y + length / 2
	// The hull stands in the middle, or as much lower as the gun ahead of it needs
	return { px, x: body.x + body.w / 2, y: Math.min(hullY, top + (TALL / 2 + OVERHANG) * px), hullY }
}

/** Where the people aboard sit round the middle of `box`; a role without its own man (a small crew) has no seat. */
function seats(roles: readonly CrewRole[], box: PlanRect, r: number): string {
	const x = box.x + box.w / 2
	const y = box.y + box.h / 2
	const dx = Math.min(box.w * 0.24, 0.6)
	const dy = Math.min(box.h * 0.2, 0.5)
	const at: Partial<Record<CrewRole, [number, number]>> = {}
	if (roles.includes('gunner')) {
		at.gunner = [x - dx, y - dy]
		at.commander = [x - dx, y + dy]
		at.loader = [x + dx, y]
	} else if (roles.includes('loader')) {
		at.commander = [x - dx, y]
		at.loader = [x + dx, y]
	} else at.commander = [x, y]
	return roles.map((role) => (at[role] ? seat(role, ...at[role], r) : '')).join('')
}
const seat = (role: CrewRole, x: number, y: number, r: number) =>
	`<circle class="crew" data-part="${role}" cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`

function schemaSvg(plan: TankPlan, view: Frame, d: TankDef, roles: readonly CrewRole[]): string {
	const { hull, running, tower, gun, pivot, body } = plan
	// The lines and the seats are as thick on every vehicle, whatever its scale
	const { px } = view
	const turns = d.shape.turret || d.shape.launcher !== undefined
	const track = d.shape.running.kind === 'tracks' ? running.left[0].w : 0
	const x0 = body.x + track
	const x1 = body.x + body.w - track
	const y0 = body.y
	const y1 = body.y + body.h
	const bands = (side: PlanRect[]) => side.map((r) => rect('trk', r)).join('')

	// What a shell may strike, drawn over the picture and lit for a while by a hit: the four plates of the hull,
	// its roof, either track and the turret or casemate
	const zone = (name: HitZone, inner: string) => part(`z-${name}`, inner, 'struck')
	const line = (name: HitZone, l: string) => zone(name, path('', l))
	const towerZone = zone('turret', path('area', tower.outline))

	// The engine lies under the rear of the hull, where the armour has it (a lorry's under its bonnet)
	const deep = body.h * COMBAT.engineShare
	const truck = d.shape.running.kind === 'truck'
	const mid = (x0 + x1) / 2
	const wide = x1 - x0
	const engine = {
		x: mid - wide * 0.3,
		y: truck ? y0 + deep * 0.15 : y1 - deep * 0.85,
		w: wide * 0.6,
		h: deep * 0.65,
	}
	// The ammunition lies behind the fighting compartment, on the right; before one at the very rear
	const midTower = turns ? pivot.y : tower.box.y + tower.box.h / 2
	const atRear = midTower > y0 + body.h * 0.62
	const rackY = midTower + (atRear ? -1 : 1) * (Math.min(tower.box.h / 2, 1.2) + 0.1)
	const rack = { x: mid + wide * 0.1, y: rackY - 0.3, w: wide * 0.34, h: 0.6 }

	// A launcher's crew sits in the cab, everyone else round the gun
	const launcher = d.shape.launcher !== undefined
	const cab = { x: x0, y: y0 + body.h * 0.24, w: wide, h: body.h * 0.18 }
	const r = px * 2.6
	const aboard = seats(
		roles.filter((role) => role !== 'driver'),
		launcher ? cab : tower.box,
		r,
	)
	const driver = roles.includes('driver')
		? seat('driver', mid - wide * 0.24, launcher ? cab.y : y0 + body.h * 0.16, r)
		: ''

	const towerArt = part('ring', path('tur', tower.outline) + path('line', tower.lines))
	// A barrel is solid; rocket rails and a siege mortar are as wide as a turret, and drawn like one
	const broad = launcher || d.gun.siege
	const gunArt = part('gun', broad ? path('tur', gun.outline) + path('line', gun.lines) : path('gun', gun.outline))
	// An open compartment and a launcher show the gun inside, a roof hides its breech
	const order = (g: string) => (d.shape.openTop || launcher ? towerArt + g : g + towerArt)
	const axis = `transform="translate(${n(pivot.x)} ${n(pivot.y)})"`
	const turning = (inner: string) => `<g ${axis}>${part('turn', inner)}</g>`
	const fighting = turns
		? turning(order(gunArt) + (launcher ? '' : aboard) + towerZone) + (launcher ? aboard : '')
		: order(turning(gunArt)) + aboard + towerZone

	const far = ARC * px
	const arc = (a: number) => `${n(Math.sin(a) * far)},${n(-Math.cos(a) * far)}`
	const vehicle =
		path('hull', hull.outline) +
		part('tracks', bands(running.left) + bands(running.right)) +
		path('line', hull.lines) +
		driver +
		zone('trackL', bands(running.left)) +
		zone('trackR', bands(running.right)) +
		zone('top', path('area', hull.outline)) +
		line('front', `M${n(x0)},${n(y0)}H${n(x1)}`) +
		line('rear', `M${n(x0)},${n(y1)}H${n(x1)}`) +
		line('left', `M${n(x0)},${n(y0)}V${n(y1)}`) +
		line('right', `M${n(x1)},${n(y0)}V${n(y1)}`) +
		part('engine', rect('mod', engine)) +
		fighting +
		part('rack', rect('mod', rack))
	const box = (over: number) => {
		const [w, h] = [(WIDE + over * 2) * px, (TALL + over * 2) * px]
		return [view.x - w / 2, view.y - h / 2, w, h].map(n)
	}
	// An svg within the svg cuts off what reaches out of it
	const [x, y, w, h] = box(OVERHANG)
	const cut = `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${vehicle}</svg>`
	return (
		`<svg viewBox="${box(0).join(' ')}" style="--px: ${px.toFixed(4)}">` +
		cut +
		`<g transform="translate(${n(view.x)} ${n(view.hullY)})">${part('hit', path('hit', `M${arc(-0.45)}A${n(far)},${n(far)} 0 0 1 ${arc(0.45)}`))}</g>` +
		`</svg>`
	)
}

/**
 * The player's vehicle from above in the status panel, drawn after its own model (`tankPlan`), its turret (a casemate:
 * its gun) turned as it stands to the hull: what is broken or burning and who is
 * wounded turns red, and a hit lights the struck part orange for a while (the whole plate, track or turret) and
 * the side it came from. The health is not
 * on it: that is the bar next to it.
 */
export class TankSchema {
	private def: TankDef | null = null
	private parts: Record<string, SVGElement | undefined> = {}
	private hitLeft = 0
	/** s each struck part stays lit. */
	private struck: Partial<Record<HitZone, number>> = {}

	/** A new round: nothing is lit. */
	reset() {
		this.struck = {}
		this.hitLeft = 0
	}

	/** A shell struck that part: it lights up and fades out. */
	hitAt(zone: HitZone) {
		this.struck[zone] = S.hitMarkLife
	}

	/** A hit from `angle` (rad from the hull's nose, + = to the left). */
	hitFrom(angle: number) {
		this.hitLeft = S.hitArc
		const hit = this.parts.hit
		if (hit) setAttr(hit, 'transform', `rotate(${(-angle * RAD_TO_DEG).toFixed(0)})`)
	}

	update(dt: number, player: Tank) {
		if (player.def !== this.def) this.build(player)
		const p = this.parts
		const state = (el: SVGElement | undefined, cls: string) => el && setAttr(el, 'class', cls)
		// The turret's yaw is to the left, the picture's to the right
		if (p.turn) setAttr(p.turn, 'transform', `rotate(${(-player.turretYaw * RAD_TO_DEG).toFixed(1)})`)
		state(p.tracks, player.tracked > 0 ? 'bad' : '')
		state(p.engine, player.burning > 0 ? 'fire' : player.engineDamaged > 0 ? 'bad' : '')
		state(p.rack, player.rackDamaged > 0 ? 'bad' : '')
		const ringBad = player.def.shape.turret && player.ringDamaged > 0
		state(p.ring, ringBad ? 'bad' : '')
		state(p.gun, player.gunDamaged > 0 ? 'bad' : '')
		for (const r of CREW_ROLES) state(p[r], player.crew.wounded[r] ? 'crew hurt' : 'crew')
		for (const zone of HIT_ZONES) {
			const left = Math.max(0, (this.struck[zone] ?? 0) - dt)
			this.struck[zone] = left
			const el = p[`z-${zone}`]
			// Red wins: a broken track or a jammed turret ring is not painted over by the hit that broke it
			const broken = zone === 'turret' ? ringBad : (zone === 'trackL' || zone === 'trackR') && player.tracked > 0
			const shown = broken ? 0 : left / S.hitMarkLife
			if (el) setStyle(el as unknown as HTMLElement, 'opacity', shown.toFixed(2))
		}
		this.hitLeft = Math.max(0, this.hitLeft - dt)
		if (p.hit) setStyle(p.hit as unknown as HTMLElement, 'opacity', (this.hitLeft / S.hitArc).toFixed(2))
	}

	private build(player: Tank) {
		this.def = player.def
		const plan = tankPlan(player.def, player.view)
		const root = $('schema')
		root.innerHTML = schemaSvg(plan, frame(plan, player.def), player.def, player.crew.seats)
		this.parts = {}
		for (const el of Array.from(root.querySelectorAll<SVGElement>('[data-part]')))
			this.parts[el.dataset.part ?? ''] = el
		this.hitLeft = 0
	}
}
