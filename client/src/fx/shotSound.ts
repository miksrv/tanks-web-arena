import {
	GUN_SOUNDS,
	gunTake,
	SHOT_GRID,
	SHOT_HEAD,
	SHOT_SOUND,
	shotTimes,
	type BankSet,
	type GunSoundId,
	type LazyRecipe,
	loadSoundBank,
	type SoundBank,
	type ShotRecipe,
	type ShotTake,
	type SoundTake,
} from '@game/config'
import { ShotMaker } from './shotMaker'

export { ShotMaker }

// A gun shot or a ricochet (`ShotTake`) made into sound: noise split into the bands of `SHOT_GRID` the way the
// script split the recording, each band's level following its measured course (`env`), the bands added up, and the
// tones it rings or whines with (`tones`) as sines over them. The noise is new; the blow, the tail, how each part of
// the spectrum dies away and the tones' pitches and levels are the recording's.

const made = new WeakMap<BaseAudioContext, Map<ShotTake, AudioBuffer>>()
/** dB a band is not made quieter than (the script's `FLOOR`). */
const FLOOR = -100
/** `levels` (at `times`) at `t` s, by straight lines; the first and last outside them. */
function at(times: readonly number[], levels: readonly number[], t: number): number {
	if (t <= times[0]) return levels[0]
	const last = times.length - 1
	if (t >= times[last]) return levels[last]
	let lo = 0
	let hi = last
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1
		if (times[mid] <= t) lo = mid
		else hi = mid
	}
	return levels[lo] + ((levels[hi] - levels[lo]) * (t - times[lo])) / (times[hi] - times[lo] || 1)
}

/**
 * `take` made for a gun of `caliber` mm (`SHOT_SOUND.scale`): longer and lower for a larger one, shorter and higher
 * for a smaller. The same take when it has no calibre of its own or it is the gun's.
 */
export function scaleShot(take: ShotTake, caliber: number): ShotTake {
	if (!take.caliber || take.caliber === caliber) return take
	const k = caliber / take.caliber
	const long = Math.pow(k, SHOT_SOUND.scale.time)
	// Bands the spectrum moves down by
	const down = SHOT_GRID.perOctave * SHOT_SOUND.scale.pitch * Math.log2(k)
	const from = shotTimes(take.length)
	const length = Math.round(take.length * long * 1e4) / 1e4
	const times = shotTimes(length)
	const last = SHOT_GRID.count - 1
	const env = take.env.map((_, b) => {
		const x = Math.min(last, Math.max(0, b + down))
		const i = Math.min(last - 1, Math.floor(x))
		const u = x - i
		return times.map((t) => {
			const db = at(from, take.env[i], t / long) * (1 - u) + at(from, take.env[i + 1], t / long) * u
			return Math.max(FLOOR, Math.round(db))
		})
	})
	const tones = take.tones && {
		step: take.tones.step * long,
		lines: take.tones.lines.map((l) => ({
			at: l.at * long,
			freq: l.freq.map((f) => Math.round(f / Math.pow(k, SHOT_SOUND.scale.pitch))),
			level: l.level,
		})),
	}
	const steps = take.head.map((_, h) => (h + 0.5) * SHOT_HEAD.step)
	const head: number[] = []
	for (
		let h = 0;
		(h + 0.5) * SHOT_HEAD.step < Math.min(SHOT_HEAD.length, take.head.length * SHOT_HEAD.step * long);
		h++
	)
		head.push(Math.round(at(steps, take.head, ((h + 0.5) * SHOT_HEAD.step) / long)))
	return { ...take, file: `${take.file}@${caliber}mm`, caliber, length, head, env, ...(tones && { tones }) }
}

let bank: SoundBank | null = null
let asked = false
/** s between two tries for a chunk that did not come (offline, not cached): the callers ask every frame. */
const RETRY = 5
let bankFailed = -Infinity
const clock = () => performance.now() / 1000
const waiting: (() => void)[] = []

/**
 * The sound bank (`loadSoundBank`): null until it has come; the first call starts it coming (the sound starting
 * does, in the garage). One that failed is asked for again at a call `RETRY` s later.
 */
export function soundBank(): SoundBank | null {
	if (!bank && !asked && clock() - bankFailed > RETRY) {
		asked = true
		loadSoundBank().then(
			(got) => {
				bank = got
				for (const f of waiting.splice(0)) f()
			},
			() => {
				asked = false
				bankFailed = clock()
			},
		)
	}
	return bank
}

/** `f` once the sound bank has come (now if it has). */
export function whenSoundBank(f: () => void) {
	if (soundBank()) f()
	else waiting.push(f)
}

/** The measured shots of a set of the sound bank (`BankSet`): null until the bank has come. */
export function bankTakes(set: BankSet): readonly ShotTake[] | null {
	return soundBank()?.[set].shots ?? null
}

const takes = new Map<GunSoundId, ShotTake | null>()

/**
 * The shot of a gun (`GUN_SOUNDS`), as numbers: its recording's, scaled to its calibre. Null: it has none, or the
 * sound bank has not come yet (`soundBank`).
 */
