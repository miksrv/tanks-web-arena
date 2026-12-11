import { standingOf, type Standing } from '@game/match/rank'

/**
 * A rank's badge, drawn here (no picture files): a sign per rank, in the manner of the collar tabs of the time, and
 * as many of it as the level within the rank. Soldiers wear stripes and chevrons, officers their signs over a line.
 * One colour (`currentColor`), a 32 × 32 box, sharp at any size.
 */
const f = (v: number) => +v.toFixed(2)
const rect = (x: number, y: number, w: number, h: number) => `M${f(x)},${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`

/** `n` bars one under another, centred in the box. */
function bars(n: number, w = 18, h = 3, gap = 3, top = 16 - (n * h + (n - 1) * gap) / 2): string {
	return Array.from({ length: n }, (_, i) => rect(16 - w / 2, top + i * (h + gap), w, h)).join('')
}

/** `n` chevrons, points down, from `top`. */
function chevrons(n: number, top: number, pitch = 5): string {
	return Array.from({ length: n }, (_, i) => {
		const y = top + i * pitch
		return `M6,${f(y)}L16,${f(y + 6)}L26,${f(y)}V${f(y + 3)}L16,${f(y + 9)}L6,${f(y + 3)}Z`
	}).join('')
}

/** `n` signs in a row centred on the box, each drawn by `sign` from its centre's x. */
function row(n: number, w: number, gap: number, sign: (cx: number) => string): string {
	const left = 16 - (n * w + (n - 1) * gap) / 2 + w / 2
	return Array.from({ length: n }, (_, i) => sign(left + i * (w + gap))).join('')
}

function star(cx: number, cy: number, r: number): string {
	let d = ''
	for (let i = 0; i < 10; i++) {
		const a = (Math.PI / 5) * i - Math.PI / 2
		const k = i % 2 ? r * 0.42 : r
		d += `${i ? 'L' : 'M'}${f(cx + Math.cos(a) * k)},${f(cy + Math.sin(a) * k)}`
	}
	return d + 'Z'
}

/** The line an officer's signs stand over. */
const LINE = rect(3, 23, 26, 1.6)

const SIGNS: Record<Standing['rank'], (n: number) => string> = {
	private: (n) => bars(n),
	corporal: (n) => chevrons(n, 16 - (9 + (n - 1) * 5) / 2),
	// Chevrons under a bar
	sergeant: (n) => {
		const top = 16 - (14 + (n - 1) * 5) / 2
		return rect(6, top, 20, 3) + chevrons(n, top + 5)
	},
	// A wide stripe over thin ones
	sergeantMajor: (n) => {
		const top = 16 - (6 + n * 5) / 2
		return rect(5, top, 22, 6) + bars(n, 22, 2.5, 2.5, top + 8.5)
	},
	lieutenant: (n) => row(n, 5.5, 1.8, (x) => rect(x - 2.75, 12.5, 5.5, 5.5)) + LINE,
	captain: (n) => row(n, 4.6, 2.2, (x) => rect(x - 2.3, 8.5, 4.6, 11)) + LINE,
	major: (n) => row(n, 5.6, 1.8, (x) => `M${f(x)},8L${f(x + 2.8)},14L${f(x)},20L${f(x - 2.8)},14Z`) + LINE,
	colonel: (n) => row(n, 6.8, 0.6, (x) => star(x, 14, 3.6)) + LINE + rect(3, 26.2, 26, 1.6),
}

/** The badge of `s`. */
export function rankIcon(s: Standing): string {
	return `<svg class="rankicon" viewBox="0 0 32 32" aria-hidden="true"><path d="${SIGNS[s.rank](s.step)}"/></svg>`
}

/** The badge of a rank known by its level alone (another tanker's). */
export function levelIcon(level: number): string {
	let icon = byLevel.get(level)
	if (!icon) byLevel.set(level, (icon = rankIcon(standingOf(level))))
	return icon
}

/** Drawn once a level: the labels over the vehicles ask every frame. */
const byLevel = new Map<number, string>()
