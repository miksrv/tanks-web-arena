import * as THREE from 'three'
import { GRADE, TANKS, TITLE_SCENE, tanksOf, type Nation, type TankDef } from '@game/config'
import { graphics } from '../settings'
// The graded tone mapping the battle uses is patched into three.js by this module
import '../render/renderer'
import type { TankView } from '@game/tank/tankView'
import { Particles } from '../fx/particles'
import { depotGeometry } from '../render/depot'
import { buildTitleWorld, sunDirection, type Height } from './titleSceneBuild'
import { buildFlag } from './titleSceneFlag'
import { PortraitPainter, showcaseModel } from './vehiclePortrait'

const S = TITLE_SCENE
const C = S.camera
const L = S.light
const F = S.fire

/** The part of the canvas the vehicle is shown in, CSS pixels (the rest is under the garage's panels). */
export interface FreeArea {
	left: number
	top: number
	width: number
	height: number
}
/** A fire burning somewhere in the scene: where, how big, and the light it casts (the near ones only). */
interface Fire {
	at: THREE.Vector3
	k: number
	/** How long its smoke lives, as a share of `smokeLife`: the height of its column. */
	tall: number
	light: THREE.PointLight | null
	/** Particles owed from the frames before (the rates are per second). */
	debt: { fire: number; smoke: number }
	phase: number
}

/**
 * The main screen's scene: an autumn evening after a battle. The selected vehicle stands on a knoll, seen from the
 * front and a little from above, by a supply depot and its nation's flag; behind it the hill falls to a valley with a
 * river and a stone bridge, a large village, burnt-out vehicles of the other nation under tall smoke, woods, and low
 * mountains under the sunset. The camera stays put (it only
 * breathes); the fires, the smoke and their light are what moves. It has a canvas and a renderer of its own, which
 * also draws the small portraits of the vehicle row. One model of the selected vehicle exists at a time.
 *
 * It stands in for the garage's hangar (`Hangar`), kept for the garage of a later release: the same calls.
 */
export class TitleScene {
	private readonly renderer: THREE.WebGLRenderer
	private readonly sun: THREE.DirectionalLight
	private readonly scene = new THREE.Scene()
	private readonly camera = new THREE.PerspectiveCamera(C.fov, 1, 0.3, C.far)
	private readonly world = buildTitleWorld()
	private readonly height: Height = this.world.height
	private readonly particles = new Particles()
	private readonly portraits = new PortraitPainter()
	private readonly fires: Fire[] = []
	private readonly flag = buildFlag(this.world.wind)
	private nation: Nation | null = null
	private view: TankView | null = null
	private wrecks: TankView[] = []
	/** Models taken out of the scene and drawn portraits, waiting for the next frame to be disposed. */
	private readonly stale: TankView[] = []
	private readonly foot = new THREE.Vector3()
	private readonly target = new THREE.Vector3()
	private free: FreeArea = { left: 0, top: 0, width: 1, height: 1 }
	/** Device pixels per CSS pixel of the canvas. */
	private ratio = 1
	private time = 0

	constructor(private readonly canvas: HTMLCanvasElement) {
		this.renderer = new THREE.WebGLRenderer({ canvas, antialias: graphics.antialias })
		this.renderer.setPixelRatio(1) // sizes are given in device pixels
		this.renderer.shadowMap.enabled = graphics.shadows
		this.renderer.shadowMap.type = THREE.PCFShadowMap
		// Nothing that casts a shadow moves (the flag's wave is not in its shadow): drawn again only on a change
		this.renderer.shadowMap.autoUpdate = false
		this.renderer.shadowMap.needsUpdate = true
		this.renderer.toneMapping = THREE.CustomToneMapping
		this.renderer.toneMappingExposure = GRADE.exposure

		const { scene } = this
		scene.fog = new THREE.Fog(S.sky.haze, S.fog.near, S.fog.far)
		scene.add(this.world.group, this.particles.points)
		scene.add(new THREE.HemisphereLight(L.sky, L.ground, L.fill))
		// The low sun behind the field: long shadows toward the camera, a rim of light round the vehicle
		const sun = (this.sun = new THREE.DirectionalLight(L.sun, L.sunPower))
		sun.position.copy(sunDirection()).multiplyScalar(200)
		sun.castShadow = graphics.shadows
		sun.shadow.mapSize.setScalar(L.shadowMap)
		const sh = sun.shadow.camera
		sh.left = sh.bottom = -L.shadowHalf
		sh.right = sh.top = L.shadowHalf
		sh.near = 50
		sh.far = 400
		sun.shadow.bias = -0.0005
		sun.shadow.normalBias = 0.03
		const front = new THREE.DirectionalLight(L.front, L.frontPower)
		front.position.set(-6, 5, 10)
		scene.add(sun, sun.target, front)

		this.placeCamp()
		this.foot.set(0, this.height(0, 0), 0)
		this.target.copy(this.foot).y += C.targetY
		this.lightFires()
		// The smoke already stands over the fires when the screen opens
		for (let t = 0; t < F.smokeLife; t += 0.25) {
			for (const f of this.fires) this.burn(f, 0.25, false)
			this.particles.update(0.25)
		}
	}

