// The service worker of the installed game (built to /sw.js by the `serviceWorker` plugin in vite.config.ts, which writes the
// list of the build's files in place of `__PRECACHE__`). It keeps the whole game in the browser, so it starts at once
// and a battle against bots can be played offline:
// - the page is asked for on the network first, so a new release is picked up by the next launch; the copy kept here
//   answers only when the network does not (offline, or no answer in `PAGE_TIMEOUT` ms). It is the page of this
//   worker's own build, never a newer one: that would ask for bundles not kept yet;
// - the bundles in /assets/ are named by their content: once kept, never asked for again;
// - the API (/api/) and other sites (the visit counters) are never touched: they always go to the network.
// A new build's worker takes over at once and drops the previous build's files, without reloading an open page.

/** What the build writes in: the version of the game and the files of the build, '/' for the page. */
declare const __PRECACHE__: { version: string; files: string[] }

/** The few types of a service worker's scope the page's DOM library lacks. */
interface ExtendableEvent extends Event {
	waitUntil(promise: Promise<unknown>): void
}
interface FetchEvent extends ExtendableEvent {
	readonly request: Request
	respondWith(response: Promise<Response>): void
}
interface WorkerScope {
	addEventListener(type: 'install' | 'activate', listener: (e: ExtendableEvent) => void): void
	addEventListener(type: 'fetch', listener: (e: FetchEvent) => void): void
	skipWaiting(): Promise<void>
	readonly clients: { claim(): Promise<void> }
	readonly location: Location
	readonly navigator: { readonly onLine: boolean }
}

const scope = self as unknown as WorkerScope
const PRECACHE = __PRECACHE__
const CACHE = `steel-front-${PRECACHE.version}`
const PAGE = '/'
/** A file of the build is the same whoever asks: a server's `Vary: Origin` must not hide the kept copy. */
const ANY = { ignoreVary: true }
/** How long the page waits for the network before the kept copy is shown (ms). */
const PAGE_TIMEOUT = 4000

scope.addEventListener('install', (e) => {
	e.waitUntil(
		caches
			.open(CACHE)
			// `reload`: past the browser's own HTTP cache, which could hold a previous build's page
			.then((cache) => cache.addAll(PRECACHE.files.map((url) => new Request(url, { cache: 'reload' }))))
			.then(() => scope.skipWaiting()),
	)
})

scope.addEventListener('activate', (e) => {
	e.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => scope.clients.claim()),
	)
})

scope.addEventListener('fetch', (e) => {
	const req = e.request
	if (req.method !== 'GET') return
	const url = new URL(req.url)
	if (url.origin !== scope.location.origin || url.pathname.startsWith('/api/')) return
	// A part of a file (the music's media element asks so): the browser's own business online, cut out of the kept file
	// offline
	if (req.headers.has('range')) {
		if (!scope.navigator.onLine && url.pathname.startsWith('/assets/')) e.respondWith(part(req))
		return
	}
	if (req.mode === 'navigate') {
		// The game's page answers every address of the game (`/player/<name>`, an unknown one: its own
		// «Страница не найдена», Page not found), as the hosting does; a picture or an icon opened by its address
		// (a name with an extension) is not it
		if (url.pathname === '/index.html' || !/\.[a-z0-9]+$/i.test(url.pathname)) e.respondWith(page(req))
		return
	}
	if (url.pathname.startsWith('/assets/')) e.respondWith(kept(req))
	else e.respondWith(fresh(req))
})

/** The page: from the network, the kept copy when the network fails or is too slow. */
async function page(req: Request): Promise<Response> {
	const network = fetch(req)
	network.catch(() => undefined) // a failure is answered below; one after the timeout is no one's concern
	const timeout = new Promise<undefined>((resolve) => setTimeout(resolve, PAGE_TIMEOUT))
	try {
		const res = await Promise.race([network, timeout])
		if (res) return res
	} catch {
		// offline: the kept copy below
	}
	const cache = await caches.open(CACHE)
	return (await cache.match(PAGE, ANY)) ?? network
}

/** A bundle named by its content: the kept copy, or the network's (kept from then on). */
async function kept(req: Request): Promise<Response> {
	const cache = await caches.open(CACHE)
	const hit = await cache.match(req, ANY)
	if (hit) return hit
	const res = await fetch(req)
	if (res.status === 200) void cache.put(req, res.clone()).catch(() => undefined)
	return res
}

/** A part of a bundle (`Range: bytes=<from>-<to>`): the network's, offline the same bytes of the kept copy. */
async function part(req: Request): Promise<Response> {
	try {
		return await fetch(req)
	} catch (err) {
		const asked = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '')
		const hit = await (await caches.open(CACHE)).match(req.url, ANY)
		if (!asked || !hit) throw err
		const file = await hit.blob()
		const from = Number(asked[1])
		const to = Math.min(asked[2] ? Number(asked[2]) : Infinity, file.size - 1)
		if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } })
		return new Response(file.slice(from, to + 1), {
			status: 206,
			headers: {
				'Content-Type': hit.headers.get('content-type') ?? 'application/octet-stream',
				'Content-Range': `bytes ${from}-${to}/${file.size}`,
				'Accept-Ranges': 'bytes',
			},
		})
	}
}

/** Anything else of the site (the manifest, the icons): the network's, the kept copy offline. */
async function fresh(req: Request): Promise<Response> {
	try {
		return await fetch(req)
	} catch (err) {
		const hit = await caches.match(req, { ...ANY, ignoreSearch: true })
		if (hit) return hit
		throw err
	}
}
