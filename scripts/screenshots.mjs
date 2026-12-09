// Takes the README's pictures (docs/screenshots/*.jpg) from the running game, in English: staged moments of a bot
// battle drawn from a camera of our own, without the HUD, plus the garage and one battle with its HUD.
// The vehicles are set where the shot wants them, the bots are held still (or driven straight), a tank's ammunition is
// set off on cue, and the battle is frozen (`setTimeScale(0)`) at the moment of the picture.
//
// Usage: `npm run dev` in one terminal, then `node scripts/screenshots.mjs [name ...]` (all shots, or only the named
// ones). Needs `playwright-core` (`npm i --no-save playwright-core`) and Google Chrome (or `CHROME_PATH=<binary>`); it
// draws on the real GPU, so the pictures look as they do in the game.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const URL = 'http://localhost:5181/'
const OUT = 'docs/screenshots'
const W = 1920
const H = 1080

/** In the page: the helpers the shots below call as `S.<name>`. */
const HELPERS = `(() => {
	const g = () => window.__game
	const S = (window.__snap = {
		/** Game time runs at k (0 stands still); the fires below are fed only while it runs. */
		speed(k) { g().setTimeScale(k); S.k = k },
		/** Every bot stops thinking; the tanks of \`drive\` go straight ahead at that throttle, the rest stand. */
		hold(drive = {}) {
			for (const b of g().bots) {
				b.update = () => { b.tank.throttle = drive[g().tanks.indexOf(b.tank)] ?? 0; b.tank.steer = 0 }
			}
		},
		/** Tank i at (x, z) facing \`yaw\`, its turret turned by \`turret\`, settled on the ground. */
		place(i, x, z, yaw, turret = 0) {
			const G = g(); const t = G.tanks[i]; const T = G.world.terrain
			t.pos.set(x, T.height(x, z), z); t.yaw = yaw; t.syncAxes()
			t.speed = t.throttle = t.steer = 0
			// The gun keeps laying on its aim point: put that ahead of the turret
			t.turretYaw = turret
			const a = yaw + turret
			t.aimTarget.set(x + Math.sin(a) * 100, t.pos.y + 1.5, z + Math.cos(a) * 100)
			t.updatePose(T, 0.5); t.updatePose(T, 0.5)
		},
		/** n points along road k from d0 m, \`gap\` m apart, each with the road's heading. */
		along(k, d0, gap, n) {
			const p = g().world.terrain.roads.paths[k]
			const out = []; let want = d0; let acc = 0
			for (let j = 1; j < p.length && out.length < n; j++) {
				const a = p[j - 1], b = p[j]; const L = Math.hypot(b.x - a.x, b.z - a.z)
				while (want <= acc + L && out.length < n) {
					const f = (want - acc) / L
					out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(b.x - a.x, b.z - a.z) })
					want += gap
				}
				acc += L
			}
			return out
		},
		/** The point of road k nearest to (x, z): its distance along the road, how far it is from (x, z), the road's length. */
		nearest(k, x, z) {
			const all = S.along(k, 0, 4, 1000)
			let best = 0, off = Infinity
			all.forEach((p, j) => { const d = Math.hypot(p.x - x, p.z - z); if (d < off) { off = d; best = j } })
			return { d: best * 4, off, length: all.length * 4 }
		},
		/** Tank i is knocked out by tank \`by\`; \`rack\`: its ammunition goes up and the turret flies. */
		kill(i, by, rack) {
			const G = g(); const t = G.tanks[i]
			t.detonated = rack
			t.damage(1e6, by === null ? null : G.tanks[by])
		},
		/** A shot from tank i: the flash at the muzzle and the barrel's recoil. */
		fire(i) {
			const G = g(); const t = G.tanks[i]
			const at = t.pos.clone(); const dir = t.pos.clone()
			t.view.muzzle(at, dir)
			G.particles.muzzle(at, dir, t.def.gun.caliber)
			t.view.recoil()
		},
		/** The wrecks of \`list\` burn while the game runs. */
		burn(list) {
			clearInterval(S.burning)
			S.burning = setInterval(() => {
				if (!S.k) return
				const G = g()
				for (const i of list) {
					const t = G.tanks[i]
					G.particles.fire(t.pos.x, t.pos.y + 1.6, t.pos.z)
					if (Math.random() < 0.5) G.particles.smoke(t.pos.x, t.pos.y + 2.5, t.pos.z, 1.6)
				}
			}, 40)
		},
		/**
		 * The frame as a JPEG from our own camera: \`pos\` and \`look\` are [x, height above the ground, z]. The sun and
		 * its shadows move over \`look\`, every tank is drawn (spotted or not), the grass is laid around the camera.
		 */
		shoot(o) {
			const G = g(); const T = G.world.terrain; const r = G.renderer
			r.setPixelRatio(1)
			r.setSize(${W}, ${H}, false)
			const cam = G.rig.camera.clone()
			cam.aspect = ${W} / ${H}; cam.fov = o.fov ?? 50; cam.near = 0.3
			cam.updateProjectionMatrix()
			const ground = (x, z) => Math.max(T.height(x, z), 0)
			const [px, py, pz] = o.pos; const [lx, ly, lz] = o.look
			cam.position.set(px, ground(px, pz) + py, pz)
			cam.lookAt(lx, ground(lx, lz) + ly, lz)
			cam.updateMatrixWorld()
			G.scene.traverse((ob) => {
				if (!ob.isDirectionalLight) return
				const dx = lx - ob.target.position.x, dz = lz - ob.target.position.z
				ob.position.x += dx; ob.position.z += dz
				ob.target.position.x += dx; ob.target.position.z += dz
				ob.target.updateMatrixWorld()
			})
			for (const t of G.tanks) t.view.group.visible = true
			for (const f of G.foliage) f.update(performance.now() / 1000, cam)
			G.particles.setScale(${H}, cam.fov)
			r.shadowMap.needsUpdate = true
			r.render(G.scene, cam)
			return r.domElement.toDataURL('image/jpeg', 0.9)
		},
	})
})()`

