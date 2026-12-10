import { ENGINE_MIX, ENGINES, type EngineId, type EngineVoice } from '@game/config'
import { mulberry32 } from '@game/core/noise'
import type { RunningSound } from './engineMix'

export type NoiseKind = 'white' | 'brown'

/** What the driver and the vehicle are doing this frame. */
export interface EngineState {
	throttle: number
	speed: number
	maxSpeed: number
	/** Hull turn rate, rad/s: the tracks squeal in a turn. */
	turn: number
	/** Turret traverse as a share of its top speed (the traverse drive hums). */
	traverse: number
	alive: boolean
}

/** Engine cycles in the loop: enough that the ear does not catch it repeating. */
const CYCLES = 4
const cycles = new WeakMap<BaseAudioContext, Map<EngineId, AudioBuffer>>()

/**
 * The exhaust note of an engine at idle, a few engine cycles long: one pressure pulse per firing stroke, each
 * cylinder a little stronger or weaker than its neighbours (the lumpy beat), with a burst of combustion noise on
 * top (the diesel knock). Played faster, it is the same engine at higher revs.
 */
function engineCycles(ctx: BaseAudioContext, id: EngineId): AudioBuffer {
	let made = cycles.get(ctx)
	if (!made) {
		made = new Map<EngineId, AudioBuffer>()
		cycles.set(ctx, made)
	}
	const cached = made.get(id)
	if (cached) return cached
	const e: EngineVoice = ENGINES[id]
	const rnd = mulberry32(id.length * 977 + e.idle * 31 + e.max)
	const stroke = ctx.sampleRate / e.idle
	const firings = e.cylinders * CYCLES
	const n = Math.round(stroke * firings)
	const buf = ctx.createBuffer(1, n, ctx.sampleRate)
	const d = buf.getChannelData(0)
	const strength = Array.from({ length: e.cylinders }, () => 1 + e.lope * (rnd() * 2 - 1))
	const decay = stroke * 0.3
	const burst = stroke * 0.14
	const span = Math.ceil(decay * 6)
	const turn = Math.min(6, e.cylinders)
	for (let f = 0; f < firings; f++) {
		// Every other firing is the stronger one: the putter at half the firing rate (`ENGINE_MIX.beat`)
		const beat = 1 + ENGINE_MIX.beat * (f % 2 ? -1 : 1)
		// …and they rise and fall over a turn of the crankshaft (`ENGINE_MIX.swell`)
		const swell = 1 + ENGINE_MIX.swell * Math.cos((2 * Math.PI * f) / turn + 1)
		const a = strength[f % e.cylinders] * beat * swell * (1 + 0.3 * e.lope * (rnd() * 2 - 1))
		const start = Math.round((f + 0.04 * (rnd() * 2 - 1)) * stroke) + n
		for (let i = 0; i < span; i++) {
			d[(start + i) % n] += a * (Math.exp(-i / decay) + e.diesel * (rnd() * 2 - 1) * Math.exp(-i / burst))
		}
	}
	let mean = 0
	for (let i = 0; i < n; i++) mean += d[i] / n
	let peak = 0
	for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs((d[i] -= mean)))
	for (let i = 0; i < n; i++) d[i] /= peak
	made.set(id, buf)
	return buf
}

/** Track links in the loop of the clatter, and how many of them pass in a second at the loop's own speed. */
const LINKS = 16
const LINK_RATE = 8
const clatters = new WeakMap<BaseAudioContext, AudioBuffer>()

/**
 * The beat of a track as a loop of levels (not of sound): every link slaps the sprocket and a road wheel with a
 * sharp knock that dies away, no two alike and none exactly on time. It opens and shuts the noise of the running
 * gear; played faster, it is the same track at a higher speed.
 */
