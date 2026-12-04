import * as THREE from 'three'
import { GRADE, HANGAR, SKY, type Nation, type TankDef } from '@game/config'
// The graded tone mapping the battle uses is patched into three.js by this module
import '../render/renderer'
import { TankView } from '@game/tank/tankView'
import { buildHangar, HANGAR_LAMPS } from './hangarScene'

const C = HANGAR.camera
const P = HANGAR.portrait

/** The part of the canvas the vehicle is shown in, CSS pixels (the rest is under the garage's panels). */
export interface FreeArea {
	left: number
	top: number
	width: number
	height: number
}

/**
 * The garage's hangar: a hall of the player's nation with the selected vehicle on a turntable. It has a canvas and a
 * renderer of its own (the battle renderer keeps its size, scene and state). One vehicle model exists at a time: the
 * previous one is disposed when another is picked. The mouse turns the camera round the vehicle, the wheel moves
 * it closer; while the mouse is idle the turntable turns. The same renderer draws the small portraits of the vehicle
 * row into their 2D canvases.
 */
export class Hangar {
	private readonly renderer: THREE.WebGLRenderer
	private readonly scene = new THREE.Scene()
	private readonly camera = new THREE.PerspectiveCamera(C.fov, 1, 0.3, 200)
	private readonly fog = new THREE.Fog('#000', HANGAR.fogNear, HANGAR.fogFar)
	private readonly fill = new THREE.HemisphereLight()
	private readonly key = new THREE.SpotLight('#fff', 0, 0, HANGAR.key.angle, HANGAR.key.soft, 0)
	private readonly lamps = HANGAR_LAMPS.map(() => new THREE.PointLight('#fff', 0, 16, 2))
	private hall: ReturnType<typeof buildHangar> | null = null
	private nation: Nation | null = null
	private view: TankView | null = null
	/** Vehicles taken off the turntable and drawn portraits, waiting for the next frame to be disposed. */
	private readonly stale: TankView[] = []

	private readonly portraitScene = new THREE.Scene()
	private readonly portraitCamera = new THREE.PerspectiveCamera(P.fov, 1, 0.1, 200)

	private readonly box = new THREE.Box3()
	private readonly centre = new THREE.Vector3()
	private readonly corner = new THREE.Vector3()
	private readonly dir = new THREE.Vector3()
	private readonly target = new THREE.Vector3(0, C.targetY, 0)
	private readonly clear = new THREE.Color()
	private yaw: number = C.yaw
	private pitch: number = C.pitch
	private zoom = 1
	private idle = 0
	private drag: { id: number; x: number; y: number } | null = null
	private free: FreeArea = { left: 0, top: 0, width: 1, height: 1 }
	/** Device pixels per CSS pixel of the canvas. */
	private ratio = 1

	constructor(private readonly canvas: HTMLCanvasElement) {
		this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
		this.renderer.setPixelRatio(1) // sizes are given in device pixels
		this.renderer.shadowMap.enabled = true
		this.renderer.shadowMap.type = THREE.PCFShadowMap
		this.renderer.toneMapping = THREE.CustomToneMapping
		this.renderer.toneMappingExposure = GRADE.exposure

		this.scene.fog = this.fog
		const { key } = this
		key.position.set(HANGAR.key.x, HANGAR.key.y, HANGAR.key.z)
		key.castShadow = true
		key.shadow.mapSize.setScalar(HANGAR.shadowMap)
		key.shadow.camera.near = 1
		key.shadow.camera.far = 30
		key.shadow.bias = -0.0003
		key.shadow.normalBias = 0.02
		this.scene.add(this.fill, key, key.target)
		this.lamps.forEach((l, i) => l.position.copy(HANGAR_LAMPS[i]))
		this.scene.add(...this.lamps)

		// The portraits are lit like a summer noon in battle
		const sky = SKY.summer
		this.portraitScene.add(new THREE.HemisphereLight(sky.sky, sky.ground, sky.hemiI))
		const sun = new THREE.DirectionalLight(sky.sun, sky.sunI)
		sun.position.set(6, 10, 8)
		this.portraitScene.add(sun)

		this.listen()
	}

