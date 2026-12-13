import { placeBoxes } from '@game/tank/hitBoxes'
import type { Shells } from '@game/combat/shells'
import type { Tank } from '@game/tank/tank'
import { finite } from './snap'
import { wrapAngle } from '@game/core/math'

// Lag compensation: a person's shell meets the vehicles where that person's browser drew them when they fired, not
// where they are on the server by then (the browser draws the others a trip and `INTERP_DELAY` behind).

/** s the vehicles' places are kept for, and the most a shot is judged in the past (a slower link aims ahead). */
export const REWIND_MAX = 0.5

/**
 * s a person's view of the battle was behind when they fired: their browser was drawing the snapshot of `view` (the
 * battle's clock) at that moment. Taken at its word only so far (`REWIND_MAX`); none said, none made up for.
 */
export const lagOf = (view: unknown, time: number): number =>
	finite(view) ? Math.min(REWIND_MAX, Math.max(0, time - view)) : 0

/** m: a vehicle further than this from where it was is not put back (it came back to the battle meanwhile). */
const JUMP = 10

/** A vehicle's place as far as a shell is concerned: what its hit boxes are laid from. */
const FIELDS = 6

export class PoseHistory {
	private readonly frames: { time: number; poses: Float64Array }[] = []
	private readonly now: Float64Array

	/** `stepEnd`: the battle's clock at the end of the step being taken, which `shells`' flight steps reach. */
	constructor(
		private readonly tanks: readonly Tank[],
		shells: Shells,
		stepEnd: () => number,
	) {
		this.now = new Float64Array(tanks.length * FIELDS)
		shells.rewind = (lag, owner, fn) => this.at(stepEnd() - lag, owner, fn)
	}

	/** The vehicles as the step that ends at `time` has left them. */
	record(time: number) {
		const keep = this.frames.length && this.frames[0].time < time - REWIND_MAX - 0.1 ? this.frames.shift() : null
		const poses = keep?.poses ?? new Float64Array(this.tanks.length * FIELDS)
		this.tanks.forEach((t, i) => read(t, poses, i))
		this.frames.push({ time, poses })
	}

	/**
	 * Seat `i` has a new vehicle: the places kept are the old one's, so every frame keeps the new one where it is now
	 * (a shot fired just after is not judged against the vehicle that left).
	 */
	forget(i: number) {
		for (const fr of this.frames) read(this.tanks[i], fr.poses, i)
	}

	/**
	 * `fn` run with every vehicle but `owner` put where it was at `time` (between the two steps around it; the
	 * oldest kept, if it is older), then put back. The live ones only: a wreck lies where it fell.
	 */
	at<T>(time: number, owner: Tank, fn: () => T): T {
		const f = this.frames
		if (f.length === 0 || time >= f[f.length - 1].time) return fn()
		let j = f.findIndex((fr) => fr.time > time)
		if (j <= 0) j = 1
		const a = f[Math.max(0, j - 1)]
		const b = f[Math.min(j, f.length - 1)]
		const k = b.time > a.time ? Math.min(1, Math.max(0, (time - a.time) / (b.time - a.time))) : 0
		const moved: number[] = []
		this.tanks.forEach((t, i) => {
			if (t === owner || !t.alive) return
			read(t, this.now, i)
			const o = i * FIELDS
			const p = (n: number) => a.poses[o + n] + (b.poses[o + n] - a.poses[o + n]) * k
			if (Math.hypot(p(0) - t.pos.x, p(2) - t.pos.z) > JUMP) return
			t.pos.set(p(0), p(1), p(2))
			t.yaw = a.poses[o + 3] + wrapAngle(b.poses[o + 3] - a.poses[o + 3]) * k
			t.turretYaw = a.poses[o + 4] + wrapAngle(b.poses[o + 4] - a.poses[o + 4]) * k
			t.gunPitch = p(5)
			lay(t)
			moved.push(i)
		})
		try {
			return fn()
		} finally {
			for (const i of moved) {
				const t = this.tanks[i]
				const o = i * FIELDS
				t.pos.set(this.now[o], this.now[o + 1], this.now[o + 2])
				t.yaw = this.now[o + 3]
				t.turretYaw = this.now[o + 4]
				t.gunPitch = this.now[o + 5]
				lay(t)
			}
		}
	}
}

function read(t: Tank, into: Float64Array, i: number) {
	const o = i * FIELDS
	into[o] = t.pos.x
	into[o + 1] = t.pos.y
	into[o + 2] = t.pos.z
	into[o + 3] = t.yaw
	into[o + 4] = t.turretYaw
	into[o + 5] = t.gunPitch // the barrel is struck too
}

function lay(t: Tank) {
	t.syncAxes()
	placeBoxes(t)
}
