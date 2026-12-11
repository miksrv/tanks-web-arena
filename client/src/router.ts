// The game's addresses: a registered player's page has its own, so it can be shared, kept as a bookmark and left
// with the browser's Back. The page itself is always the one game (the hosting answers every address with
// `index.html`: `client/public/.htaccess`; the service worker does the same offline: `client/src/pwa/sw.ts`).
//
//   /                 the garage
//   /player/<name>    a registered player's page, by the name they sign in with: anyone may open it; the player's
//                     own has their account's settings beside it
//   anything else     «Страница не найдена» (Page not found)
//
// A guest has no page of their own: their statistics open over the garage at `/`, an entry of the history all the
// same (Back closes them). The query (`?lang=`, the test hooks) stays as it is when the address changes.

export type Route = { page: 'garage' } | { page: 'stats' } | { page: 'player'; name: string } | { page: 'notFound' }

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/**
 * An entry of the history the game made itself. `game`: opened from the garage, so the browser's Back from it is the
 * garage (a page opened from another page has that page behind it); `stats`: a guest's statistics.
 */
interface Entry {
	game?: true
	stats?: true
}

/** The route of an address's path (and of its entry of the history). */
function parse(path: string, state?: Entry | null): Route {
	const rest = (path.startsWith(BASE) ? path.slice(BASE.length) : path).replace(/\/+$/, '')
	if (rest === '' || rest === '/index.html') return state?.stats ? { page: 'stats' } : { page: 'garage' }
	const player = /^\/player\/([^/]+)$/.exec(rest)
	if (player) {
		try {
			return { page: 'player', name: decodeURIComponent(player[1]) }
		} catch {
			return { page: 'notFound' } // a broken %-escape
		}
	}
	return { page: 'notFound' }
}

/** The path of a route. */
function pathOf(route: Route): string {
	if (route.page === 'player') return `${BASE}/player/${encodeURIComponent(route.name)}`
	if (route.page === 'notFound') return location.pathname
	return `${BASE}/`
}

/** A registered player's page as a full link, to share. */
export const playerLink = (name: string) => `${location.origin}${pathOf({ page: 'player', name })}`

const listeners: ((route: Route) => void)[] = []

/** The route the browser is on now. */
export const current = (): Route => parse(location.pathname, history.state as Entry | null)

/** Call `fn` with every route the browser goes to (Back, Forward, `navigate`). */
export function onRoute(fn: (route: Route) => void) {
	listeners.push(fn)
}

/** Go to `route`: a new entry in the history (none when already there), or in place of this one (`replace`). */
export function navigate(route: Route, replace = false) {
	const from = current()
	const state: Entry = {}
	if (from.page === 'garage' && !replace) state.game = true
	if (route.page === 'stats') state.stats = true
	const url = pathOf(route) + location.search
	const same = JSON.stringify(from) === JSON.stringify(route)
	if (replace) history.replaceState(state, '', url)
	else if (!same) history.pushState(state, '', url)
	for (const fn of listeners) fn(route)
}

/**
 * Back to the garage: the browser's Back when the page was opened from it (so Forward opens it again), otherwise
 * (the page was opened by its link, or from another page) the garage in place of it.
 */
export function leave() {
	if ((history.state as Entry | null)?.game) history.back()
	else navigate({ page: 'garage' }, true)
}

window.addEventListener('popstate', () => {
	const route = current()
	for (const fn of listeners) fn(route)
})
