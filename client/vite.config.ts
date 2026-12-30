import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import pkg from '../package.json' with { type: 'json' }

/** Where the dev server runs the game's API (`../api/`, PHP): requests to `/api` are passed on to it. */
const API_PORT = 8090
const API_DIR = resolve(import.meta.dirname, '../api')

/**
 * The game's API beside the dev server: its database is brought up to date, then PHP's built-in server runs it,
 * started and stopped with Vite. Without PHP on the machine, or before `composer install` in `api/`, the game still
 * runs: it just keeps no battle history.
 */
function phpApi(): Plugin {
	return {
		name: 'php-api',
		apply: 'serve',
		configureServer(server) {
			const off = (why: string) => server.config.logger.warn(`${why}: the API (battle history) is off`)
			if (!existsSync(resolve(API_DIR, 'vendor')))
				return off('api/vendor is missing (run "composer install" in api/)')
			const migrated = spawnSync('php', ['spark', 'migrate'], { cwd: API_DIR, encoding: 'utf8' })
			if (migrated.error) return off('php not found')
			if (migrated.status !== 0) return off('the API\'s migrations failed (run "php spark migrate" in api/)')
			// Several workers: PHP's built-in server otherwise answers one connection at a time, and a browser's idle
			// keep-alive connection holds everyone else's requests up
			// Every request reaches the API from this dev server: it is told to take the browser's address from the
			// `X-Forwarded-For` the proxy below adds, so players are kept (and paced) by their own addresses
			const env = { ...process.env, PHP_CLI_SERVER_WORKERS: '4', 'game.proxies': '127.0.0.1' }
			// PHP's own server, not `spark serve`: that one moves to the next port when its server stops, so an API
			// left over from an earlier run kept answering where Vite no longer sends anything. One left over from a
			// run that was killed is stopped first, or it would hold the port
			const leftovers = () => spawnSync('pkill', ['-f', `php -S 127.0.0.1:[0-9]+ -t ${API_DIR}/public`])
			leftovers()
			const router = resolve(API_DIR, 'vendor/codeigniter4/framework/system/rewrite.php')
			const args = ['-S', `127.0.0.1:${API_PORT}`, '-t', resolve(API_DIR, 'public'), router]
			const php = spawn('php', args, { cwd: API_DIR, stdio: 'ignore', env })
			// The server and its workers: they would outlive Vite and keep the port. Not when it is gone already: Vite
			// restarting itself (a change to this file) starts the next API before it closes this server, and the
			// sweep would take that one
			const stop = () => {
				if (php.exitCode !== null || php.signalCode !== null) return
				php.kill()
				leftovers()
			}
			server.httpServer?.on('close', stop)
			process.on('exit', stop)
		},
	}
}

/** The reference recordings the sound recipes are measured off (`../sound-refs/`, on the developer's machine only). */
const REFS_DIR = resolve(import.meta.dirname, '../sound-refs')

/**
 * The reference recordings for the sound board (`/sounds.html`): `/sound-refs/<folder>/<file>` is the recording as
 * 16-bit PCM WAV, decoded by ffmpeg, since a browser plays few of the formats sound packs come in (MS ADPCM). Only
 * on the dev server; nothing of it reaches the build.
 */
function soundRefs(): Plugin {
	return {
		name: 'sound-refs',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use('/sound-refs', (req, res) => {
				const file = resolve(REFS_DIR, decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, ''))
				// `/sound-refs/<folder>/`: the recordings in it, as a JSON list (none once deleted, when a set is made)
				if ((req.url ?? '').split('?')[0].endsWith('/') && file.startsWith(REFS_DIR + '/')) {
					res.setHeader('Content-Type', 'application/json')
					res.end(JSON.stringify(existsSync(file) ? readdirSync(file) : []))
					return
				}
				// Not there: a plain 404, not the page in its place
				if (!file.startsWith(REFS_DIR + '/') || !existsSync(file)) {
					res.statusCode = 404
					res.end('no such recording in sound-refs/')
					return
				}
				const ff = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'wav', '-acodec', 'pcm_s16le', '-'], {
					maxBuffer: 1 << 28,
				})
				if (ff.status !== 0) {
					res.statusCode = 500
					res.end(ff.error ? 'ffmpeg not found' : String(ff.stderr))
					return
				}
				res.setHeader('Content-Type', 'audio/wav')
				res.end(ff.stdout)
			})
		},
	}
}

