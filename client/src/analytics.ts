// Visit counters of the site: Yandex Metrika and Google Analytics. Only in the production build, and only once the
// game is on screen, so they never slow its start. The ids are public by nature.

const METRIKA_ID = 114865175
const GA_ID = 'G-HV2064CT6C'

type Queue = ((...args: unknown[]) => void) & { a?: unknown[][]; l?: number }

declare global {
	interface Window {
		ym?: Queue
		dataLayer?: unknown[]
	}
}

function script(src: string) {
	const el = document.createElement('script')
	el.async = true
	el.src = src
	document.head.appendChild(el)
}

function metrika() {
	// As in Yandex's own snippet: the calls wait in a queue of `arguments` objects until tag.js takes them
	const ym: Queue = function (..._args: unknown[]) {
		// eslint-disable-next-line prefer-rest-params
		;(ym.a ??= []).push(arguments as unknown as unknown[])
	}
	ym.l = Date.now()
	window.ym = ym
	script('https://mc.yandex.ru/metrika/tag.js')
	// No webvisor and no click map: the game is drawn on a canvas, there is nothing for them to see
	ym(METRIKA_ID, 'init', {
		referrer: document.referrer,
		url: location.href,
		accurateTrackBounce: true,
		trackLinks: true,
	})
}

function googleAnalytics() {
	window.dataLayer ??= []
	const layer = window.dataLayer
	// gtag.js reads the `arguments` object itself, not an array made of it
	function gtag(..._args: unknown[]) {
		// eslint-disable-next-line prefer-rest-params
		layer.push(arguments)
	}
	gtag('js', new Date())
	gtag('config', GA_ID)
	script(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`)
}

/** Start the counters (production only; a blocked script or a failure here never touches the game). */
export function startAnalytics() {
	if (!import.meta.env.PROD) return
	try {
		metrika()
		googleAnalytics()
	} catch {
		/* an ad blocker or a strict browser: the game plays on */
	}
}
