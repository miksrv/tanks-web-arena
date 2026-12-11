import * as THREE from 'three'
import { CAMERA, WORLD_HALF } from '@game/config'
import type { Terrain } from '@game/world/terrain'
import { viewport } from './viewport'

const O = CAMERA.overview

/**
 * The camera's view high over the field (`CameraRig` 'overview': the map of places to come back on): straight down,
 * the map's sides along the screen's, `viewHalf` m of ground from the middle to the top edge (less where the map is
 * too narrow for the screen), never past the map's edge (`edge` inside it). The player moves it about: the mouse
 * (`drag`) or a finger (`pan`).
 */
export class Overview {
	/** The middle of the picture on the ground. */
	readonly at = new THREE.Vector3()
	/** The way up the screen: a heading along one of the map's sides. */
	yaw = 0
	/** Ground from the middle to the picture's top edge, m. */
	private half: number = O.viewHalf

	/** Look at (x, z), `yaw` turned to the nearest of the map's sides. */
	frame(x: number, z: number, yaw: number, camera: THREE.PerspectiveCamera) {
		this.yaw = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2)
		this.at.set(x, 0, z)
		this.fit(camera)
	}

	/** Move the picture `right` and `up` m (as the screen shows them), as far as the map's edge lets it. */
	pan(right: number, up: number, camera: THREE.PerspectiveCamera) {
		const s = Math.sin(this.yaw)
		const c = Math.cos(this.yaw)
		this.at.x += -c * right + s * up
		this.at.z += s * right + c * up
		this.fit(camera)
	}

	/**
	 * The captured mouse moved by `dx, dy` px: the picture moves with it, one pixel of the screen a pixel of the
	 * ground (as the artillery's view).
	 */
	drag(dx: number, dy: number, camera: THREE.PerspectiveCamera) {
		const k = (2 * this.half) / viewport.h
		this.pan(dx * k, -dy * k, camera)
	}

	/** Put `camera` over the middle, looking down at it. */
	place(camera: THREE.PerspectiveCamera, terrain: Terrain) {
		this.fit(camera)
		const c = this.at
		c.y = terrain.height(c.x, c.z)
		const d = this.half / Math.tan((camera.fov * Math.PI) / 360)
		const back = d * Math.cos(O.pitch)
		camera.position.set(
			c.x - Math.sin(this.yaw) * back,
			c.y + d * Math.sin(O.pitch),
			c.z - Math.cos(this.yaw) * back,
		)
		camera.lookAt(c)
	}

	/** The picture's size for this screen, and its middle kept far enough from the map's edge for all of it to fit. */
	private fit(camera: THREE.PerspectiveCamera) {
		const bound = WORLD_HALF - O.edge
		this.half = Math.min(O.viewHalf, bound, bound / camera.aspect)
		const across = this.half * camera.aspect
		// Up the screen along z: the picture's width lies along x
		const upZ = Math.abs(Math.cos(this.yaw)) > 0.5
		const hx = upZ ? across : this.half
		const hz = upZ ? this.half : across
		this.at.x = THREE.MathUtils.clamp(this.at.x, -bound + hx, bound - hx)
		this.at.z = THREE.MathUtils.clamp(this.at.z, -bound + hz, bound - hz)
	}
}
