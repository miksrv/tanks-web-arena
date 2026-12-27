// The game's own TypeScript, loaded into a script under Node.

import { join } from 'node:path'
import { createServer } from 'vite'

const ROOT = join(import.meta.dirname, '../..')

/**
 * Runs `use` with a loader of the game's modules, by their path from the repository's root without the extension
 * (`game/tank/tank`). Not through the client's own config: its plugins start the dev API and stop one already running.
 */
export async function withGameCode(use) {
	const vite = await createServer({
		configFile: false,
		root: ROOT,
		// A cache of its own: the dev server's (`node_modules/.vite`) would be emptied under it
		cacheDir: 'node_modules/.vite-checks',
		optimizeDeps: { noDiscovery: true },
		resolve: { alias: { '@game': join(ROOT, 'game') } },
		server: { middlewareMode: true, hmr: false, ws: false, watch: null },
		appType: 'custom',
		logLevel: 'error',
	})
	try {
		await use((path) => vite.ssrLoadModule(`/${path}.ts`))
	} finally {
		await vite.close()
	}
}