	/** The vehicles burnt out on the field are the other nation's. */
	setNation(nation: Nation) {
		if (nation === this.nation) return
		this.nation = nation
		this.flag.setNation(nation)
		for (const w of this.wrecks) {
			this.scene.remove(w.group)
			this.stale.push(w)
		}
		const enemy: Nation = nation === 'ussr' ? 'germany' : 'ussr'
		// The enemy's line vehicles: an anti-aircraft one, which only a player fields, is not among the wrecks
		const ids = tanksOf(enemy).filter((id) => !TANKS[id].aa)
		this.wrecks = S.wrecks.map((w, i) => {
			const view = showcaseModel(TANKS[ids[(i * 3 + 1) % ids.length]], 'autumn')
			view.setWreck(true)
			this.stand(view, w.x, w.z, w.heading)
			if (w.blown && view.def.shape.turret) {
				// The turret lies upside down beside the hull
				view.turret.position.set(3.4, 0.5, -1.2)
				view.turret.rotation.set(0.35, 1.1, Math.PI - 0.25)
			}
			view.group.traverse((o) => (o.castShadow = o.receiveShadow = o !== view.contact))
			this.scene.add(view.group)
			return view
		})
		this.renderer.shadowMap.needsUpdate = true
	}

	/** Put `def` on the knoll in place of the vehicle that stood there. */
	setTank(def: TankDef) {
		if (this.view?.def === def) return
		if (this.view) {
			this.scene.remove(this.view.group)
			this.stale.push(this.view)
		}
		const view = (this.view = showcaseModel(def, 'autumn'))
		this.stand(view, 0, 0, C.heading)
		view.group.traverse((o) => (o.castShadow = o.receiveShadow = o !== view.contact))
		this.scene.add(view.group)
		this.renderer.shadowMap.needsUpdate = true
	}

	/**
	 * The garage is closed (a battle runs): the canvas shrinks to a pixel and the shadow map is let go, so the
	 * scene's renderer holds next to nothing on the GPU beside the battle's. `resize` brings the canvas back, the
	 * next draw the shadows.
	 */
	sleep() {
		this.renderer.setSize(1, 1, false)
		this.sun.shadow.map?.dispose()
		this.sun.shadow.map = null
		this.renderer.shadowMap.needsUpdate = true
	}

	/** The canvas has a new size, or the panels over the scene have moved. */
	resize(free: FreeArea) {
		this.free = free
		this.ratio = Math.min(window.devicePixelRatio, graphics.garageScale)
		const w = Math.round(this.canvas.clientWidth * this.ratio)
		const h = Math.round(this.canvas.clientHeight * this.ratio)
		if (!w || !h) return
		this.renderer.setSize(w, h, false)
		this.particles.setScale(h, C.fov)
		// A new size clears the canvas: draw at once, or the scene blinks while the window is dragged
		this.render()
	}

	/** Let the fires burn `dt` seconds on and draw the scene. */
	frame(dt: number) {
		this.time += dt
		this.world.wind.value = this.time
		for (const f of this.fires) this.burn(f, dt)
		this.embers(dt)
		this.particles.update(dt)
		this.render()
	}

	/**
	 * Draw `def` on a clear background into a 2D canvas (its width and height are taken as device pixels). It is
	 * drawn in a corner of the scene's own canvas and copied from there, so the scene must be drawn again before the
	 * browser shows the page (`frame`, or `render`).
	 */
	portrait(def: TankDef, target: HTMLCanvasElement) {
		const view = this.portraits.draw(this.renderer, def, target)
		if (view) this.stale.push(view)
	}

