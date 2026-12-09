// Draws the icons of the installed game (PWA) into client/public/icons/: the favicon's khaki star on the garage's dark
// slate, the whole square filled, the star inside the middle 60% (Android crops an icon to a circle or a rounded
// square: `maskable` in the manifest). Re-run it after a change to the drawing below.
//
// Usage: `CHROME_PATH=<a Chrome or Chromium binary> node scripts/app-icons.mjs`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const OUT = 'client/public/icons'
// [file, size in px]: the manifest's two sizes, and the one iOS asks for on its home screen
const ICONS = [
	['icon-192.png', 192],
	['icon-512.png', 512],
	['apple-touch-icon.png', 180],
]

// The favicon's star (client/index.html), on a 100 × 100 square
const STAR = [...Array(10)]
	.map((_, i) => {
		const r = i % 2 ? 12.5 : 31
		const a = (i * Math.PI) / 5 - Math.PI / 2
		return `${(50 + r * Math.cos(a)).toFixed(2)},${(52 + r * Math.sin(a)).toFixed(2)}`
	})
	.join(' ')

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
	<defs>
		<radialGradient id="bg" cx="50%" cy="40%" r="75%">
			<stop offset="0" stop-color="#1d252d" />
			<stop offset="1" stop-color="#0e1210" />
		</radialGradient>
	</defs>
	<rect width="100" height="100" fill="url(#bg)" />
	<circle cx="50" cy="50" r="37" fill="none" stroke="#e2c478" stroke-opacity="0.35" stroke-width="1.6" />
	<polygon points="${STAR}" fill="#e2c478" />
</svg>`

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
mkdirSync(OUT, { recursive: true })
for (const [file, size] of ICONS) {
	const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
	await page.setContent(
		`<body style="margin:0">${SVG.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`,
	)
	writeFileSync(`${OUT}/${file}`, await page.screenshot({ type: 'png' }))
	await page.close()
	console.log(`${OUT}/${file}`)
}
await browser.close()
