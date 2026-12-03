// Where the battle happens: plays bot battles on a running game and prints how the tanks' time and their losses
// are spread across the map, in the frame of the base axis (u along it, v across it). The check for any change to
// map generation or bot routes: the flanks should not be empty.
//
// Usage: `npm run dev` in one terminal, then
// `CHROME_PATH=<a Chrome or Chromium binary> node scripts/heatmap.mjs [url] [modes] [seeds] [archetype]`,
// e.g. `node scripts/heatmap.mjs http://localhost:5181/ standard,frontline 1-8 classic`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { chromium } from 'playwright-core'

const [url = 'http://localhost:5181/', modeArg = 'standard,frontline', seedArg = '1-8', archetype = ''] =
	process.argv.slice(2)
const MODES = modeArg.split(',')
const [s0, s1] = seedArg.split('-').map(Number)
const SEEDS = Array.from({ length: (s1 ?? s0) - s0 + 1 }, (_, i) => s0 + i)
const SPEED = 8
const PARALLEL = 4
const BANDS = [100, 200, 300] // m across the axis: the centre, the lanes, the flanks, the edge
const GRID = 12 // cells of the printed map, 75 m each

const browser = await chromium.launch({
	executablePath: process.env.CHROME_PATH,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

/** One battle of bots (the player's tank stands at the base and is left out); returns the samples' sums. */
async function battle(mode, seed) {
	const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 })
	const map = archetype ? `&map=${archetype}` : ''
	await page.goto(`${url}?autostart&seed=${seed}&mode=${mode}&speed=${SPEED}&debug${map}`)
	await page.waitForFunction(() => window.__game?.match.phase === 'battle', null, { timeout: 120000 })
	const out = await page.evaluate(
		({ BANDS, GRID }) =>
			new Promise((done) => {
				const { axis } = window.__game.world.terrain
				const time = new Array(BANDS.length + 1).fill(0)
				const lost = new Array(BANDS.length + 1).fill(0)
				const grid = new Array(GRID * GRID).fill(0)
				const deaths = new Map()
				const band = (v) => {
					const i = BANDS.findIndex((b) => Math.abs(v) < b)
					return i < 0 ? BANDS.length : i
				}
				const cell = (c) => Math.min(GRID - 1, Math.max(0, Math.floor(((c + 450) / 900) * GRID)))
				const timer = setInterval(() => {
					const game = window.__game
					if (game.match.phase !== 'battle') {
						clearInterval(timer)
						const info = game.renderer.info.render
						done({ time, lost, grid, calls: info.calls, triangles: info.triangles })
						return
					}
					for (const t of window.__tanks) {
						if (t.isPlayer) continue
						const u = t.pos.x * axis.dx + t.pos.z * axis.dz
						const v = t.pos.x * axis.px + t.pos.z * axis.pz
						if (t.deaths > (deaths.get(t) ?? 0)) lost[band(v)]++
						deaths.set(t, t.deaths)
						if (!t.alive) continue
						time[band(v)]++
						grid[cell(v) * GRID + cell(u)]++
					}
				}, 200)
			}),
		{ BANDS, GRID },
	)
	await page.close()
	return out
}

const share = (list) => {
	const sum = list.reduce((a, b) => a + b, 0) || 1
	return list.map((v) => `${((v / sum) * 100).toFixed(0).padStart(3)}%`).join(' ')
}
const names = [...BANDS.map((b, i) => `${BANDS[i - 1] ?? 0}–${b}`), `${BANDS[BANDS.length - 1]}+`].join(' | ')

for (const mode of MODES) {
	const jobs = SEEDS.map((seed) => () => battle(mode, seed))
	const results = []
	const worker = async () => {
		for (let job = jobs.shift(); job; job = jobs.shift())
			results.push(await job().catch((e) => console.error(String(e))))
	}
	await Promise.all(Array.from({ length: PARALLEL }, worker))
	const done = results.filter(Boolean)
	if (!done.length) throw new Error(`${mode}: no battle finished (see the errors above)`)
	const add = (key) =>
		done.reduce((sum, r) => sum.map((v, i) => v + r[key][i]), new Array(done[0][key].length).fill(0))
	const grid = add('grid')
	const max = Math.max(...grid)
	console.log(`\n${mode}${archetype ? ' ' + archetype : ''}: ${done.length} battles, m across the axis: ${names}`)
	console.log(`  time    ${share(add('time'))}`)
	console.log(`  losses  ${share(add('lost'))}`)
	console.log(`  draw calls ${Math.round(done.reduce((a, r) => a + r.calls, 0) / done.length)}`)
	// The map in the axis frame: bases left and right, the flanks top and bottom
	for (let j = 0; j < GRID; j++) {
		const row = grid.slice(j * GRID, (j + 1) * GRID).map((v) => ' .:-=+*#%@'[Math.min(9, Math.ceil((v / max) * 9))])
		console.log('  ' + row.join(' '))
	}
}
await browser.close()
