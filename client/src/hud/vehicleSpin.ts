import * as THREE from 'three'
import { GRADE, HANGAR, SKY, type TankDef } from '@game/config'
import type { TankView } from '@game/tank/tankView'
import '../render/renderer'
import { showcaseModel } from './vehiclePortrait'

/**
 * How the vehicle turns: rad/s on its own, rad per pixel dragged, how long a drag holds it still (s); the room
 * around it in the picture, and the height (CSS px) it is framed for: a canvas of another height shows the vehicle
 * as large, cut at the top and bottom or with more room there; and how much lower than the middle it stands, as a
 * share of its height (room for its name over it).
 */
const SPIN = { speed: 0.35, drag: 0.012, rest: 1.5, margin: 1.04, frame: 300, lower: 0.2 }
const P = HANGAR.portrait

/**
 * A vehicle turning slowly on its own canvas, lit as the garage's portraits (a summer noon, a clear background): the
 * one picked on the statistics page. A drag (mouse or finger) turns it by hand. It draws only while its canvas is on
 * the page and in sight, and keeps one model at a time.
 */
export class VehicleSpin {
	readonly canvas = document.createElement('canvas')
	private renderer: THREE.WebGLRenderer | null = null
	private readonly scene = new THREE.Scene()
	private readonly camera = new THREE.PerspectiveCamera(P.fov, 2, 0.1, 200)
	/** The model turns about its own middle. */
	private readonly pivot = new THREE.Group()
	private view: TankView | null = null
	private id = ''
	private angle = 0.9
	private dragX: number | null = null
	private still = 0
	private frame = 0
	private last = 0
	private seen = false
	/** The canvas's size (CSS px) the camera was last fitted to: fitted again on any change or a new model. */
	private fitted = ''
	/** The model's reach about its turning axis and its height, m: what the camera is fitted to. */
	private reach = 1
	private height = 1

	constructor() {
		this.canvas.className = 'vspin'
		const sky = SKY.summer
		this.scene.add(new THREE.HemisphereLight(sky.sky, sky.ground, sky.hemiI))
		const sun = new THREE.DirectionalLight(sky.sun, sky.sunI)
		sun.position.set(6, 10, 8)
		this.scene.add(sun, this.pivot)
		new IntersectionObserver(([e]) => {
			this.seen = e.isIntersecting
			if (this.seen) this.run()
		}).observe(this.canvas)
		new ResizeObserver(() => this.run()).observe(this.canvas)
		this.canvas.addEventListener('pointerdown', (e) => {
			this.dragX = e.clientX
			this.canvas.setPointerCapture(e.pointerId)
		})
		this.canvas.addEventListener('pointermove', (e) => {
			if (this.dragX === null) return
			this.angle += (e.clientX - this.dragX) * SPIN.drag
			this.dragX = e.clientX
			this.still = SPIN.rest
			this.run()
		})
		const up = () => (this.dragX = null)
		this.canvas.addEventListener('pointerup', up)
		this.canvas.addEventListener('pointercancel', up)
	}

	/** Show `def` (the same vehicle again: nothing changes). */
	show(def: TankDef) {
		if (def.id === this.id && this.view) return this.run()
		this.drop()
		this.id = def.id
		const view = showcaseModel(def)
		view.contact?.removeFromParent()
		// The model's middle at the pivot. The hull's aerial is left out of its height (it may leave the picture at the
		// top), as in the portraits
		const box = new THREE.Box3().setFromObject(view.group)
		const top = Math.max(view.hullTop, new THREE.Box3().setFromObject(view.turret).max.y)
		box.max.y = Math.min(box.max.y, Math.max(top, box.min.y + 0.5))
		const centre = box.getCenter(new THREE.Vector3())
		view.group.position.sub(centre)
		this.pivot.add(view.group)
		this.view = view
		const size = box.getSize(new THREE.Vector3())
		this.reach = Math.hypot(size.x, size.z) / 2
		this.height = size.y
		// Fitted at its first frame: the page may still be hidden now, its canvas of no size
		this.fitted = ''
		this.run()
	}

	/** The page closed: the model goes, the context stays for the next time. */
	stop() {
		cancelAnimationFrame(this.frame)
		this.frame = 0
		this.drop()
		this.id = ''
	}

	/** The camera far enough for the model to fit the canvas whichever way it is turned; `width`: the canvas's, CSS px. */
	private fit(width: number) {
		const cam = this.camera
		const pitch = 0.2
		// Framed as in a canvas `SPIN.frame` high; the lens widened or narrowed to the canvas's own height
		const v = THREE.MathUtils.degToRad(P.fov) / 2
		const h = Math.atan((Math.tan(v) * width) / SPIN.frame)
		cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(v) * this.canvas.clientHeight) / SPIN.frame))
		cam.updateProjectionMatrix()
		// Its reach across the width; its reach in depth and its height (seen from a little above) up the height
		const across = this.reach / Math.tan(h)
		const up = (this.height * Math.cos(pitch) + this.reach * 2 * Math.sin(pitch)) / 2 / Math.tan(v)
		const dist = Math.max(across, up) * SPIN.margin + this.reach
		cam.position.set(0, Math.sin(pitch) * dist, Math.cos(pitch) * dist)
		cam.position.y += this.height * SPIN.lower
		cam.lookAt(0, this.height * SPIN.lower, 0)
	}

	private drop() {
		if (!this.view) return
		this.pivot.remove(this.view.group)
		this.view.dispose()
		this.view = null
	}

	private run() {
		if (this.frame || !this.view) return
		this.last = performance.now()
		this.frame = requestAnimationFrame((t) => this.tick(t))
	}

	private tick(now: number) {
		this.frame = 0
		if (!this.view || !this.seen || !this.canvas.isConnected || document.hidden) return
		const dt = Math.min(0.1, (now - this.last) / 1000)
		this.last = now
		if (this.dragX === null && (this.still -= dt) <= 0) this.angle += SPIN.speed * dt
		this.draw()
		this.frame = requestAnimationFrame((t) => this.tick(t))
	}

	private draw() {
		const w = Math.round(this.canvas.clientWidth * Math.min(2, devicePixelRatio))
		const h = Math.round(this.canvas.clientHeight * Math.min(2, devicePixelRatio))
		if (!w || !h) return
		if (!this.renderer) {
			this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true })
			this.renderer.setPixelRatio(1) // sizes are given in device pixels
			this.renderer.setClearColor(0x000000, 0)
			this.renderer.toneMapping = THREE.CustomToneMapping
			this.renderer.toneMappingExposure = GRADE.exposure
		}
		if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false)
		const size = `${this.canvas.clientWidth}x${this.canvas.clientHeight}`
		if (size !== this.fitted) {
			this.fitted = size
			this.camera.aspect = w / h
			this.fit(this.canvas.clientWidth)
		}
		this.pivot.rotation.y = this.angle
		this.renderer.render(this.scene, this.camera)
	}
}
