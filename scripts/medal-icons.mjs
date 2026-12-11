// Cuts the medals' pictures from their sources (scripts/medals/<medal id>.png: transparent PNGs painted for us, one
// set with the same build: a small ribbon bar, a ring, a disc). The sources are large and not kept (the folder is
// git-ignored): to add a medal or replace one, put its PNG there, named by its `MedalId`, and run this; the other
// pictures stay as they are. Each source is cleared of the haze at its edges, trimmed to the medal and written at
// one height as client/src/assets/medals/<medal id>.webp, which `medalIcon` (client/src/hud/medalIcon.ts) shows.
//
// Usage: `CHROME_PATH=<a Chrome or Chromium binary> node scripts/medal-icons.mjs`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const SRC = 'scripts/medals'
const OUT = 'client/src/assets/medals'
// The picture's height: the largest medal on a page is 88 px tall, so this is sharp on a screen of double density
const HEIGHT = 224
const QUALITY = 0.88
// The pictures' edges carry a faint haze (alpha of a few %): anything below this is cleared, and the medal's box is
// taken where it is solid enough to see
const ALPHA_FLOOR = 24
const ALPHA_BOX = 60

/** Runs in the page: the medal trimmed of its haze and empty margins, `height` px tall, as a WebP data URL. */
function draw({ src, height, quality, floor, box }) {
	return new Promise((done) => {
		const img = new Image()
		img.onload = () => {
			const w = img.width
			const h = img.height
			const work = document.createElement('canvas')
			work.width = w
			work.height = h
			const wc = work.getContext('2d')
			wc.drawImage(img, 0, 0)
			const px = wc.getImageData(0, 0, w, h)
			let [x0, y0, x1, y1] = [w, h, 0, 0]
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const i = (y * w + x) * 4 + 3
					if (px.data[i] < floor) px.data[i] = 0
					if (px.data[i] > box) {
						x0 = Math.min(x0, x)
						y0 = Math.min(y0, y)
						x1 = Math.max(x1, x)
						y1 = Math.max(y1, y)
					}
				}
			wc.putImageData(px, 0, 0)
			// Halve until near the size: one big step of smoothing loses the thin rims and stripes
			let cur = work
			let [cw, ch, sx, sy] = [x1 - x0 + 1, y1 - y0 + 1, x0, y0]
			while (height < ch / 2) {
				const half = document.createElement('canvas')
				half.width = Math.ceil(cw / 2)
				half.height = Math.ceil(ch / 2)
				const hc = half.getContext('2d')
				hc.imageSmoothingQuality = 'high'
				hc.drawImage(cur, sx, sy, cw, ch, 0, 0, half.width, half.height)
				cur = half
				;[cw, ch, sx, sy] = [half.width, half.height, 0, 0]
			}
			const out = document.createElement('canvas')
			out.width = Math.round((cw * height) / ch)
			out.height = height
			const oc = out.getContext('2d')
			oc.imageSmoothingQuality = 'high'
			oc.drawImage(cur, sx, sy, cw, ch, 0, 0, out.width, out.height)
			done(out.toDataURL('image/webp', quality))
		}
		img.src = src
	})
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage()
mkdirSync(OUT, { recursive: true })
for (const file of readdirSync(SRC).filter((f) => f.endsWith('.png'))) {
	const src = `data:image/png;base64,${readFileSync(`${SRC}/${file}`).toString('base64')}`
	const url = await page.evaluate(draw, { src, height: HEIGHT, quality: QUALITY, floor: ALPHA_FLOOR, box: ALPHA_BOX })
	const out = `${OUT}/${file.replace(/\.png$/, '.webp')}`
	writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'))
	console.log(out)
}
await browser.close()