function trackClatter(ctx: BaseAudioContext): AudioBuffer {
	const cached = clatters.get(ctx)
	if (cached) return cached
	const rnd = mulberry32(4711)
	const link = ctx.sampleRate / LINK_RATE
	const n = Math.round(link * LINKS)
	const buf = ctx.createBuffer(1, n, ctx.sampleRate)
	const d = buf.getChannelData(0)
	for (let k = 0; k < LINKS; k++) {
		const start = Math.round((k + 0.14 * (rnd() * 2 - 1)) * link) + n
		const a = 0.55 + 0.45 * rnd()
		const decay = link * (0.1 + 0.08 * rnd())
		// The slap, and the lighter one of the link settling on the wheel a moment later
		for (const [at, level] of [
			[0, a],
			[link * (0.3 + 0.1 * rnd()), a * 0.4],
		]) {
			for (let i = 0; i < decay * 6; i++) d[(start + Math.round(at) + i) % n] += level * Math.exp(-i / decay)
		}
	}
	clatters.set(ctx, buf)
	return buf
}

function loop(ctx: BaseAudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
	const src = ctx.createBufferSource()
	src.buffer = buffer
	src.loop = true
	return src
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7, gain = 0): BiquadFilterNode {
	const f = ctx.createBiquadFilter()
	f.type = type
	f.frequency.value = freq
	f.Q.value = q
	f.gain.value = gain
	return f
}

function silentGain(ctx: BaseAudioContext, out: AudioNode): GainNode {
	const g = ctx.createGain()
	g.gain.value = 0
	g.connect(out)
	return g
}

/**
 * One vehicle's engine and running gear. The exhaust loop of its engine (`ENGINES`) is played at the revs the
 * driver asks for, climbing through the gears, and rings in the fixed resonances of the exhaust and the hull; over
 * it the diesel knock, a low rumble, the gear whine, track clatter at the link rate, track squeal in a turn and the
 * hum of the turret traverse. `update` steers it every frame; `stop` fades it out for good.
 */
export class EngineSound implements RunningSound {
	private readonly voice: EngineVoice
	private readonly sources: AudioScheduledSourceNode[] = []
	private readonly exhaust: AudioBufferSourceNode
	private readonly tone: BiquadFilterNode
	private readonly drone: GainNode
	private readonly knock: GainNode
	private readonly rumble: GainNode
	private readonly rattle: GainNode
	private readonly whineOsc: OscillatorNode
	private readonly whine: GainNode
	private readonly clank: AudioBufferSourceNode
	private readonly tracks: GainNode
	private readonly squeal: GainNode
	private readonly traverse: GainNode
	private gear = 0
	/** This vehicle's own pitch and rattle (`ENGINE_MIX.own`): two of one type are not one sound twice. */
	private readonly pitch: number
	private readonly rattles: number
	private readonly roll: GainNode
	private readonly lurch: GainNode
	private readonly brake: GainNode
	private readonly brakeBand: BiquadFilterNode
	/** Rolling fast enough for the brakes to be heard when it stops, and when it last lurched off. */
	private rolling = false
	private lurched = -Infinity
	/** The state last handed to the audio thread: an unchanged one (idle, the garage, a wreck) is not re-sent. */
	private readonly last: EngineState = {
		throttle: NaN,
		speed: NaN,
		maxSpeed: NaN,
		turn: NaN,
		traverse: NaN,
		alive: false,
	}

