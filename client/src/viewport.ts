/**
 * The page's size in CSS pixels, read when it changes and not from `window` in a frame: every label and mark asks for
 * it between two writes of a style, and some browsers lay the page out again to answer.
 *
 * It is the size of the page's own box, watched by a `ResizeObserver`, not `window.innerWidth` at a «resize»: a
 * phone's browser may say «resize» before the window has its new size (a phone turned on its side, an installed game
 * starting), and says nothing more once it has, which left the battle drawn into the old, upright half of the screen.
 */
export const viewport = { w: window.innerWidth, h: window.innerHeight }

const listeners: ((w: number, h: number) => void)[] = []

function measure() {
	const root = document.documentElement
	const w = root.clientWidth || window.innerWidth
	const h = root.clientHeight || window.innerHeight
	if (w === viewport.w && h === viewport.h) return
	viewport.w = w
	viewport.h = h
	for (const cb of listeners) cb(w, h)
}

measure()
new ResizeObserver(measure).observe(document.documentElement)
window.addEventListener('resize', measure)
window.addEventListener('orientationchange', measure)

/** Calls `cb` each time the page's size changes. */
export function onViewport(cb: (w: number, h: number) => void) {
	listeners.push(cb)
}
