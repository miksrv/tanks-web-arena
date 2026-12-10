import { INCOMING_SOUND, type ShotTake } from '@game/config'
import { airCutoff, type At, type Place } from './place'
import { bankTakes, type MakeQueue, ShotMaker, whenSoundBank } from './shotSound'

/** Which whistle a shell coming down has (`INCOMING_SOUND`). */
export type IncomingKind = 'shell' | 'rocket'

// The whistles of shells coming down, played from their recipes (`INCOMING_SOUND.set`, in the sound bank): every one
// made off the main thread once the bank has come (`MakeQueue`), then one of its kind at random, never the same twice running, timed to end as
// the shell gets where it is heard from.

interface Take {
	take: ShotTake
	made: ShotMaker | AudioBuffer
}

export class IncomingSound {
	private takes: Record<IncomingKind, Take[]> | null = null
	private readonly last: Record<IncomingKind, number> = { shell: -1, rocket: -1 }
	private playing = 0
	private readonly out: GainNode

	constructor(
		private readonly ctx: AudioContext,
		mix: AudioNode,
		/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
		private readonly place: Place,
		private readonly queue: MakeQueue,
	) {
		this.out = ctx.createGain()
		this.out.connect(mix)
		// Set to be made as soon as the bank has come, not at the first whistle (made on the spot, a stall)
		whenSoundBank(() => this.all())
	}

	/** The whistles of each kind, set to be made once the sound bank has come: null until then. */
	private all(): Record<IncomingKind, Take[]> | null {
		if (this.takes) return this.takes
		const shots = bankTakes(INCOMING_SOUND.set)
		if (!shots) return null
		const takesOf = (files: readonly string[]) =>
			shots
				.filter((take) => files.includes(take.file))
				.map((take) => {
					const made = new ShotMaker(take, this.ctx.sampleRate)
					this.queue.add(made)
					return { take, made }
				})
		this.takes = { shell: takesOf(INCOMING_SOUND.shell.files), rocket: takesOf(INCOMING_SOUND.rocket.files) }
		return this.takes
	}

	private buffer(t: Take): AudioBuffer {
		if (t.made instanceof ShotMaker) t.made = this.queue.finish(this.ctx, t.made)
		return t.made
	}

	/** A shell of `kind` gets to `at` in `until` s: its whistle, ending then. */
	play(kind: IncomingKind, at: At, until: number) {
		const I = INCOMING_SOUND
		const takes = this.all()?.[kind] ?? []
		const n = takes.length
		if (!n || this.playing >= I.voices) return
		const [v, pan, d] = this.place(at, I[kind].reach)
		if (v <= 0.01) return
		const i = n > 1 ? (this.last[kind] + 1 + Math.floor(Math.random() * (n - 1))) % n : 0
		this.last[kind] = i
		const { ctx } = this
		const buf = this.buffer(takes[i])
		const rate = 1 + I.vary * (Math.random() * 2 - 1)
		// It ends as the shell gets there: started later when it is shorter than the time left, part-way when longer
		const left = buf.duration / rate
		const wait = Math.max(0, until - left)
		const skip = Math.max(0, left - until) * rate
		if (skip >= buf.duration - 0.05) return
		const src = ctx.createBufferSource()
		src.buffer = buf
		src.playbackRate.value = rate
		const air = ctx.createBiquadFilter()
		air.type = 'lowpass'
		air.frequency.value = airCutoff(d, I[kind].reach)
		const gain = ctx.createGain()
		gain.gain.value = v * I[kind].level
		const p = ctx.createStereoPanner()
		p.pan.value = pan
		src.connect(air).connect(gain).connect(p).connect(this.out)
		this.playing++
		src.onended = () => {
			this.playing--
			for (const x of [src, air, gain, p]) x.disconnect()
		}
		// A short rise when it starts part-way, not a click
		const at0 = ctx.currentTime + wait
		if (skip > 0) {
			gain.gain.setValueAtTime(0, at0)
			gain.gain.linearRampToValueAtTime(v * I[kind].level, at0 + 0.03)
		}
		src.start(at0, skip)
	}
}