	constructor(
		ctx: BaseAudioContext,
		out: AudioNode,
		noise: Record<NoiseKind, AudioBuffer>,
		readonly key: EngineId,
	) {
		const id = key
		const e: EngineVoice = (this.voice = ENGINES[id])
		const own = (spread: number) => 1 + spread * (Math.random() * 2 - 1)
		this.pitch = own(ENGINE_MIX.own.pitch)
		this.rattles = own(ENGINE_MIX.own.rattle)
		const trackTone = e.tracks.tone * own(ENGINE_MIX.own.tracks)
		const start = <T extends AudioScheduledSourceNode>(node: T): T => {
			this.sources.push(node)
			return node
		}
		const osc = (type: OscillatorType, freq: number) => {
			const o = start(ctx.createOscillator())
			o.type = type
			o.frequency.value = freq
			return o
		}

		// Exhaust: loop → brightness → the two body resonances → a little overdrive
		this.exhaust = start(loop(ctx, engineCycles(ctx, id)))
		this.tone = filter(ctx, 'lowpass', 220, 0.8)
		const shaper = ctx.createWaveShaper()
		const curve = new Float32Array(512)
		for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(1.8 * ((i / (curve.length - 1)) * 2 - 1))
		shaper.curve = curve
		this.drone = silentGain(ctx, out)
		const [hullHz, hullQ, hullGain] = ENGINE_MIX.hull
		this.exhaust
			.connect(this.tone)
			.connect(filter(ctx, 'peaking', e.body[0], 2.2, 9))
			.connect(filter(ctx, 'peaking', e.body[1], 2.5, 6))
			.connect(shaper)
			.connect(filter(ctx, 'peaking', hullHz, hullQ, hullGain))
			.connect(this.drone)
		// Knock: the combustion bursts of the same loop, heard through the engine deck
		this.knock = silentGain(ctx, out)
		this.exhaust.connect(filter(ctx, 'bandpass', 1500 + 900 * e.diesel, 0.7)).connect(this.knock)

		const brown = start(loop(ctx, noise.brown))
		const white = start(loop(ctx, noise.white))
		this.rumble = silentGain(ctx, out)
		brown.connect(filter(ctx, 'lowpass', 1.6 * e.body[0])).connect(this.rumble)
		// Valves, gears and the cooling fan: a band of noise that every firing shakes (the exhaust loop opens it)
		const shake = ctx.createGain()
		shake.gain.value = 0.35
		this.exhaust.connect(shake.gain)
		this.rattle = silentGain(ctx, out)
		white
			.connect(filter(ctx, 'highpass', ENGINE_MIX.rattleBand[0]))
			.connect(filter(ctx, 'lowpass', ENGINE_MIX.rattleBand[1]))
			.connect(shake)
			.connect(this.rattle)

		this.whineOsc = osc('triangle', 300)
		this.whine = silentGain(ctx, out)
		this.whineOsc.connect(filter(ctx, 'lowpass', 2400)).connect(this.whine)

		// Tracks: the links slap the sprocket and the road wheels one after another (`trackClatter` opens the gate);
		// what is heard is the rattle of the running gear and the steel of the links ringing over it
		const links = ctx.createGain()
		links.gain.value = 0.06
		this.clank = start(loop(ctx, trackClatter(ctx)))
		this.clank.connect(links.gain)
		this.tracks = silentGain(ctx, out)
		white
			.connect(filter(ctx, 'bandpass', trackTone, 1.2))
			.connect(links)
			.connect(this.tracks)
		for (const [ratio, level] of [
			[2.32, 0.5],
			[4.25, 0.3],
		]) {
			const ring = ctx.createGain()
			ring.gain.value = level
			white
				.connect(filter(ctx, 'bandpass', trackTone * ratio, 9))
				.connect(ring)
				.connect(links)
		}
		// The road wheels rolling over the links: a low rumble on the same beat
		const wheels = ctx.createGain()
		wheels.gain.value = 0.35
		this.clank.connect(wheels.gain)
		this.roll = silentGain(ctx, out)
		brown
			.connect(filter(ctx, 'lowpass', ENGINE_MIX.roll.below, 1.2))
			.connect(wheels)
			.connect(this.roll)
		this.squeal = silentGain(ctx, out)
		white.connect(filter(ctx, 'bandpass', 2300 + 600 * e.tracks.squeal, 22)).connect(this.squeal)

		// Moving off and stopping (`ENGINE_MIX.lurch`, `.brake`): played by `update` as envelopes on these two
		this.lurch = silentGain(ctx, out)
		brown.connect(filter(ctx, 'lowpass', 150, 1.4)).connect(this.lurch)
		const snatch = ctx.createGain()
		snatch.gain.value = 0.25
		white
			.connect(filter(ctx, 'bandpass', e.tracks.tone, 2))
			.connect(snatch)
			.connect(this.lurch)
		this.brake = silentGain(ctx, out)
		this.brakeBand = filter(ctx, 'bandpass', ENGINE_MIX.brake.squeal[0], 30)
		white.connect(this.brakeBand).connect(this.brake)

		this.traverse = silentGain(ctx, out)
		// The traverse drive of a heavy turret hums lower than a light one's, and each has a pitch of its own
		const hum = (118 / Math.sqrt(e.level)) * own(0.1)
		osc('sawtooth', hum)
			.connect(filter(ctx, 'bandpass', hum * 4.4, 1.5))
			.connect(this.traverse)
		white.connect(filter(ctx, 'bandpass', 1900, 3)).connect(this.traverse)

		for (const s of this.sources) s.start()
	}

