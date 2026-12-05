// Renders the pictures of the garage's season, weather and mode dialogs from the running game:
// - client/src/assets/maps/<season>.webp: an aerial shot of one map of each season in clear weather;
// - client/src/assets/weather/<weather>.webp: one view of a map in each weather, toward the sun, rain and snow falling;
// - client/src/assets/maps/plan.webp: a map as the minimap draws it, under the diagrams of the battle modes.
// Run it again after a change to map generation, to the look of the world or of the weather.
//
// Usage: `npm run dev` in one terminal, then `CHROME_PATH=<a Chrome or Chromium binary> node scripts/map-previews.mjs`.
// Needs `playwright-core` (not a dependency of the game: `npm i --no-save playwright-core`).
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const URL = 'http://localhost:5181/'
// A season's card shows one map of that season: [season, seed, country]. Any seed will do; pick one with a town in view
const SEASON_SHOTS = [
	['spring', 6602, 'classic'],
	['summer', 6601, 'classic'],
	['autumn', 3103, 'classic'],
	['winter', 6604, 'classic'],
]
// A weather's card: [weather, seed, season]. Snow falls only in winter
const WEATHER_SHOTS = [
	['clear', 6601, 'summer'],
	['overcast', 6601, 'summer'],
	['dawn', 6601, 'summer'],
	['dusk', 6601, 'summer'],
	['fog', 6601, 'summer'],
	['rain', 6601, 'summer'],
	['snow', 6604, 'winter'],
]

const browser = await chromium.launch({
	executablePath: process.env.CHROME_PATH,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})

/** Open the game on the map of that query (it is built behind the garage) and return what `shoot` draws, as WebP. */
async function shot(query, shoot) {
	const page = await browser.newPage({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1 })
	await page.goto(URL + query)
	await page.waitForSelector('#goBtn', { state: 'visible' })
	await page.waitForTimeout(1500)
	const url = await page.evaluate(shoot)
	await page.close()
	return Buffer.from(url.split(',')[1], 'base64')
}

/** In the page: the centre 4:3 crop of the frame just rendered, 400 × 300. */
const GRAB = `(src) => {
	const c = document.createElement('canvas')
	c.width = 400
	c.height = 300
	const sw = Math.min(src.width, (src.height * 4) / 3)
	const sh = (sw * 3) / 4
	c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, 400, 300)
	return c.toDataURL('image/webp', 0.8)
}`

/** From 110 m up at the side of the map (the sea side of a coast), looking at its middle. */
const aerial = `(() => {
	const g = window.__game
	const t = g.world.terrain
	const { px, pz } = t.axis
	const side = t.coastSign || 1
	const cam = g.rig.camera.clone()
	cam.aspect = 4 / 3
	cam.fov = 50
	cam.updateProjectionMatrix()
	const x = px * 300 * side
	const z = pz * 300 * side
	cam.position.set(x, Math.max(t.height(x, z), 0) + 110, z)
	cam.lookAt(-px * 60 * side, t.height(0, 0), -pz * 60 * side)
	cam.updateMatrixWorld()
	// The battle's haze would hide the far half of the map from up here
	g.scene.fog.near = 400
	g.scene.fog.far = 1900
	// Sun and shadows over the middle of the map instead of the player's base
	g.scene.traverse((o) => {
		if (!o.isDirectionalLight) return
		o.position.x -= o.target.position.x
		o.position.z -= o.target.position.z
		o.target.position.set(0, 0, 0)
		o.target.updateMatrixWorld()
	})
	for (const tank of g.tanks) tank.view.group.visible = true
	g.renderer.shadowMap.needsUpdate = true
	g.renderer.render(g.scene, cam)
	return (${GRAB})(g.renderer.domElement)
})()`

/** From 40 m up, 200 m from the middle of the map, looking past it toward the sun; the battle's own haze stays. */
const towardSun = `(() => {
	const g = window.__game
	const t = g.world.terrain
	let sun = null
	g.scene.traverse((o) => {
		if (o.isDirectionalLight && !sun) sun = o.position.clone().sub(o.target.position).setY(0).normalize()
	})
	const cam = g.rig.camera.clone()
	cam.aspect = 4 / 3
	cam.fov = 55
	cam.updateProjectionMatrix()
	const x = -sun.x * 200
	const z = -sun.z * 200
	cam.position.set(x, Math.max(t.height(x, z), 0) + 40, z)
	cam.lookAt(sun.x * 150, t.height(sun.x * 150, sun.z * 150), sun.z * 150)
	cam.updateMatrixWorld()
	g.scene.traverse((o) => {
		if (!o.isDirectionalLight) return
		o.position.x -= o.target.position.x
		o.position.z -= o.target.position.z
		o.target.position.set(0, 0, 0)
		o.target.updateMatrixWorld()
	})
	// The rain or snow falls around the camera of the battle: bring it here, and give it a moment to spread
	g.scene.traverse((o) => {
		const u = o.isPoints && o.visible ? o.material.uniforms : null
		if (!u?.uStreak) return
		u.uCentre.value.copy(cam.position)
		u.uScale.value = g.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360))
		u.uTime.value = 3
		o.material.visible = true
	})
	g.renderer.shadowMap.needsUpdate = true
	g.renderer.render(g.scene, cam)
	return (${GRAB})(g.renderer.domElement)
})()`

/** The map as the minimap bakes it (the dev server serves the module), 440 px square. */
const plan = `(async () => {
	const { bakeMinimap } = await import('/src/hud/minimap.ts')
	return bakeMinimap(window.__game.world.terrain).toDataURL('image/webp', 0.8)
})()`

mkdirSync('client/src/assets/maps', { recursive: true })
mkdirSync('client/src/assets/weather', { recursive: true })
for (const [season, seed, country] of SEASON_SHOTS) {
	const query = `?seed=${seed}&map=${country}&season=${season}&mode=standard&weather=clear`
	writeFileSync(`client/src/assets/maps/${season}.webp`, await shot(query, aerial))
	console.log('season', season)
}
for (const [weather, seed, season] of WEATHER_SHOTS) {
	const query = `?seed=${seed}&map=classic&season=${season}&mode=standard&weather=${weather}`
	writeFileSync(`client/src/assets/weather/${weather}.webp`, await shot(query, towardSun))
	console.log('weather', weather)
}
writeFileSync(
	'client/src/assets/maps/plan.webp',
	await shot('?seed=6601&map=classic&season=summer&weather=clear', plan),
)
console.log('plan')
await browser.close()
