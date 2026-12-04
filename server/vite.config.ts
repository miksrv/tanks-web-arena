import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// The ranked server as one file for Node (the game's simulation and `ws` bundled in): `npm run server:build`.
export default defineConfig({
	root: import.meta.dirname,
	publicDir: false,
	resolve: { alias: { '@game': resolve(import.meta.dirname, '../game') } },
	build: {
		ssr: 'src/main.ts',
		outDir: 'dist',
		emptyOutDir: true,
		target: 'node22',
		minify: false,
		rolldownOptions: { output: { entryFileNames: 'server.mjs' } },
	},
	ssr: { noExternal: true },
})