const browser = await chromium.launch({
	executablePath: process.env.CHROME_PATH,
	channel: process.env.CHROME_PATH ? undefined : 'chrome',
	args: ['--ignore-gpu-blocklist', '--enable-gpu'],
})

/** A battle on the map of `query` (English, nobody at the controls), once its countdown is over. */
async function battle(query) {
	const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
	await page.goto(`${URL}?autostart&lang=en&mode=skirmish&${query}`)
	await page.waitForFunction(() => window.__game?.match.phase === 'battle', null, { timeout: 90000 })
	await page.evaluate(HELPERS)
	return page
}

async function save(page, name, o) {
	const url = await page.evaluate((o) => window.__snap.shoot(o), o)
	writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
	console.log(name)
}

/** Unit vectors along a→b and across it (to the left of it). */
function axes(a, b) {
	const L = Math.hypot(b.x - a.x, b.z - a.z)
	const fx = (b.x - a.x) / L
	const fz = (b.z - a.z) / L
	return { fx, fz, nx: -fz, nz: fx }
}

const SHOTS = {
	/** Autumn dusk: a Pz. IV's ammunition goes up in front of a Soviet column, its turret in the air; two wrecks burn. */
	async battle() {
		const page = await battle('seed=4242&map=classic&season=autumn&weather=dusk&tank=t34_85')
		const s = await page.evaluate(() => {
			const S = window.__snap
			S.hold()
			S.speed(1)
			const us = S.along(0, 345, 13, 5)
			;[0, 2, 3, 5, 1].forEach((i, j) =>
				S.place(i, us[j].x + (j % 2 ? 4 : -4), us[j].z, us[j].yaw + Math.PI + (j % 2 ? 0.15 : -0.1)),
			)
			const them = S.along(0, 395, 12, 4)
			;[8, 11, 9, 7].forEach((i, j) =>
				S.place(
					i,
					them[j].x + [0, 9, -10, 14][j],
					them[j].z + [0, -6, 5, 10][j],
					them[j].yaw + 0.5 * (j - 1.5),
					0.3,
				),
			)
			S.kill(9, 0, false)
			S.kill(7, 2, false)
			S.burn([9, 7])
			return { us, them }
		})
		await page.waitForTimeout(5000)
		await page.evaluate(() => {
			window.__snap.fire(0)
			window.__snap.kill(8, 0, true)
		})
		await page.waitForTimeout(480)
		await page.evaluate(() => window.__snap.speed(0))
		const a = s.them[0]
		const { fx, fz, nx, nz } = axes(s.us[0], a)
		await save(page, 'battle', {
			pos: [a.x - fx * 18 + nx * 14, 3, a.z - fz * 18 + nz * 14],
			look: [a.x, 5, a.z],
			fov: 50,
		})
		await page.close()
	},

	/** Summer: a Soviet column on the road through a factory district, from the air. */
	async column() {
		const page = await battle('seed=4242&map=classic&season=summer&weather=clear&tank=t34_85')
		const p = await page.evaluate(() => {
			const S = window.__snap
			S.speed(1)
			const pts = S.along(0, 380, 16, 7)
			// The road runs from the first point to the last: the column faces back down it, the lead tank last
			// (the Katyusha, vehicle 6, at its head, the player's T-34-85 at its tail)
			pts.forEach((q, j) => S.place(6 - j, q.x, q.z, q.yaw + Math.PI))
			S.hold({ 0: 0.6, 1: 0.6, 2: 0.6, 3: 0.6, 4: 0.6, 5: 0.6, 6: 0.6 })
			return pts
		})
		await page.waitForTimeout(1800)
		await page.evaluate(() => window.__snap.speed(0))
		const a = p[0]
		const b = p[6]
		const { fx, fz, nx, nz } = axes(a, b)
		const cx = (a.x + b.x) / 2
		const cz = (a.z + b.z) / 2
		await save(page, 'column', {
			pos: [b.x + fx * 30 - nx * 28, 36, b.z + fz * 30 - nz * 28],
			look: [cx + fx * 6, 0, cz + fz * 6],
			fov: 45,
		})
		await page.close()
	},

	/** Winter: a German column crossing a bridge over an icy river into a town. */
	async winter() {
		const page = await battle('seed=6604&map=classic&season=winter&weather=overcast&tank=t34_85')
		const s = await page.evaluate(() => {
			const S = window.__snap
			S.hold()
			S.speed(1)
			const d0 = S.nearest(0, -50, -44).d
			const col = S.along(0, d0 - 20, 12, 4)
			;[11, 8, 9, 10].forEach((i, j) => S.place(i, col[j].x, col[j].z, col[j].yaw + Math.PI, (j - 1.5) * 0.25))
			return { col }
		})
		await page.waitForTimeout(1500)
		await page.evaluate(() => window.__snap.speed(0))
		const a = s.col[0]
		const b = s.col[3]
		const { fx, fz, nx, nz } = axes(b, a)
		const cx = (a.x + b.x) / 2
		const cz = (a.z + b.z) / 2
		await save(page, 'winter', {
			pos: [a.x - nx * 24 + fx * 22, 16, a.z - nz * 24 + fz * 22],
			look: [cx, 1, cz],
			fov: 45,
		})
		await page.close()
	},

	/** Fog by a village: a line of Soviet tanks fires at once at a Tiger burning ahead in the murk. */
	async volley() {
		const page = await battle('seed=6601&map=classic&season=summer&weather=fog&tank=t34_85')
		const s = await page.evaluate(() => {
			const S = window.__snap
			const all = window.__game.world.terrain.settlements
			const v = all.find((q) => q.kind === 'village') ?? all[0]
			S.hold()
			S.speed(1)
			// The road (long enough for the scene) that comes nearest the village: the line stands across it
			const near = window.__game.world.terrain.roads.paths.map((_, j) => ({ k: j, ...S.nearest(j, v.x, v.z) }))
			const r = near.filter((q) => q.length > 120).sort((x, y) => x.off - y.off)[0]
			const p = S.along(r.k, Math.max(0, Math.min(r.d - 40, r.length - 20)), 1, 1)[0]
			const fx = Math.sin(p.yaw)
			const fz = Math.cos(p.yaw)
			const q = { x: p.x + fx * 65, z: p.z + fz * 65 }
			const line = [2, 3, 4, 5]
			line.forEach((i, j) => {
				const o = (j - 1.5) * 11
				const back = j % 2 ? 4 : 0
				S.place(i, p.x - fz * o - fx * back, p.z + fx * o - fz * back, p.yaw + (j - 1.5) * 0.06, 0)
			})
			const tiger = window.__game.tanks.findIndex((t) => t.team === 1 && t.def.shape.turret && t.def.hp >= 900)
			S.place(tiger, q.x + fz * 6, q.z - fx * 6, p.yaw + Math.PI - 0.5, 0.4)
			S.kill(tiger, 2, false)
			S.burn([tiger])
			return { p, fx, fz, line }
		})
		await page.waitForTimeout(6000)
		await page.evaluate((line) => line.forEach((i) => window.__snap.fire(i)), s.line)
		await page.waitForTimeout(70)
		await page.evaluate(() => window.__snap.speed(0))
		const { p, fx, fz } = s
		await save(page, 'volley', {
			pos: [p.x + fx * 20 - fz * 26, 4.5, p.z + fz * 20 + fx * 26],
			look: [p.x + fz * 2 + fx * 4, 1.5, p.z - fx * 2 + fz * 4],
			fov: 45,
		})
		await page.close()
	},

	/** The one picture with the HUD: the player's T-34-85 in a battle, a heavy German tank ahead under the reticle. */
	async hud() {
		const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
		await page.goto(
			`${URL}?autostart&lang=en&seed=3103&map=classic&season=autumn&weather=clear&mode=encounter&tank=t34_85`,
		)
		await page.waitForFunction(() => window.__game?.match.phase === 'battle', null, { timeout: 90000 })
		await page.evaluate(HELPERS)
		await page.evaluate(() => {
			const S = window.__snap
			const G = window.__game
			const me = G.tanks[0]
			S.hold()
			S.speed(1)
			const yaw = me.yaw
			const fx = Math.sin(yaw)
			const fz = Math.cos(yaw)
			// Out in front of the rest of the team
			const x = me.pos.x + fx * 40 - fz * 12
			const z = me.pos.z + fz * 40 + fx * 12
			S.place(0, x, z, yaw)
			// Two allies beside, a Tiger and a burning Pz. IV ahead, every enemy in sight
			S.place(1, x - fz * 14 + fx * 6, z + fx * 14 + fz * 6, yaw - 0.1)
			S.place(2, x + fz * 12 + fx * 10, z - fx * 12 + fz * 10, yaw + 0.15)
			const enemy = G.tanks.map((t, i) => i).filter((i) => G.tanks[i].team === 1)
			const tiger = enemy.find((i) => G.tanks[i].def.hp >= 900) ?? enemy[0]
			const other = enemy.find((i) => i !== tiger)
			S.place(tiger, x + fx * 80 + fz * 3, z + fz * 80 - fx * 3, yaw + Math.PI - 0.5, 0.4)
			S.place(other, x + fx * 70 - fz * 28, z + fz * 70 + fx * 28, yaw + 2.2)
			S.kill(other, 1, false)
			S.burn([other])
			for (const t of G.tanks) if (t.team === 1) t.spottedBy = [true, true]
			// The camera (and with it the gun) on the Tiger
			const t = G.tanks[tiger].pos
			G.rig.yaw = Math.atan2(t.x - x, t.z - z)
			G.rig.pitch = 0.01
		})
		await page.waitForTimeout(6000)
		await page.screenshot({ path: `${OUT}/hud.jpg`, type: 'jpeg', quality: 88 })
		console.log('hud')
		await page.close()
	},

	/** The garage, in English. */
	async garage() {
		const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
		await page.goto(`${URL}?lang=en`)
		await page.waitForSelector('#goBtn', { state: 'visible' })
		await page.waitForTimeout(6000)
		await page.screenshot({ path: `${OUT}/garage.jpg`, type: 'jpeg', quality: 88 })
		console.log('garage')
		// The garage's scene alone, the panels hidden: an autumn sunset after a battle
		await page.addStyleTag({
			content: 'body * { visibility: hidden !important } #garageScene { visibility: visible !important }',
		})
		await page.waitForTimeout(500)
		await page.screenshot({ path: `${OUT}/sunset.jpg`, type: 'jpeg', quality: 88 })
		console.log('sunset')
		await page.close()
	},
}

mkdirSync(OUT, { recursive: true })
const only = process.argv.slice(2)
for (const [name, take] of Object.entries(SHOTS)) if (!only.length || only.includes(name)) await take()
await browser.close()