/** Subsets of the typeface left out of the installed game's files (`serviceWorker`). */
const UNKEPT_FONTS = /^assets\/roboto-(greek|greek-ext|vietnamese|math|symbols|extra|cyrillic-ext)-/

/**
 * The service worker of the installed game (`src/pwa/sw.ts`), built to `/sw.js`: a name of its own, outside `assets/`,
 * since the browser checks that address for a new worker. The list of what it keeps (every file of the build, the
 * manifest and the icons from `public/`, '/' for the page) is written into it in place of `__PRECACHE__`, with a
 * version made from that list and from what the files not named by their content hold: a new build is a new worker,
 * which drops the previous build's files.
 */
function serviceWorker(): Plugin {
	const SW = 'sw.js'
	const PUBLIC = resolve(import.meta.dirname, 'public')
	return {
		name: 'service-worker',
		apply: 'build',
		buildStart() {
			this.emitFile({ type: 'chunk', id: resolve(import.meta.dirname, 'src/pwa/sw.ts'), fileName: SW })
		},
		generateBundle(_options, bundle) {
			// The typeface's scripts the game never writes in (Greek, Vietnamese, maths, symbols, rare signs and Cyrillic: ~210 KB)
			// are not kept: online the browser fetches one if a name needs it, offline the system's typeface stands in
			const built = Object.keys(bundle).filter((f) => f !== SW && f !== 'index.html' && !UNKEPT_FONTS.test(f))
			// The large icons are the system's, taken when the game is installed: the game itself never shows them
			const icons = readdirSync(resolve(PUBLIC, 'icons'))
				.filter((f) => !f.includes('512'))
				.map((f) => `icons/${f}`)
			const files = ['/', '/manifest.webmanifest', ...[...built, ...icons].sort().map((f) => `/${f}`)]
			const hash = createHash('sha256').update(files.join())
			const page = resolve(import.meta.dirname, 'index.html')
			for (const file of [page, ...['manifest.webmanifest', ...icons].map((f) => resolve(PUBLIC, f))])
				hash.update(readFileSync(file))
			const version = `${pkg.version}-${hash.digest('hex').slice(0, 10)}`
			const sw = bundle[SW]
			if (sw?.type !== 'chunk' || !sw.code.includes('__PRECACHE__')) this.error('sw.js: no __PRECACHE__ to fill')
			sw.code = sw.code.replace('__PRECACHE__', JSON.stringify({ version, files }))
		},
	}
}

export default defineConfig({
	root: import.meta.dirname,
	plugins: [phpApi(), serviceWorker(), soundRefs()],
	// The simulation shared with the ranked server
	resolve: { alias: { '@game': resolve(import.meta.dirname, '../game') } },
	server: {
		port: 5181,
		proxy: {
			'/api': {
				target: `http://127.0.0.1:${API_PORT}`,
				rewrite: (path) => path.replace(/^\/api/, ''),
				xfwd: true,
			},
		},
	},
	// The game version, shown in the garage's copyright line.
	define: { __APP_VERSION__: JSON.stringify(pkg.version) },
	build: {
		outDir: '../dist',
		emptyOutDir: true,
		// three.js alone is ~620 kB minified; the game's own chunk, all of it needed for the first screen (the world is
		// built behind the loading screen), is ~900 kB
		chunkSizeWarningLimit: 1000,
		rolldownOptions: {
			output: {
				// three.js in a chunk of its own: it changes only with the library, so a release of the game leaves it in
				// the browser's cache.
				codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
			},
		},
	},
})
