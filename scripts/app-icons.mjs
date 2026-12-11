// Cuts the game's icons from two pictures of a red star (scripts/app-icons/, transparent PNGs drawn for us; they are
// sources, not shipped): `star.png`, raised and worn, for the app's icons, and `star-flat.png`, the same star with
// flat facets, for the favicon, where wear turns to mud at 16 px. Both sit on the garage's dark slate.
//
// Writes into client/public/: `favicon.ico` (16, 32 and 48 px) and icons/ (the manifest's 192 and 512) as a slate
// tile with rounded corners; and two full squares for systems that cut their own shape: the maskable 512 with the
// star inside the middle 60% that Android keeps, and the 180 iOS puts on its home screen (it rounds the corners
// itself and fills transparency with black). Also the star alone, transparent, for the loading screen
// (client/src/assets/brand/star.webp). Re-run it after a change to the pictures or to the numbers below.
//
// Usage: `CHROME_PATH=<a Chrome or Chromium binary> node scripts/app-icons.mjs`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const SRC = 'scripts/app-icons'
const PUBLIC = 'client/public'
// [file, size in px, the star's share of the side, a tile with rounded corners or a full square]
const ICONS = [
	['icons/icon-192.png', 192, 0.8, 'tile'],
	['icons/icon-512.png', 512, 0.8, 'tile'],
	['icons/icon-maskable-512.png', 512, 0.6, 'square'],
	['icons/apple-touch-icon.png', 180, 0.8, 'square'],
]
const FAVICON = [16, 32, 48]
const FAVICON_STAR = 0.8
// The tile's corner radius, a share of the side
const TILE_RADIUS = 0.12
// The star alone, beside the game's name on the loading screen (bundled by Vite, not in public/): 192 px for a
// screen of double density
const BRAND_DIR = 'client/src/assets/brand'
const BRAND_STAR = `${BRAND_DIR}/star.webp`
// The pictures' edges carry a faint haze (alpha of a few %): anything below this is cleared
const ALPHA_FLOOR = 24

const dataUrl = (file) => `data:image/png;base64,${readFileSync(`${SRC}/${file}`).toString('base64')}`

/** Runs in the page: the star trimmed of its haze and empty margins, centred on a square, as a PNG data URL. */
function draw({ src, size, share, shape, radius, floor, type }) {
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
			let [mx, my, m] = [0, 0, 0]
			for (let y = 0; y < h; y++)
				for (let x = 0; x < w; x++) {
					const i = (y * w + x) * 4 + 3
					if (px.data[i] < floor) px.data[i] = 0
					mx += x * px.data[i]
					my += y * px.data[i]
					m += px.data[i]
					if (px.data[i] > 60) {
						x0 = Math.min(x0, x)
						y0 = Math.min(y0, y)
						x1 = Math.max(x1, x)
						y1 = Math.max(y1, y)
					}
				}
			wc.putImageData(px, 0, 0)
			// Halve until near the size: one big step of smoothing loses the thin rim
			let cur = work
			let [cw, ch] = [x1 - x0 + 1, y1 - y0 + 1]
			// The point to put in the middle: across, the star's centre of mass (the rays are not quite even); down,
			// halfway from its box's middle to the centre of mass, which sits low (two rays below, one above), so
			// the star neither hangs nor floats
			const cx = mx / m - x0
			const cy = ((y0 + y1) / 2 + my / m) / 2 - y0
			const [kx, ky] = [cx / cw, cy / ch]
			let [sx, sy] = [x0, y0]
			const target = share * size
			while (target < Math.max(cw, ch) / 2) {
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
			out.width = out.height = size
			const oc = out.getContext('2d')
			if (shape !== 'bare') {
				// The garage's dark slate, lighter above the middle
				const g = oc.createRadialGradient(size / 2, size * 0.4, 0, size / 2, size * 0.4, size * 0.75)
				g.addColorStop(0, '#1d252d')
				g.addColorStop(1, '#0e1210')
				oc.fillStyle = g
				oc.beginPath()
				if (shape === 'tile') oc.roundRect(0, 0, size, size, radius * size)
				else oc.rect(0, 0, size, size)
				oc.fill()
			}
			const s = (share * size) / Math.max(cw, ch)
			const [dw, dh] = [cw * s, ch * s]
			// Whole pixels at a small size keep the star's edges sharp
			const snap = size <= 64 ? Math.round : (v) => v
			oc.imageSmoothingQuality = 'high'
			oc.drawImage(cur, sx, sy, cw, ch, snap(size / 2 - kx * dw), snap(size / 2 - ky * dh), dw, dh)
			done(out.toDataURL(type, 0.9))
		}
		img.src = src
	})
}

/** An .ico of PNG images (every browser since IE 11 reads PNG inside one). */
function ico(pngs) {
	const head = Buffer.alloc(6 + 16 * pngs.length)
	head.writeUInt16LE(1, 2)
	head.writeUInt16LE(pngs.length, 4)
	let offset = head.length
	pngs.forEach(([size, png], i) => {
		const e = 6 + 16 * i
		head.writeUInt8(size % 256, e)
		head.writeUInt8(size % 256, e + 1)
		head.writeUInt16LE(1, e + 4)
		head.writeUInt16LE(32, e + 6)
		head.writeUInt32LE(png.length, e + 8)
		head.writeUInt32LE(offset, e + 12)
		offset += png.length
	})
	return Buffer.concat([head, ...pngs.map(([, png]) => png)])
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
const page = await browser.newPage()
const star = dataUrl('star.png')
const flat = dataUrl('star-flat.png')
const png = async (src, size, share, shape, type = 'image/png') =>
	Buffer.from(
		(await page.evaluate(draw, { src, size, share, shape, radius: TILE_RADIUS, floor: ALPHA_FLOOR, type })).split(
			',',
		)[1],
		'base64',
	)

mkdirSync(`${PUBLIC}/icons`, { recursive: true })
for (const [file, size, share, shape] of ICONS) {
	writeFileSync(`${PUBLIC}/${file}`, await png(star, size, share, shape))
	console.log(`${PUBLIC}/${file}`)
}
const favicons = []
for (const size of FAVICON) favicons.push([size, await png(flat, size, FAVICON_STAR, 'tile')])
writeFileSync(`${PUBLIC}/favicon.ico`, ico(favicons))
console.log(`${PUBLIC}/favicon.ico`)
mkdirSync(BRAND_DIR, { recursive: true })
writeFileSync(BRAND_STAR, await png(star, 192, 1, 'bare', 'image/webp'))
console.log(BRAND_STAR)
await browser.close()
