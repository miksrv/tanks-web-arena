// Renders the small portraits of the garage's vehicle row into client/src/assets/vehicles/<vehicle id>.webp: every
// vehicle in its default paint, lit like a summer noon, on a clear background, drawn by the garage scene's own
// renderer as the game drew them at run time. The garage shows these pictures; it builds a vehicle's model only to
// draw one that has no picture yet. Run it again after adding a vehicle or changing a model's look or its paint.
//
// Usage: `npm run dev` in one terminal, then `CHROME_PATH=<a Chrome or Chromium binary> node scripts/vehicle-portraits.mjs`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const URL = 'http://localhost:5181/'
const ROOT = resolve(import.meta.dirname, '..')
// From the repository's root wherever the script is started from
const OUT = resolve(ROOT, 'client/src/assets/vehicles')
// The picture: twice a card's picture (~118 × 64 CSS px; a narrower card shows it smaller), so it is sharp on a screen of
// double density. Lossless: the lossy WebP greys the small coloured details (the camouflage, the stars)
const WIDTH = 236
const HEIGHT = 128
const QUALITY = 1

const browser = await chromium.launch({
	executablePath: process.env.CHROME_PATH,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
await page.goto(URL)
await page.waitForSelector('#goBtn', { state: 'visible' })

/** In the page: every vehicle drawn by a scene of its own, as { id: WebP data URL }. */
const shots = await page.evaluate(
	async ({ root, width, height, quality }) => {
		const { TitleScene } = await import('/src/hud/titleScene.ts')
		const { TANKS } = await import(`/@fs${root}/game/config/index.ts`)
		const canvas = document.createElement('canvas')
		canvas.width = 1024
		canvas.height = 1024
		const scene = new TitleScene(canvas)
		const out = {}
		// A hidden vehicle is offered to nobody: no picture
		// [no-air] begin
		for (const def of Object.values(TANKS).filter((d) => !d.hidden)) {
			// [no-air] end
			// [air] // Nor are the aircraft offered in the garage
			// [air] for (const def of Object.values(TANKS).filter((d) => !d.hidden && !d.air)) {
			const target = document.createElement('canvas')
			target.width = width
			target.height = height
			scene.portrait(def, target)
			scene.render()
			out[def.id] = target.toDataURL('image/webp', quality)
		}
		return out
	},
	{ root: ROOT, width: WIDTH, height: HEIGHT, quality: QUALITY },
)
await browser.close()

mkdirSync(OUT, { recursive: true })
// A vehicle taken out of the game takes its picture with it (other files are left alone)
for (const file of readdirSync(OUT))
	if (file.endsWith('.webp') && !shots[file.slice(0, -'.webp'.length)]) rmSync(`${OUT}/${file}`)
for (const [id, url] of Object.entries(shots))
	writeFileSync(`${OUT}/${id}.webp`, Buffer.from(url.split(',')[1], 'base64'))
console.log(`${Object.keys(shots).length} portraits in ${OUT}`)
