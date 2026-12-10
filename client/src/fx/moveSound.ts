import { MOVE_SOUND, type SoundRecipe } from '@game/config'
import type { RunningSound } from './engineMix'
import type { EngineState } from './engineSound'
import { takeBuffer } from './recipeSound'
import { squeakLoop } from './squeakSound'

const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]
const lerp = ([a, b]: readonly [number, number], k: number) => a + (b - a) * k

/** A second of white noise, made once per context (the traverse gears' whine is filtered from it). */
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()
function whiteNoise(ctx: BaseAudioContext): AudioBuffer {
	let buf = noises.get(ctx)
	if (!buf) {
		buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
		const d = buf.getChannelData(0)
		for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
		noises.set(ctx, buf)
	}
	return buf
}

/**
 * A vehicle's movement played from its recipe (`MOVE_SOUND`) in two layers: the engine, running all the time, its
 * revs raised by the throttle, the speed and a turn on the spot; and over it the tracks, silent standing, their beat
 * and level following the speed, with the squeaks of the running gear on a layer of their own, as fast and a little
 * louder (`MOVE_SOUND.tracks.squeaks`); and the turret's traverse drive as it turns (`MOVE_SOUND.traverse`). Each
 * vehicle keeps one variant of each recording and a pitch of its own.
 */
export class MoveSound implements RunningSound {
	private readonly engine: AudioBufferSourceNode
	private readonly engineGain: GainNode
	/** Null: no tracks (a lorry on wheels). */
	private readonly tracks: AudioBufferSourceNode | null = null
	private readonly tracksGain: GainNode | null = null
	/** × the tracks' level (`SoundRecipe.runGain`). */
	private readonly runGain: number
	/** The squeaks of the running gear (`SoundRecipe.squeaks`): over the tracks, as fast, a little louder. */
	private readonly squeaks: AudioBufferSourceNode | null = null
	private readonly squeaksGain: GainNode | null = null
	private readonly pitch: number
	/** The revs last asked for (0 idle … 1 full): the climb and the fall back take different times. */
	private revs = 0
	private readonly last = { throttle: NaN, speed: NaN, turn: NaN, traverse: NaN, alive: false }
	/**
	 * The turret's traverse drive (`MOVE_SOUND.traverse`): the motor's hum and the gears' whine. Made when the turret
	 * first turns (the vehicles around have none: their traverse is not heard).
	 */
	private drive: { motor: OscillatorNode; gears: AudioBufferSourceNode; gain: GainNode } | null = null
	private readonly hum: number
	private readonly ctx: BaseAudioContext
	private readonly out: AudioNode

	constructor(
		ctx: BaseAudioContext,
		out: AudioNode,
		readonly key: string,
		recipe: SoundRecipe,
	) {
		this.ctx = ctx
		this.out = out
		this.pitch = 1 + MOVE_SOUND.own * (Math.random() * 2 - 1)
		const loop = (buffer: AudioBuffer): [AudioBufferSourceNode, GainNode] => {
			const src = ctx.createBufferSource()
			src.buffer = buffer
			src.loop = true
			src.playbackRate.value = this.pitch
			const gain = ctx.createGain()
			gain.gain.value = 0
			src.connect(gain).connect(out)
			// Not every vehicle at the same point of the loop
			src.start(0, Math.random() * src.buffer.duration)
			return [src, gain]
		}
		;[this.engine, this.engineGain] = loop(takeBuffer(ctx, pick(recipe.idle)))
		this.hum = (MOVE_SOUND.traverse.hum[key.split(':')[0]] ?? MOVE_SOUND.traverse.hum.medium) * this.pitch
		this.runGain = recipe.runGain ?? 1
		if (!recipe.run.length) return
		const run = pick(recipe.run)
		;[this.tracks, this.tracksGain] = loop(takeBuffer(ctx, run))
		if (recipe.squeaks)
			[this.squeaks, this.squeaksGain] = loop(
				squeakLoop(ctx, recipe.squeaks, run.level, MOVE_SOUND.tracks.squeakLoop),
			)
	}

