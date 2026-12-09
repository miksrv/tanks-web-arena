import * as THREE from 'three'
import { BOT_AI } from '../config'
import type { Tank } from '../tank/tank'

/**
 * Where a gun's target was when it last had one. A target that goes out of sight (behind a house, over a crest) is
 * likely to come out where it went in: for `BOT_AI.gunner.watchLost` s the gun stays on that spot, and a standing hull
 * with it, instead of sweeping away.
 */
export class LostTarget {
	private readonly at = new THREE.Vector3()
	private tank: Tank | null = null
	private age = 0

	tick(dt: number) {
		this.age += dt
	}

	/** The gun has `t` now. */
	see(t: Tank) {
		this.tank = t
		this.age = 0
		this.at.set(t.pos.x, t.pos.y + 1.5, t.pos.z)
	}

	clear() {
		this.tank = null
	}

	/** The spot to keep the gun on, while the target that vanished there lives and the wait is not over; else null. */
	get spot(): THREE.Vector3 | null {
		return this.tank?.alive && this.age < BOT_AI.gunner.watchLost ? this.at : null
	}
}
