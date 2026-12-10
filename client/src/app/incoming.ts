import { INCOMING_SOUND } from '@game/config'
import type { Shell } from '@game/combat/shells'
import type { IncomingKind } from '../fx/incomingSound'
import { bankTakes } from '../fx/shotSound'

/** m over the ground the listener's ear is. */
const EAR = 2
/** s between two points of a shell's path looked ahead. */
const STEP = 0.025

/** The whistle a shell has coming down (`INCOMING_SOUND`): only fire that is not direct, and the rocket mortar. */
function kindOf(s: Shell): IncomingKind | null {
	const gun = s.owner.def.gun
	if (gun.salvo !== undefined || gun.mortar) return 'rocket'
	if (gun.howitzer) return 'shell'
	return null
}

/**
 * Listens for shells coming down near the listener (`INCOMING_SOUND`). Each frame, a shell not yet heard has its path
 * looked ahead as long as the longest whistle (it flies free: gravity only, `Shells.update`) to where it passes
 * closest to the ear or meets the ground; once that moment is near enough for the whistle to end there and the place
 * is within reach, the whistle is played, once per shell. A shell that passes by farther is let go.
 */
export class IncomingShells {
	private readonly done = new WeakSet<Shell>()
	/** s looked ahead: the longest whistle, once the sound bank has come (none is heard before). */
	private ahead = 0

	constructor(
		private readonly play: (kind: IncomingKind, at: { x: number; z: number }, until: number) => void,
		private readonly reach: (kind: IncomingKind) => number,
	) {}

	update(shells: readonly Shell[], ear: { x: number; z: number }, height: (x: number, z: number) => number) {
		if (!this.ahead) {
			const takes = bankTakes(INCOMING_SOUND.set)
			if (!takes) return
			this.ahead = Math.max(...takes.map((t) => t.length)) * (1 + INCOMING_SOUND.vary)
		}
		const ey = height(ear.x, ear.z) + EAR
		for (const s of shells) {
			if (s.ghost || this.done.has(s)) continue
			const kind = kindOf(s)
			if (!kind) {
				this.done.add(s)
				continue
			}
			const reach = this.reach(kind)
			// Too far for it to come within reach in the time looked ahead
			const speed = Math.hypot(s.vx, s.vy, s.vz) + s.gravity * this.ahead
			if (Math.hypot(s.x - ear.x, s.z - ear.z) > reach + speed * this.ahead) continue
			let best = Infinity
			let when = 0
			let bx = s.x
			let bz = s.z
			let ended = false
			for (let t = 0; t <= this.ahead; t += STEP) {
				const x = s.x + s.vx * t
				const z = s.z + s.vz * t
				const y = s.y + s.vy * t - 0.5 * s.gravity * t * t
				const d = Math.hypot(x - ear.x, y - ey, z - ear.z)
				if (d < best) {
					best = d
					when = t
					bx = x
					bz = z
				}
				if (y <= height(x, z)) {
					ended = true
					break
				}
			}
			// Still closing in past what is looked ahead: later
			if (!ended && when > this.ahead - STEP) continue
			this.done.add(s)
			if (best <= reach) this.play(kind, { x: bx, z: bz }, when)
		}
	}
}
