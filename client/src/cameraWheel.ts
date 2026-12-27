import { CAMERA } from '@game/config'

/** The mouse wheel turned into whole notches for the camera's zoom and modes (a trackpad's stream as well). */
export class CameraWheel {
	private wheelAcc = 0
	private wheelAt = 0
	private burstNotched = false
	private wheelLockUntil = 0
	/**
	 * Whole wheel notches in this frame's delta (call every frame, also with 0). A big delta is a notch at once; small
	 * deltas — a trackpad stream, or a mouse that reports a few pixels per click — add up, and a short burst that ends
	 * below a notch still counts as one once the wheel has been quiet for a moment. Reversing direction drops the
	 * remainder, and for a moment after a wheel-driven mode switch the wheel only scrolls (trackpad momentum must not
	 * flip modes back).
	 */
	notches(wheel: number): number {
		const now = performance.now()
		if (!wheel) {
			if (!this.wheelAcc || now - this.wheelAt < CAMERA.wheelQuietMs) return 0
			const n = this.burstNotched ? 0 : Math.sign(this.wheelAcc)
			this.wheelAcc = 0
			this.burstNotched = false
			return now < this.wheelLockUntil ? 0 : n
		}
		if (now - this.wheelAt >= CAMERA.wheelQuietMs) this.burstNotched = false
		if (Math.sign(wheel) !== Math.sign(this.wheelAcc)) this.wheelAcc = 0
		this.wheelAcc += wheel
		this.wheelAt = now
		if (now < this.wheelLockUntil) {
			this.wheelAcc = 0
			return 0
		}
		const n = Math.trunc(this.wheelAcc / CAMERA.wheelNotch)
		this.wheelAcc -= n * CAMERA.wheelNotch
		if (n) this.burstNotched = true
		return n
	}

	lock() {
		this.wheelAcc = 0
		this.wheelLockUntil = performance.now() + CAMERA.wheelModeLockMs
	}
}
