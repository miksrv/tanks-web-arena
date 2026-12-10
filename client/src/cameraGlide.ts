import * as THREE from 'three'
import { CAMERA } from '@game/config'

const target = new THREE.Vector3()
const turn = new THREE.Quaternion()

/**
 * A change of the camera's view that glides instead of cutting: from the picture on screen when it began to wherever
 * the view puts the camera now, along a smooth step, rising over the way between them (`CAMERA.glideArc`) so a glide
 * between two low views passes over what stands between.
 */
export class CameraGlide {
	private left = 0
	private total = 0
	private readonly pos = new THREE.Vector3()
	private readonly quat = new THREE.Quaternion()

	/** From the picture `camera` shows now, over `seconds`. */
	start(camera: THREE.Camera, seconds: number) {
		this.pos.copy(camera.position)
		this.quat.copy(camera.quaternion)
		this.left = this.total = seconds
	}

	stop() {
		this.left = 0
	}

	get on(): boolean {
		return this.left > 0
	}

	/** `camera` stands where its view puts it this frame: put it on the glide's way there instead. */
	apply(camera: THREE.Camera, dt: number) {
		if (this.left <= 0) return
		this.left = Math.max(0, this.left - dt)
		const u = 1 - this.left / this.total
		const k = u * u * u * (u * (u * 6 - 15) + 10)
		target.copy(camera.position)
		const span = this.pos.distanceTo(target)
		camera.position.lerpVectors(this.pos, target, k)
		camera.position.y += Math.min(CAMERA.glideArcMax, span * CAMERA.glideArc) * Math.sin(Math.PI * k)
		turn.copy(camera.quaternion)
		camera.quaternion.slerpQuaternions(this.quat, turn, k)
	}
}