export function gunShot(id: GunSoundId): ShotTake | null {
	const sets = soundBank()?.guns
	if (!sets) return null
	if (!takes.has(id)) {
		const sound = GUN_SOUNDS[id]
		const take = gunTake(sound, sets)
		takes.set(id, take && scaleShot(take, sound.caliber))
	}
	return takes.get(id) ?? null
}

/**
 * Shots made off the main thread, in turn, by the shot worker (`shotWorker.ts`): a long take is a second of work, a
 * stall in a battle. One wanted before it is back is made on the spot (`finish`). Without a worker (it failed to
 * start) they are made a step at a time between frames.
 */
export class MakeQueue {
	private readonly queue: ShotMaker[] = []
	private timer: ReturnType<typeof setTimeout> | 0 = 0
	private worker: Worker | null = null
	private readonly sent = new Map<number, ShotMaker>()
	/** The loops of movement at the worker, and what takes each when it is back. */
	private readonly loops = new Map<number, (samples: Float32Array) => void>()
	private next = 0

	constructor() {
		try {
			this.worker = new Worker(new URL('./shotWorker.ts', import.meta.url), { type: 'module' })
			this.worker.onmessage = (e: MessageEvent<{ id: number; out: Float32Array }>) => {
				this.loops.get(e.data.id)?.(e.data.out)
				this.loops.delete(e.data.id)
				const maker = this.sent.get(e.data.id)
				this.sent.delete(e.data.id)
				if (maker && !maker.done) maker.adopt(e.data.out)
			}
			this.worker.onerror = () => this.fallBack()
		} catch {
			this.worker = null
		}
	}

	/** `first`: before the rest (a gun of the battle is wanted sooner than the fire or the rain). */
	add(maker: ShotMaker, first = false) {
		if (this.worker) {
			const id = this.next++
			this.sent.set(id, maker)
			this.worker.postMessage({ id, take: maker.take, rate: maker.rate, first })
			return
		}
		if (first) this.queue.unshift(maker)
		else this.queue.push(maker)
		if (!this.timer) this.timer = globalThis.setTimeout(() => this.work(), 0)
	}

	/** A loop of a vehicle's movement made ahead; without the worker it is made when it is wanted (`takeBuffer`). */
	addLoop(take: SoundTake, rate: number, back: (samples: Float32Array) => void) {
		if (!this.worker) return
		const id = this.next++
		this.loops.set(id, back)
		this.worker.postMessage({ id, take, rate, first: true })
	}

	/** `maker`'s shot made now if it is not yet, as a buffer of `ctx`. */
	finish(ctx: BaseAudioContext, maker: ShotMaker): AudioBuffer {
		while (!maker.step());
		const i = this.queue.indexOf(maker)
		if (i >= 0) this.queue.splice(i, 1)
		return makerBuffer(ctx, maker)
	}

	/** The worker broke: what it held is made here instead. */
	private fallBack() {
		this.worker?.terminate()
		this.worker = null
		for (const maker of this.sent.values()) if (!maker.done) this.add(maker)
		this.sent.clear()
		this.loops.clear()
	}

	/** A few ms of making, then back to the frames. */
	private work() {
		this.timer = 0
		const until = performance.now() + 4
		while (this.queue.length && performance.now() < until) if (this.queue[0].step()) this.queue.shift()
		if (this.queue.length) this.timer = globalThis.setTimeout(() => this.work(), 16)
	}
}

/** The lazy recipes asked for: null while one is coming. */
const loaded = new Map<LazyRecipe, ShotRecipe | null>()
const failed = new Map<LazyRecipe, number>()

/**
 * A recipe loaded when first wanted (`LazyRecipe`): null until it has come; the first call starts it coming. One that
 * failed (offline, not yet cached) is asked for again at a call `RETRY` s later.
 */
export function lazyRecipe(load: LazyRecipe): ShotRecipe | null {
	if (!loaded.has(load) && clock() - (failed.get(load) ?? -Infinity) > RETRY) {
		loaded.set(load, null)
		load().then(
			(recipe) => loaded.set(load, recipe),
			() => {
				loaded.delete(load)
				failed.set(load, clock())
			},
		)
	}
	return loaded.get(load) ?? null
}

/** The made shot as a buffer of `ctx`. */
export function makerBuffer(ctx: BaseAudioContext, maker: ShotMaker): AudioBuffer {
	const buf = ctx.createBuffer(1, maker.out.length, ctx.sampleRate)
	buf.copyToChannel(maker.out as Float32Array<ArrayBuffer>, 0)
	return buf
}

/** The shot as a buffer, heard once, made at once (the sound board, the script). Made once per context. */
export function shotBuffer(ctx: BaseAudioContext, take: ShotTake): AudioBuffer {
	let cache = made.get(ctx)
	if (!cache) made.set(ctx, (cache = new Map<ShotTake, AudioBuffer>()))
	const cached = cache.get(take)
	if (cached) return cached
	const maker = new ShotMaker(take, ctx.sampleRate)
	while (!maker.step());
	const buf = makerBuffer(ctx, maker)
	cache.set(take, buf)
	return buf
}
