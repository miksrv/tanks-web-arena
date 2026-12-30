import { HUD, type Nation, type SightMarks, type TankDef } from '@game/config'
import type { CameraRig, CamMode } from '../camera'
import type { Tank } from '@game/tank/tank'
import { $, setAttr, setHtml, show } from './dom'

// The picture inside the gun sight: the black round the tube's field and the marks etched on the glass, by the
// vehicle's nation and class (`TankDef.marks`). The marks are drawn once per kind; only the range scale moves.

const S = HUD.sightMarks

/** The marks of a vehicle that names none of its own. */
const NATION: Record<Nation, SightMarks> = { ussr: 'threads', germany: 'triangles' }

const marksOf = (def: TankDef): SightMarks =>
	def.marks ?? (def.nation === 'germany' && def.role === 'td' ? 'assault' : NATION[def.nation])

const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`
const path = (d: string, cls = '') => `<path class="${cls}" d="${d}"/>`
const text = (x: number, y: number, s: number | string, turn = '') => `<text x="${x}" y="${y}"${turn}>${s}</text>`
/** `f` for −n … −1 and 1 … n: marks either side of the aim point. */
const bothSides = (n: number, f: (i: number) => string) =>
	Array.from({ length: n }, (_, i) => f(-i - 1) + f(i + 1)).join('')

/** An upright triangle with its tip at (x, 0), the side marks' point on the aim's level. */
const triangle = (x: number, w: number, h: number) => `M${x} 0L${x + w} ${h}L${x - w} ${h}Z`

/** The Soviet range scale, sliding past the horizontal thread: the thread cuts it at the range to the aim point. */
function ladder(): string {
	let d = ''
	let numbers = ''
	for (let m = 0; m <= S.maxRange; m += 100) {
		const y = (m / 100) * S.ladderStep
		const long = m % 200 === 0
		d += line(S.ladderX, y, S.ladderX - (long ? 26 : 14), y)
		if (long) numbers += text(S.ladderX - 44, y, m / 100)
	}
	d += line(S.ladderX, 0, S.ladderX, (S.maxRange / 100) * S.ladderStep)
	return `<g clip-path="url(#ladderWindow)"><g class="range">${path(d)}${numbers}</g></g>`
}

/** The German range ring, turning under a fixed pointer at the top: the pointer stands at the range. */
function dial(): string {
	const r = S.dialR
	let d = ''
	let numbers = ''
	for (let m = 0; m <= S.maxRange; m += 100) {
		const a = (m / 100) * S.dialStep
		const long = m % 200 === 0
		const rad = (a * Math.PI) / 180
		const at = (k: number) => `${(Math.sin(rad) * k).toFixed(1)} ${(-Math.cos(rad) * k).toFixed(1)}`
		d += `M${at(r)}L${at(r - (long ? 16 : 9))}`
		if (long) numbers += text(0, -r + 32, m / 100, ` transform="rotate(${a})"`)
	}
	return `<g class="dial"><g class="range">${path(d)}${numbers}</g>${path(`M0 ${-r - 2}l-8 -16h16Z`, 'solid')}</g>`
}

const DRAW: Record<SightMarks, () => string> = {
	// TMFD and TOP of the earlier Soviet tanks: two threads crossing on the target, broken at the middle
	threads: () =>
		path(line(0, -500, 0, -46) + line(0, 46, 0, 500) + line(-300, 0, -46, 0) + line(46, 0, 300, 0)) +
		path(bothSides(3, (i) => line(i * 60, -9, i * 60, 0))) +
		ladder(),
	// TSh of the later ones: an open chevron on the target and the side scale
	chevrons: () =>
		path('M-20 34L0 0L20 34', 'bold') +
		path(line(-300, 0, -56, 0) + line(56, 0, 300, 0)) +
		path(bothSides(5, (i) => (Math.abs(i) < 2 ? '' : line(i * 30, i % 2 ? -8 : -16, i * 30, 0)))) +
		bothSides(1, (i) => text(i * 120, -30, 16)) +
		ladder(),
	// TZF of the German tanks: the tall triangle, three small ones either side and the range ring
	triangles: () => path(triangle(0, 14, 34), 'bold') + path(bothSides(3, (i) => triangle(i * 54, 8, 18))) + dial(),
	// Sfl. ZF of the assault guns and tank destroyers: the same triangles over a scale of mils, the range set outside
	assault: () =>
		path(triangle(0, 14, 34), 'bold') +
		path(bothSides(3, (i) => triangle(i * 54, 8, 18))) +
		path(bothSides(8, (i) => line(i * 27, -58, i * 27, i % 2 ? -66 : -74)) + line(-216, -58, 216, -58)) +
		bothSides(4, (i) => text(i * 54, -90, Math.abs(i) * 10)),
	// The American and British telescopes of the Lend-Lease vehicles: a cross with bars for the range under it
	allied: () =>
		path(line(-260, 0, -46, 0) + line(46, 0, 260, 0) + line(0, -120, 0, -46) + line(0, 46, 0, 260)) +
		path([70, 110, 150, 190, 230].map((y, i) => line(-44 + i * 6, y, 44 - i * 6, y)).join('')) +
		path(bothSides(4, (i) => line(i * 65, -8, i * 65, 8))),
}

export class SightView {
	private marks: SightMarks | null = null
	/** The range the scale shows now, m: it runs after the real one, as if turned by hand. */
	private range = 0
	private scale: Element[] = []

	update(dt: number, player: Tank, rig: CameraRig, mode: CamMode) {
		// A gun without a telescope (an anti-aircraft mount) looks over open sights: no tube, no glass
		const on = mode === 'sniper' && !!player.def.sight
		const svg = $('sightMarks')
		if (!on) this.range = -1
		show($('vignette'), on)
		show(svg, on)
		if (!on) return
		const marks = marksOf(player.def)
		if (marks !== this.marks) {
			this.marks = marks
			const drawn = DRAW[marks]()
			// Twice: a pale edge under the dark line keeps it readable over a dark wood
			setHtml($('sightGlass'), `<g class="halo">${drawn}</g><g class="ink">${drawn}</g>`)
			this.scale = [...svg.querySelectorAll('.range')]
		}
		const to = Math.min(S.maxRange, Math.hypot(rig.aimPoint.x - player.pos.x, rig.aimPoint.z - player.pos.z))
		if (this.range < 0) this.range = to
		else this.range += (to - this.range) * (1 - Math.exp(-S.rangeRate * dt))
		const step = this.range / 100
		const turn =
			marks === 'triangles'
				? `rotate(${(-step * S.dialStep).toFixed(1)})`
				: `translate(0 ${(-step * S.ladderStep).toFixed(1)})`
		for (const el of this.scale) setAttr(el, 'transform', turn)
	}
}
