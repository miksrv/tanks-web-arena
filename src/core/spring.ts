const MAX_STEP = 1 / 60

/** A damped spring on one number: it is knocked by `kick` and settles on the target of `step`. */
export class Spring {
	x = 0
	v = 0

	/**
	 * `frequency`: natural frequency, rad/s; `damping`: damping ratio (under 1 it swings past the target and back).
	 */
	constructor(
		private readonly frequency: number,
		private readonly damping: number,
	) {}

	/** A knock that alone would swing the value out to about `peak`. */
	kick(peak: number) {
		// An impulse v₀ peaks at (v₀ / ω) · e^(−ζ·φ/√(1−ζ²)) with φ = acos ζ: invert it for the asked peak
		const z = Math.min(0.95, this.damping)
		this.v += peak * this.frequency * Math.exp((z * Math.acos(z)) / Math.sqrt(1 - z * z))
	}

	step(dt: number, target = 0) {
		const w = this.frequency
		// Small steps: a slow frame must not blow the spring up
		for (let left = dt; left > 0; left -= MAX_STEP) {
			const h = Math.min(left, MAX_STEP)
			this.v += (-w * w * (this.x - target) - 2 * this.damping * w * this.v) * h
			this.x += this.v * h
		}
	}

	/** At rest on `target` (within `eps`). */
	still(eps: number, target = 0): boolean {
		return Math.abs(this.x - target) < eps && Math.abs(this.v) < eps * this.frequency
	}

	reset() {
		this.x = this.v = 0
	}
}
