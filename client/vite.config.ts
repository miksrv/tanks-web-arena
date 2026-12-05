import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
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
			const env = { ...process.env, PHP_CLI_SERVER_WORKERS: '4' }
			// PHP's own server, not `spark serve`: that one moves to the next port when its server stops, so an API
			// left over from an earlier run kept answering where Vite no longer sends anything. One left over from a
			// run that was killed is stopped first, or it would hold the port
			const leftovers = () => spawnSync('pkill', ['-f', `php -S 127.0.0.1:[0-9]+ -t ${API_DIR}/public`])
			leftovers()
			const router = resolve(API_DIR, 'vendor/codeigniter4/framework/system/rewrite.php')
			const args = ['-S', `127.0.0.1:${API_PORT}`, '-t', resolve(API_DIR, 'public'), router]
			const php = spawn('php', args, { cwd: API_DIR, stdio: 'ignore', env })
			// The server and its workers: they would outlive Vite and keep the port
			const stop = () => {
				php.kill()
				leftovers()
			}
			server.httpServer?.on('close', stop)
			process.on('exit', stop)
		},
	}
}

export default defineConfig({
	root: import.meta.dirname,
	plugins: [phpApi()],
	// The simulation shared with the ranked server
	resolve: { alias: { '@game': resolve(import.meta.dirname, '../game') } },
	server: {
		port: 5181,
		proxy: { '/api': { target: `http://127.0.0.1:${API_PORT}`, rewrite: (path) => path.replace(/^\/api/, '') } },
	},
	// The game version, shown in the garage's copyright line.
	define: { __APP_VERSION__: JSON.stringify(pkg.version) },
	build: {
		outDir: '../dist',
		emptyOutDir: true,
		// three.js alone is ~580 kB minified and cannot be split further; the game's own chunk is ~320 kB
		chunkSizeWarningLimit: 600,
		rolldownOptions: {
			output: {
				// three.js in a chunk of its own: it changes only with the library, so a release of the game leaves it in
				// the browser's cache.
				codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
			},
		},
	},
})
