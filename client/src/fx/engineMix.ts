import { AUDIO_FX, ENGINE_MIX, type EngineId, type Role } from '@game/config'
import type { Place } from './place'

/** What the driver and the vehicle are doing this frame. */
export interface EngineState {
	throttle: number
	speed: number
	maxSpeed: number
	/** Hull turn rate, rad/s: a turn on the spot runs the tracks. */
	turn: number
	/** Turret traverse as a share of its top speed (the traverse drive hums). */
	traverse: number
	alive: boolean
}

/** A vehicle near the listener whose engine may be heard. `key` tells the vehicles apart from frame to frame. */
export interface EngineSource extends EngineState {
	key: object
	engine: EngineId
	role: Role
	x: number
	z: number
}

/** The running sound of one vehicle (`MoveSound`), in the voice named `key`. */
export interface RunningSound {
	readonly key: string
	update(t: number, s: EngineState): void
	/** The engine comes to life. */
	startUp(t: number): void
	/** Fade out and stop for good. */
	stop(ctx: BaseAudioContext, fade?: number): void
}

/** A vehicle's voice: its name (`null`: it is not heard), and the voice made by that name. */
export interface Voices {
	of(v: { engine: EngineId; role: Role }): string | null
	make(key: string, out: AudioNode): RunningSound
}

/**
 * How loud a vehicle `d` metres away is against the listener's own: as loud up to `ENGINE_MIX.near`, then 6 dB
 * down with every doubling of the distance, fading out over the last quarter of the reach.
 */
function heardAt(d: number): number {
	const { near, reach } = ENGINE_MIX
	const k = Math.min(1, Math.max(0, (d - 0.75 * reach) / (0.25 * reach)))
	return (near / Math.max(near, d)) * (1 - k * k * (3 - 2 * k))
}

/** A neighbour's engine with its place in the stereo field. */
interface Neighbour {
	sound: RunningSound
	gain: GainNode
	air: BiquadFilterNode
	pan: StereoPannerNode
	/** Volume and pan last handed to the audio thread (a still pair is not re-sent every frame). */
	v: number
	side: number
}

/**
 * The engines in the mix: the listener's own at full level, and the nearest few running around, each fading and
 * darkening with distance and panned by its bearing. The rest of the battlefield is silent.
 */
export class EngineMix {
	private mine: RunningSound | null = null
	private mineAlive = false
	private readonly neighbours = new Map<object, Neighbour>()
	private readonly nearest: (EngineSource & { d: number })[] = []

	constructor(
		private readonly ctx: AudioContext,
		private readonly out: AudioNode,
		private readonly voices: Voices,
		private readonly place: Place,
	) {}

	/**
	 * The listener's own engine, in its vehicle's voice (a new vehicle may get a new voice; none, and it is silent).
	 * It starts up whenever it comes to life: a new voice, or the same one after the garage or a return (many
	 * vehicles share a voice).
	 */
	own(vehicle: { engine: EngineId; role: Role }, state: EngineState) {
		const key = this.voices.of(vehicle)
		let mine = this.mine
		if (key === null) {
			mine?.stop(this.ctx)
			this.mine = null
			this.mineAlive = false
			return
		}
		const fresh = mine?.key !== key
		if (!mine || fresh) {
			mine?.stop(this.ctx)
			mine = this.mine = this.voices.make(key, this.out)
		}
		mine.update(this.ctx.currentTime, state)
		if (state.alive && (fresh || !this.mineAlive)) mine.startUp(this.ctx.currentTime)
		this.mineAlive = state.alive
	}

	/** The vehicles that may be heard this frame, and where the listener is. */
	traffic(sources: readonly EngineSource[], ear: { x: number; z: number }) {
		const { voices, reach, level } = ENGINE_MIX
		const near = this.nearest
		near.length = 0
		for (const s of sources) {
			const d = Math.hypot(s.x - ear.x, s.z - ear.z)
			// A vehicle that already has a voice keeps it a little longer: no flicker at the edge of the reach
			if (s.alive && this.voices.of(s) !== null && d < reach * (this.neighbours.has(s.key) ? 1.1 : 1))
				near.push(Object.assign(s, { d })) // made anew every frame by the caller
		}
		near.sort((a, b) => a.d - b.d)
		near.length = Math.min(near.length, voices)
		for (const [key, n] of this.neighbours) {
			if (near.some((c) => c.key === key && this.voices.of(c) === n.sound.key)) continue
			n.sound.stop(this.ctx)
			setTimeout(() => n.pan.disconnect(), 600)
			this.neighbours.delete(key)
		}
		const t = this.ctx.currentTime
		for (const s of near) {
			const n = this.neighbours.get(s.key) ?? this.join(s)
			const [, pan, d] = this.place(s, reach * 1.1)
			const v = heardAt(d)
			if (v !== n.v || pan !== n.side) {
				n.v = v
				n.side = pan
				const far = Math.sqrt(Math.min(1, s.d / reach))
				n.gain.gain.setTargetAtTime(v * level, t, 0.15)
				n.pan.pan.setTargetAtTime(pan, t, 0.1)
				n.air.frequency.setTargetAtTime(9000 * Math.pow(AUDIO_FX.airFar * 2, far), t, 0.15)
			}
			n.sound.update(t, s)
		}
	}

	/** A voice for a vehicle that has come within earshot: engine → distance gain → air → panner. */
	private join(s: EngineSource): Neighbour {
		const { ctx } = this
		const pan = ctx.createStereoPanner()
		pan.connect(this.out)
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.connect(pan)
		const gain = ctx.createGain()
		gain.gain.value = 0
		gain.connect(air)
		const n = { sound: this.voices.make(this.voices.of(s) ?? '', gain), gain, air, pan, v: -1, side: 0 }
		this.neighbours.set(s.key, n)
		return n
	}
}