	/** Share of the rev range the engine turns at: it climbs through each gear and drops back on the shift. */
	private revs(throttle: number, move: number): number {
		const e = this.voice
		const pos = move * e.gears
		if (pos > this.gear + 1) this.gear = Math.min(e.gears - 1, Math.floor(pos))
		else if (pos < this.gear - 0.25) this.gear = Math.max(0, Math.floor(pos))
		const inGear = Math.min(1, Math.max(0, pos - this.gear))
		const rolling = move > 0.03 ? 0.22 + 0.78 * inGear : 0
		return Math.min(1, Math.max(rolling, Math.abs(throttle) * ENGINE_MIX.shaftPerLoad))
	}

	/** Targets are handed to the audio thread as exponential approaches (no zipper noise). */
	update(t: number, s: EngineState) {
		const l = this.last
		if (
			l.throttle === s.throttle &&
			l.speed === s.speed &&
			l.maxSpeed === s.maxSpeed &&
			l.turn === s.turn &&
			l.traverse === s.traverse &&
			l.alive === s.alive
		)
			return
		l.throttle = s.throttle
		l.speed = s.speed
		l.maxSpeed = s.maxSpeed
		l.turn = s.turn
		l.traverse = s.traverse
		l.alive = s.alive
		const e = this.voice
		const on = s.alive ? 1 : 0
		const move = Math.min(1, Math.abs(s.speed) / s.maxSpeed)
		if (on && e.tracks.level > 0) this.startStop(t, s.throttle, move)
		const load = Math.min(1, Math.abs(s.throttle) * 0.7 + 0.3 * move)
		const rev = e.electric ? 0.3 + 0.7 * load : this.revs(s.throttle, move)
		const firing = e.idle + (e.max - e.idle) * rev * on
		const tau = ENGINE_MIX.revTime
		const loud = on * e.level * ENGINE_MIX.loudness
		this.exhaust.playbackRate.setTargetAtTime(this.pitch * Math.pow(firing / e.idle, ENGINE_MIX.pitchCurve), t, tau)
		this.tone.frequency.setTargetAtTime(220 + (e.bright - 220) * (0.2 + 0.8 * load) * (0.45 + 0.55 * rev), t, tau)
		this.drone.gain.setTargetAtTime(loud * (0.07 + 0.1 * load), t, tau)
		this.knock.gain.setTargetAtTime(loud * e.diesel * (0.035 + 0.05 * load), t, tau)
		this.rumble.gain.setTargetAtTime(loud * (0.04 + 0.08 * load), t, 0.3)
		this.rattle.gain.setTargetAtTime(
			loud * this.rattles * ENGINE_MIX.rattle * (0.5 + 0.5 * load) * (0.6 + 0.4 * rev),
			t,
			tau,
		)
		this.whineOsc.frequency.setTargetAtTime(e.electric ? 190 + 1150 * move : firing * e.whineRatio, t, tau)
		const strain = e.electric ? move * (0.5 + 0.5 * load) : move * (0.35 + 0.65 * load)
		this.whine.gain.setTargetAtTime(on * e.whine * 0.022 * strain, t, 0.2)
		this.clank.playbackRate.setTargetAtTime((2 + e.tracks.rate * move * (s.maxSpeed / 13)) / LINK_RATE, t, 0.1)
		this.tracks.gain.setTargetAtTime(
			on * e.tracks.level * ENGINE_MIX.tracks * (0.25 + 0.75 * move) * Math.min(1, move * 12),
			t,
			0.15,
		)
		this.roll.gain.setTargetAtTime(on * e.tracks.rumble * ENGINE_MIX.roll.level * move, t, 0.2)
		const turning = Math.min(1, Math.abs(s.turn) / 0.5) * (0.35 + 0.65 * move)
		this.squeal.gain.setTargetAtTime(on * e.tracks.squeal * 0.05 * turning, t, 0.12)
		this.traverse.gain.setTargetAtTime(on * 0.03 * Math.min(1, Math.abs(s.traverse)), t, 0.06)
	}

