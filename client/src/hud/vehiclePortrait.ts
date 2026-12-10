import * as THREE from 'three'
import { HANGAR, SKY, type PaintSeason, type TankDef } from '@game/config'
import { defaultPaint } from '@game/tank/paint'
import { TankView } from '@game/tank/tankView'

const P = HANGAR.portrait

/** A vehicle as the garage shows it: in its default paint whatever the season, the turret ahead, the gun a little up, its matrices current. */
export function showcaseModel(def: TankDef, season: PaintSeason = 'summer'): TankView {
	const view = new TankView(def, def.nation, 7, season, defaultPaint(def))
	view.setTurret(0, 0.05)
	view.group.updateMatrixWorld(true)
	return view
}

/**
 * The small portraits of the garage's vehicle row: a vehicle lit like a summer noon in battle, on a clear
 * background, drawn by the garage scene's own renderer in a corner of its canvas and copied into a 2D canvas.
 */
export class PortraitPainter {
	private readonly scene = new THREE.Scene()
	private readonly camera = new THREE.PerspectiveCamera(P.fov, 1, 0.1, 200)
	private readonly box = new THREE.Box3()
	private readonly turretBox = new THREE.Box3()
	private readonly centre = new THREE.Vector3()
	private readonly corner = new THREE.Vector3()
	private readonly dir = new THREE.Vector3()
	private readonly clear = new THREE.Color()

	constructor() {
		const sky = SKY.summer
		this.scene.add(new THREE.HemisphereLight(sky.sky, sky.ground, sky.hemiI))
		const sun = new THREE.DirectionalLight(sky.sun, sky.sunI)
		sun.position.set(6, 10, 8)
		this.scene.add(sun)
	}

	/**
	 * Draw `def` into `target` (its width and height are taken as device pixels). The renderer's canvas is drawn over
	 * in a corner, so its own scene must be drawn again before the browser shows the page. Returns the model, for the
	 * caller to dispose once its own scene has been drawn (the shader programs stay compiled), or null: nothing drawn.
	 */
	draw(renderer: THREE.WebGLRenderer, def: TankDef, target: HTMLCanvasElement): TankView | null {
		const { width: w, height: h } = target
		const canvas = renderer.domElement
		const ctx = target.getContext('2d')
		if (!ctx || !w || !h || w > canvas.width || h > canvas.height) return null
		const view = showcaseModel(def)
		view.contact?.removeFromParent() // no ground in the picture
		// Aim at the middle of the vehicle, then move in until its outline fills the picture's width. The hull's aerial
		// is left out of the outline (it may leave the picture at the top), so a vehicle with one is framed as large
		// and as high as one without
		const box = this.box.setFromObject(view.group)
		const top = Math.max(view.hullTop, this.turretBox.setFromObject(view.turret).max.y)
		box.max.y = Math.min(box.max.y, Math.max(top, box.min.y + 0.5))
		const centre = box.getCenter(this.centre)
		const cam = this.camera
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

		this.scene.add(view.group)
		renderer.getClearColor(this.clear)
		const alpha = renderer.getClearAlpha()
		renderer.setViewport(0, 0, w, h)
		renderer.setScissor(0, 0, w, h)
		renderer.setScissorTest(true)
		renderer.setClearColor(0x000000, 0)
		renderer.render(this.scene, cam)
		// The drawing buffer is still intact within the task that rendered it; its rows run bottom-up
		ctx.clearRect(0, 0, w, h)
		ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h)
		renderer.setScissorTest(false)
		renderer.setViewport(0, 0, canvas.width, canvas.height)
		renderer.setClearColor(this.clear, alpha)
		this.scene.remove(view.group)
		return view
	}
}