	render() {
		const { camera, canvas, free, ratio } = this
		const w = canvas.width
		const h = canvas.height
		// Pixels per metre at one metre from the camera. The vehicle takes the same share of the picture in any window,
		// unless the free area is too small for it at that distance
		const focal = h / 2 / Math.tan(THREE.MathUtils.degToRad(C.fov / 2))
		const fit = Math.max(
			(C.span * focal) / w,
			(2 * C.fitReach * focal) / Math.max(1, free.width * ratio),
			(2 * C.fitHalfHeight * focal) / Math.max(1, free.height * ratio),
		)
		const dist = Math.min(C.maxDistance, fit)
		camera.aspect = w / h
		// The vehicle stands in the middle of the free area, not of the screen
		const cx = (free.left + free.width / 2) * ratio
		const cy = (free.top + free.height / 2) * ratio
		camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h)
		const t = (this.time / C.sway.period) * Math.PI * 2
		camera.position.set(
			C.sway.amp * Math.sin(t),
			this.foot.y + C.lift + C.sway.amp * 0.6 * Math.sin(t * 1.37 + 1),
			dist,
		)
		camera.lookAt(this.target)
		this.world.sky.position.copy(camera.position)
		this.renderer.render(this.scene, camera)
		// Only now, with the scene drawn: the models' materials keep the shader programs in use, so the ones taken
		// away and the portraits' do not take the programs with them (and force a compile per vehicle)
		for (const v of this.stale) v.dispose()
		this.stale.length = 0
	}

	/** The supply depot beside the vehicle and the nation's flag over the hilltop. */
	private placeCamp() {
		const { depot, flag } = S
		const mesh = new THREE.Mesh(
			depotGeometry(),
			new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
		)
		mesh.position.set(depot.x, this.height(depot.x, depot.z) - 0.05, depot.z)
		mesh.rotation.y = depot.heading
		mesh.castShadow = mesh.receiveShadow = true
		this.flag.group.position.set(flag.x, this.height(flag.x, flag.z) - 0.2, flag.z)
		this.flag.group.rotation.y = flag.heading
		this.scene.add(mesh, this.flag.group)
	}

	/** Stand a model on the field at (x, z), its hull laid along the slope. */
	private stand(view: TankView, x: number, z: number, heading: number) {
		const { hullL, hullW } = view.def.shape
		const fx = Math.sin(heading) * hullL * 0.5
		const fz = Math.cos(heading) * hullL * 0.5
		// The left side: local +x
		const lx = Math.cos(heading) * hullW * 0.5
		const lz = -Math.sin(heading) * hullW * 0.5
		const h = this.height
		const pitch = Math.atan2(h(x + fx, z + fz) - h(x - fx, z - fz), hullL)
		const roll = Math.atan2(h(x + lx, z + lz) - h(x - lx, z - lz), hullW)
		const y = Math.min(h(x, z), (h(x + fx, z + fz) + h(x - fx, z - fz)) / 2)
		view.place(new THREE.Vector3(x, y, z), pitch, heading, roll)
		view.group.updateMatrixWorld(true)
	}

	/** The fires: the burning wrecks (lit) and the burnt houses of the village (too far to light anything). */
	private lightFires() {
		for (const w of S.wrecks) {
			if (!w.fire) continue
			const at = new THREE.Vector3(w.x - Math.sin(w.heading) * 1.6, 0, w.z - Math.cos(w.heading) * 1.6)
			at.y = this.height(at.x, at.z) + 1.9
			const light = new THREE.PointLight(L.fire, L.firePower, L.fireReach, 2)
			light.position.copy(at).y += 1.2
			this.scene.add(light)
			this.fires.push({
				at,
				k: 0.8,
				tall: F.wreckSmoke,
				light,
				debt: { fire: 0, smoke: 0 },
				phase: Math.random() * 10,
			})
		}
		for (const [x, z, , burnt] of S.village) {
			if (!burnt) continue
			const at = new THREE.Vector3(x, this.height(x, z) + 0.8, z)
			this.fires.push({
				at,
				k: 1.6,
				tall: 1,
				light: null,
				debt: { fire: 0, smoke: 0 },
				phase: Math.random() * 10,
			})
		}
	}

	private burn(f: Fire, dt: number, flames = true) {
		const p = this.particles
		const { at, k, debt } = f
		if (flames) debt.fire += F.rate * k * dt
		for (; debt.fire >= 1; debt.fire--) p.fire(at.x, at.y, at.z)
		debt.smoke += F.smokeRate * k * dt
		for (; debt.smoke >= 1; debt.smoke--) {
			// A tall column of black smoke going up, widening and leaning with the wind
			const spread = 0.6 * k
			p.emit({
				x: at.x + (Math.random() - 0.5) * spread,
				y: at.y + 1.5,
				z: at.z + (Math.random() - 0.5) * spread,
				vx: F.wind[0] * (0.6 + Math.random() * 0.4),
				vy: F.smokeRise * (0.8 + Math.random() * 0.4),
				vz: F.wind[1] * (0.6 + Math.random() * 0.4),
				life: F.smokeLife * f.tall * (0.8 + Math.random() * 0.4),
				size: F.smokeSize * k,
				grow: 0.7 * k,
				r: 0.035,
				g: 0.03,
				b: 0.03,
				drag: 0.02,
				alpha: F.smokeAlpha,
			})
		}
		if (f.light) {
			const t = this.time * 9 + f.phase
			const flicker = 0.72 + 0.14 * Math.sin(t) + 0.1 * Math.sin(t * 2.3 + 1) + 0.06 * Math.sin(t * 5.1)
			f.light.intensity = L.firePower * flicker
		}
	}

	/** Sparks rising off the fires and drifting with the wind. */
	private embers(dt: number) {
		const n = Math.random() < S.embers.rate * dt ? 1 : 0
		for (let i = 0; i < n; i++) {
			const f = this.fires[Math.floor(Math.random() * this.fires.length)]
			this.particles.emit({
				x: f.at.x,
				y: f.at.y + 1,
				z: f.at.z,
				vx: F.wind[0] + (Math.random() - 0.5),
				vy: 2 + Math.random() * 2,
				vz: F.wind[1] + (Math.random() - 0.5),
				life: 2.5 + Math.random() * 2,
				size: 0.12,
				grow: 0,
				r: 1,
				g: 0.45,
				b: 0.1,
				alpha: 1,
				hot: 4,
				glow: 1,
			})
		}
	}
}