	update(t: number, s: EngineState) {
		const l = this.last
		if (
			l.throttle === s.throttle &&
			l.speed === s.speed &&
			l.turn === s.turn &&
			l.traverse === s.traverse &&
			l.alive === s.alive
		)
			return
		l.traverse = s.traverse
		l.throttle = s.throttle
		l.speed = s.speed
		l.turn = s.turn
		l.alive = s.alive
		const { level, engine: E, tracks: T } = MOVE_SOUND
		if (!s.alive) {
			this.revs = 0
			this.engineGain.gain.setTargetAtTime(0, t, 0.1)
			this.tracksGain?.gain.setTargetAtTime(0, t, 0.1)
			this.squeaksGain?.gain.setTargetAtTime(0, t, 0.1)
			this.drive?.gain.gain.setTargetAtTime(0, t, 0.1)
			return
		}
		this.turret(t, Math.min(1, Math.abs(s.traverse)))
		const move = Math.min(1, Math.abs(s.speed) / s.maxSpeed)
		const turn = Math.min(1, Math.abs(s.turn) / T.turnRate)

		const revs = Math.min(
			1,
			Math.max(Math.abs(s.throttle) * E.revs.throttle + move * E.revs.speed, turn * E.revs.turn),
		)
		const spool = revs >= this.revs ? E.spool[0] : E.spool[1]
		this.revs = revs
		this.engine.playbackRate.setTargetAtTime(this.pitch * lerp(E.pitch, revs), t, spool / 3)
		this.engineGain.gain.setTargetAtTime(level * E.level * lerp(E.gain, revs), t, spool / 3)

		// The tracks run as fast as the hull moves, or as a turn on the spot drives them
		const run = Math.max(move, turn * T.turn)
		const heard = Math.min(1, run / 0.02)
		const rate = this.pitch * lerp(T.pitch, run)
		const gain = level * T.level * this.runGain * heard * lerp(T.gain, run)
		this.tracks?.playbackRate.setTargetAtTime(rate, t, T.follow)
		this.tracksGain?.gain.setTargetAtTime(gain, t, T.follow)
		this.squeaks?.playbackRate.setTargetAtTime(rate, t, T.follow)
		this.squeaksGain?.gain.setTargetAtTime(gain * Math.pow(10, T.squeaks / 20), t, T.follow)
	}

	/** The traverse drive at `share` of its top speed: silent standing, louder and higher as it turns faster. */
	private turret(t: number, share: number) {
		const D = MOVE_SOUND.traverse
		if (!this.drive && share <= 0) return
		const drive = (this.drive ??= this.makeDrive())
		drive.gain.gain.setTargetAtTime(MOVE_SOUND.level * D.level * share, t, D.follow)
		drive.motor.frequency.setTargetAtTime(this.hum * lerp(D.pitch, share), t, D.follow)
	}

	private makeDrive() {
		const { ctx } = this
		const D = MOVE_SOUND.traverse
		const gain = ctx.createGain()
		gain.gain.value = 0
		gain.connect(this.out)
		const motor = ctx.createOscillator()
		motor.type = 'sawtooth'
		motor.frequency.value = this.hum
		const band = ctx.createBiquadFilter()
		band.type = 'bandpass'
		band.frequency.value = this.hum * D.band
		band.Q.value = 1.5
		motor.connect(band).connect(gain)
		const gears = ctx.createBufferSource()
		gears.buffer = whiteNoise(ctx)
		gears.loop = true
		const whine = ctx.createBiquadFilter()
		whine.type = 'bandpass'
		whine.frequency.value = D.whine * this.pitch
		whine.Q.value = D.q
		const whineGain = ctx.createGain()
		whineGain.gain.value = D.whineLevel
		gears.connect(whine).connect(whineGain).connect(gain)
		motor.start()
		gears.start(0, Math.random())
		return { motor, gears, gain }
	}

	/** No sound of its own yet: the engine fades in with the first update. */
	startUp() {
		this.last.alive = false
	}

	stop(ctx: BaseAudioContext, fade = 0.25) {
		const t = ctx.currentTime
		this.engineGain.gain.setTargetAtTime(0, t, fade / 4)
		this.tracksGain?.gain.setTargetAtTime(0, t, fade / 4)
		this.squeaksGain?.gain.setTargetAtTime(0, t, fade / 4)
		this.drive?.gain.gain.setTargetAtTime(0, t, fade / 4)
		this.drive?.motor.stop(t + fade * 1.5)
		this.drive?.gears.stop(t + fade * 1.5)
		this.engine.stop(t + fade * 1.5)
		this.tracks?.stop(t + fade * 1.5)
		this.squeaks?.stop(t + fade * 1.5)
	}
}