	/** The hall of `nation` (built anew when the nation changes). */
	setNation(nation: Nation) {
		if (nation === this.nation) return
		this.nation = nation
		if (this.hall) {
			this.scene.remove(this.hall.group)
			this.hall.dispose()
		}
		this.hall = buildHangar(nation)
		this.scene.add(this.hall.group)
		const look = HANGAR.looks[nation]
		this.scene.background = this.fog.color.set(look.haze)
		this.fill.color.set(look.sky)
		this.fill.groundColor.set(look.ground)
		this.fill.intensity = look.fill
		this.key.color.set(look.key)
		this.key.intensity = look.keyPower
		for (const l of this.lamps) {
			l.color.set(look.lamp)
			l.intensity = look.lampPower
		}
	}

	/** Put `def` on the turntable in place of the vehicle that stood there. */
	setTank(def: TankDef) {
		if (this.view?.def === def) return
		const heading = this.view?.group.rotation.y ?? 0
		this.retire()
		const view = (this.view = this.build(def))
		view.group.rotation.y = heading
		view.group.position.y = HANGAR.pad.height - this.box.setFromObject(view.group).min.y
		this.scene.add(view.group)
	}

	/** The canvas has a new size, or the panels round the vehicle have moved. */
	resize(free: FreeArea) {
		this.free = free
		this.ratio = Math.min(window.devicePixelRatio, HANGAR.maxScale)
		const w = Math.round(this.canvas.clientWidth * this.ratio)
		const h = Math.round(this.canvas.clientHeight * this.ratio)
		if (!w || !h) return
		this.renderer.setSize(w, h, false)
		// A new size clears the canvas: draw at once, or the hall blinks while the window is dragged
		this.render()
	}

	/** Turn the turntable by `dt` seconds and draw the hall. */
	frame(dt: number) {
		this.idle -= dt
		if (this.view && this.idle <= 0 && !this.drag) this.view.group.rotation.y += HANGAR.spinSpeed * dt
		this.render()
	}