	/**
	 * The engine comes to life (`ENGINE_MIX.start`): it turns over slowly, catches and flares before it settles. No
	 * starter's whine: a tone there was heard as a toy whistle before every engine.
	 */
	startUp(t: number) {
		const S = ENGINE_MIX.start
		const r = this.exhaust.playbackRate
		r.cancelScheduledValues(t)
		r.setValueAtTime(S.crank, t)
		r.setValueAtTime(S.crank, t + S.time)
		r.linearRampToValueAtTime(S.flare * this.pitch, t + S.time + 0.18)
		r.setTargetAtTime(this.pitch, t + S.time + 0.25, 0.3)
		this.last.throttle = NaN // the next `update` hands the audio thread its own targets again
	}

	/** The lurch of a tracked vehicle moving off and the squeal of its brakes as it stops, no two alike. */
	private startStop(t: number, throttle: number, move: number) {
		const { lurch: L, brake: B } = ENGINE_MIX
		const level = this.voice.tracks.level
		if (move < L.below && Math.abs(throttle) > L.throttle && t - this.lurched > L.again) {
			this.lurched = t
			const g = this.lurch.gain
			g.cancelScheduledValues(t)
			g.setValueAtTime(0, t)
			g.linearRampToValueAtTime(L.level * level * (0.7 + 0.6 * Math.random()), t + 0.05)
			g.setTargetAtTime(0, t + 0.08, 0.14 + 0.1 * Math.random())
		}
		if (move > B.from) this.rolling = true
		else if (this.rolling && move < B.below && Math.abs(throttle) < 0.1) {
			this.rolling = false
			const dur = B.dur[0] + Math.random() * (B.dur[1] - B.dur[0])
			const from = B.squeal[0] + Math.random() * (B.squeal[1] - B.squeal[0])
			this.brakeBand.frequency.cancelScheduledValues(t)
			this.brakeBand.frequency.setValueAtTime(from, t)
			this.brakeBand.frequency.linearRampToValueAtTime(from * (0.82 + 0.1 * Math.random()), t + dur)
			const g = this.brake.gain
			g.cancelScheduledValues(t)
			g.setValueAtTime(0, t)
			g.linearRampToValueAtTime(B.level * this.voice.tracks.squeal * (0.5 + Math.random()), t + 0.06)
			g.setTargetAtTime(0, t + dur * 0.5, dur * 0.25)
			// The hull settles on its springs as the tracks bite
			const thud = this.lurch.gain
			thud.cancelScheduledValues(t)
			thud.setValueAtTime(0, t + dur * 0.6)
			thud.linearRampToValueAtTime(ENGINE_MIX.lurch.level * level * 0.5, t + dur * 0.6 + 0.04)
			thud.setTargetAtTime(0, t + dur * 0.6 + 0.06, 0.1)
		} else if (Math.abs(throttle) > 0.1 && move < B.from) this.rolling = false
	}

	/** Fade out and stop for good (the vehicle is no longer heard). */
	stop(ctx: BaseAudioContext, fade = 0.25) {
		const t = ctx.currentTime
		for (const g of [
			this.drone,
			this.knock,
			this.rumble,
			this.rattle,
			this.whine,
			this.tracks,
			this.squeal,
			this.traverse,
			this.lurch,
			this.brake,
			this.roll,
		])
			g.gain.setTargetAtTime(0, t, fade / 4)
		for (const s of this.sources) s.stop(t + fade * 1.5)
	}
}