	/**
	 * Draw `def` on a clear background into a 2D canvas (its width and height are taken as device pixels). It is
	 * drawn in a corner of the hangar's own canvas and copied from there, so the hall must be drawn again before
	 * the browser shows the page (`frame`, or `render`).
	 */
	portrait(def: TankDef, target: HTMLCanvasElement) {
		const { width: w, height: h } = target
		const { renderer, canvas } = this
		const ctx = target.getContext('2d')
		if (!ctx || !w || !h || w > canvas.width || h > canvas.height) return
		const view = this.build(def)
		// Aim at the middle of the vehicle, then move in until its outline fills the picture's width (the aerial may
		// leave it at the top)
		const box = this.box.setFromObject(view.group)
		const centre = box.getCenter(this.centre)
		const cam = this.portraitCamera
		cam.aspect = w / h
		cam.updateProjectionMatrix()
		const dir = this.dir.set(
			Math.sin(P.yaw) * Math.cos(P.pitch),
			Math.sin(P.pitch),
			Math.cos(P.yaw) * Math.cos(P.pitch),
		)
		let dist = box.getSize(this.corner).length() * 2
		for (let pass = 0; pass < 3; pass++) {
			cam.position.copy(centre).addScaledVector(dir, dist)
			cam.lookAt(centre)
			cam.updateMatrixWorld()
			let reach = 0
			for (let i = 0; i < 8; i++) {
				const c = this.corner.set(
					i & 1 ? box.max.x : box.min.x,
					i & 2 ? box.max.y : box.min.y,
					i & 4 ? box.max.z : box.min.z,
				)
				c.project(cam)
				reach = Math.max(reach, Math.abs(c.x), Math.abs(c.y) * P.tall)
			}
			dist *= reach * P.margin
		}
		cam.position.copy(centre).addScaledVector(dir, dist)
		cam.lookAt(centre)

		this.portraitScene.add(view.group)
		renderer.getClearColor(this.clear)
		const alpha = renderer.getClearAlpha()
		renderer.setViewport(0, 0, w, h)
		renderer.setScissor(0, 0, w, h)
		renderer.setScissorTest(true)
		renderer.setClearColor(0x000000, 0)
		renderer.render(this.portraitScene, cam)
		// The drawing buffer is still intact within the task that rendered it; its rows run bottom-up
		ctx.clearRect(0, 0, w, h)
		ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h)
		renderer.setScissorTest(false)
		renderer.setViewport(0, 0, canvas.width, canvas.height)
		renderer.setClearColor(this.clear, alpha)
		this.portraitScene.remove(view.group)
		this.stale.push(view)
	}

	render() {
		const { camera, canvas, free, ratio } = this
		const w = canvas.width
		const h = canvas.height
		// Pixels per metre at one metre from the camera. The turntable with its marks takes the same share of the
		// picture in any window, unless the free area is too small for the vehicle at that distance
		const focal = h / 2 / Math.tan(THREE.MathUtils.degToRad(C.fov / 2))
		const fit = Math.max(
			(C.span * focal) / w,
			(2 * C.fitReach * focal) / Math.max(1, free.width * ratio),
			(2 * C.fitHalfHeight * focal) / Math.max(1, free.height * ratio),
		)
		const dist = Math.min(C.maxDistance, fit * this.zoom)
		camera.aspect = w / h
		// The vehicle stands in the middle of the free area, not of the screen
		const cx = (free.left + free.width / 2) * ratio
		const cy = (free.top + free.height / 2) * ratio
		camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h)
		camera.position.set(
			Math.sin(this.yaw) * Math.cos(this.pitch) * dist,
			C.targetY + Math.sin(this.pitch) * dist,
			Math.cos(this.yaw) * Math.cos(this.pitch) * dist,
		)
		camera.lookAt(this.target)
		this.renderer.render(this.scene, camera)
		// Only now, with the vehicle on the turntable drawn: its materials keep the shader programs in use, so the
		// ones before it and the portraits' do not take the programs with them (and force a compile per vehicle)
		for (const v of this.stale) v.dispose()
		this.stale.length = 0
	}

	private build(def: TankDef): TankView {
		const view = new TankView(def, def.nation, 7)
		view.setTurret(0, 0.05)
		view.group.updateMatrixWorld(true)
		return view
	}

	/** Take the vehicle off the turntable; it is disposed after the next frame (see `render`). */
	private retire() {
		if (!this.view) return
		this.scene.remove(this.view.group)
		this.stale.push(this.view)
		this.view = null
	}

	private listen() {
		const { canvas } = this
		canvas.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) return
			this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
			canvas.setPointerCapture(e.pointerId)
			canvas.classList.add('drag')
		})
		canvas.addEventListener('pointermove', (e) => {
			const d = this.drag
			if (d?.id !== e.pointerId) return
			this.yaw -= (e.clientX - d.x) * C.drag
			this.pitch = THREE.MathUtils.clamp(
				this.pitch + (e.clientY - d.y) * C.drag,
				C.pitchRange[0],
				C.pitchRange[1],
			)
			d.x = e.clientX
			d.y = e.clientY
		})
		const release = (e: PointerEvent) => {
			if (this.drag?.id !== e.pointerId) return
			this.drag = null
			this.idle = HANGAR.spinPause
			canvas.classList.remove('drag')
		}
		canvas.addEventListener('pointerup', release)
		canvas.addEventListener('pointercancel', release)
		// The garage may close with the button still down (Enter starts the battle): the drag must not outlive it
		canvas.addEventListener('lostpointercapture', release)
		canvas.addEventListener(
			'wheel',
			(e) => {
				e.preventDefault()
				this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(e.deltaY * C.wheel), C.zoom[0], C.zoom[1])
			},
			{ passive: false },
		)
	}
}
