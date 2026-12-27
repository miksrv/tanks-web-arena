import type { SoundRecipe, Squeak } from '@game/config'
import { MOVE_SETS } from '@game/config/sounds/move/sets'
import { takeBuffer } from '../fx/recipeSound'
import { addSqueak, squeakLength, squeakLoop, SQUEAK_LEAD } from '../fx/squeakSound'

// The sound board's recordings (`sound-refs/`, played on a context of the board's own, greyed out once deleted) and
// its section of squeaks (`SoundRecipe.squeaks`, at `/sounds.html?squeaks`): each squeak found in the recordings beside
// its copy, alone and over the copy of the movement, and all of them in a row.

/** What the board lends the section: its heading, its rows and buttons, and its player. */
export interface BoardUi {
	heading: (title: string, hint: string) => void
	row: (key: string, title: string, sub: string) => HTMLElement
	button: (label: string, parent: HTMLElement, onClick: (b: HTMLButtonElement) => void) => HTMLButtonElement
	playBuffer: (
		make: (ctx: AudioContext) => Promise<AudioBuffer> | AudioBuffer,
		loopFor?: number,
		through?: (ctx: AudioContext) => AudioNode,
	) => void
}

/** A context of the board's own for the recordings and the takes heard alone, beside the game's `Audio`. */
let refCtx: AudioContext | null = null
let refPlaying: AudioBufferSourceNode | null = null

/**
 * Plays a buffer on the board's own context, stopping the one before; `through` puts a node of its own (a filter)
 * between it and the speakers.
 */
export function playBuffer(
	make: (ctx: AudioContext) => Promise<AudioBuffer> | AudioBuffer,
	loopFor = 0,
	through?: (ctx: AudioContext) => AudioNode,
) {
	const ctx = (refCtx ??= new AudioContext())
	refPlaying?.stop()
	Promise.resolve(make(ctx)).then(
		(buf) => {
			const src = ctx.createBufferSource()
			src.buffer = buf
			src.loop = loopFor > 0
			if (through) src.connect(through(ctx)).connect(ctx.destination)
			else src.connect(ctx.destination)
			src.start()
			if (loopFor > 0) src.stop(ctx.currentTime + loopFor)
			refPlaying = src
		},
		(e: unknown) => alert(`Не удалось сыграть: ${String(e)}`),
	)
}

const recordings = new Map<string, Promise<AudioBuffer>>()

/** A recording of `sound-refs/`, served by the dev server as PCM (`soundRefs` in `vite.config.ts`). */
export function recording(ctx: AudioContext, refs: string, file: string): Promise<AudioBuffer> {
	const url = `/sound-refs/${refs}/${file}`
	let buf = recordings.get(url)
	if (!buf) {
		buf = fetch(url).then(async (res) => {
			if (!res.ok) throw new Error(`${url}: ${res.status} ${await res.text()}`)
			return ctx.decodeAudioData(await res.arrayBuffer())
		})
		buf.catch(() => recordings.delete(url))
		recordings.set(url, buf)
	}
	return buf
}

/** Per folder of `sound-refs/`, the recordings in it (the dev server lists them). */
const listed = new Map<string, Promise<string[]>>()

/**
 * Greys out `buttons` (the ones playing a recording) when the recording is not in `sound-refs/`: a set's recordings
 * are deleted once it is made, its copies stay.
 */
export function needsRecording(refs: string, file: string, ...buttons: HTMLButtonElement[]) {
	let files = listed.get(refs)
	if (!files) {
		files = fetch(`/sound-refs/${refs}/`).then(
			(res) => (res.ok ? (res.json() as Promise<string[]>) : []),
			() => [],
		)
		listed.set(refs, files)
	}
	void files.then((there) => {
		if (there.includes(file)) return
		// Gone (a set's recordings are deleted once it is made): only the copies are left
		for (const b of buttons) b.remove()
	})
}

/** `seconds` of `src` from `from` s on (a loop running over into its start), as a buffer of its own. */
function stretch(ctx: AudioContext, src: AudioBuffer | null, from: number, seconds: number): AudioBuffer {
	const out = ctx.createBuffer(1, Math.round(seconds * ctx.sampleRate), ctx.sampleRate)
	if (!src) return out
	const d = out.getChannelData(0)
	const s = src.getChannelData(0)
	const start = Math.round(from * src.sampleRate)
	for (let i = 0; i < d.length; i++) d[i] = s[(start + i) % s.length]
	return out
}

/** s of the recording heard before and after a squeak. */
const AROUND = 0.25

/** s each button plays: the piece with one squeak over and over, long enough to compare. */
const LOOP = 4

export function buildSqueaks({ heading, row, button, playBuffer }: BoardUi) {
	// One row per squeak set, whoever lays it (the light, medium and heavy tanks lay one set, at different rates)
	const users = new Map<string, { recipe: SoundRecipe & Required<Pick<SoundRecipe, 'squeaks'>>; names: string[] }>()
	for (const [name, r] of Object.entries(MOVE_SETS) as [string, SoundRecipe][]) {
		if (!r.squeaks) continue
		const key = r.squeaks.refs + r.squeaks.squeaks.map((q) => q.file + q.at).join()
		const got = users.get(key)
		if (got) got.names.push(name)
		else users.set(key, { recipe: r as SoundRecipe & Required<Pick<SoundRecipe, 'squeaks'>>, names: [name] })
	}
	if (!users.size) return
	heading(
		'Скрипы',
		'Скрипы ходовой, что звучат в игре, по номерам: у лёгких, средних и тяжёлых танков один набор (у средних и тяжёлых чаще). Каждая кнопка играет 4 секунды: кусок с одним скрипом повторяется по кругу. «Копия» — скрип из рецепта один, «Копия в шуме» — он же поверх звука движения; «Образец» и «Только скрип» — пока лежат записи.',
	)
	for (const { recipe, names } of users.values()) {
		const { squeaks } = recipe
		let n = 0
		const levelOf = (file: string) => (recipe.run.find((t) => t.file === file) ?? recipe.run[0]).level
		const takeOf = (file: string) => recipe.run.find((t) => t.file === file) ?? recipe.run[0]
		for (const sq of squeaks.squeaks) {
			const length = squeakLength(squeaks, sq)
			const lo = Math.min(...sq.freq)
			const hi = Math.max(...sq.freq)
			const mid = sq.freq.reduce((a, f) => a + f, 0) / sq.freq.length
			const sub = `${lo}–${hi} Гц · ${Math.round(length * 1000)} мс${sq.width > 30 ? ' · хриплый' : ''}`
			n++
			const buttons = row(
				`squeak:${recipe.refs}/${sq.file}@${sq.at}`,
				`Скрип №${n} (${names.join(', ')})`,
				`${sq.file}, ${sq.at.toFixed(2)} с · ${sub}${sq.width === 0 ? ' · чистый тон' : ''}`,
			)
			const from = Math.max(0, sq.at - SQUEAK_LEAD - AROUND)
			const seconds = length + 2 * AROUND
			const band = (ctx: AudioContext) => {
				const f = ctx.createBiquadFilter()
				f.type = 'bandpass'
				f.frequency.value = mid
				f.Q.value = mid / Math.max(150, hi - lo + 2 * sq.width)
				return f
			}
			const snippet = (ctx: AudioContext) =>
				recording(ctx, recipe.refs, sq.file).then((rec) => stretch(ctx, rec, from, seconds))
			const copy = (ctx: AudioContext, noise: AudioBuffer | null) => {
				const out = stretch(ctx, noise, from, seconds)
				addSqueak(
					out.getChannelData(0),
					ctx.sampleRate,
					Math.round((sq.at - SQUEAK_LEAD - from) * ctx.sampleRate),
					squeaks,
					sq,
					levelOf(sq.file),
					mulberry(sq),
				)
				return out
			}
			needsRecording(
				recipe.refs,
				sq.file,
				button('Образец', buttons, () => playBuffer(snippet, LOOP)),
				button('Только скрип', buttons, () => playBuffer(snippet, LOOP, band)),
			)
			button('Копия', buttons, () => playBuffer((ctx) => copy(ctx, null), LOOP))
			button('Копия в шуме', buttons, () =>
				playBuffer((ctx) => copy(ctx, takeBuffer(ctx, takeOf(sq.file))), LOOP),
			)
		}
		// The run of each set that lays them, with and without them: is the grating sound a squeak or the loop itself?
		for (const name of names) {
			const set = (MOVE_SETS as Record<string, SoundRecipe>)[name]
			const run = set.run[0]
			const own = set.squeaks
			if (!run || !own) continue
			const buttons = row(
				`squeak:${name}/run`,
				`Ход «${name}»: со скрипами и без`,
				`${run.file}, скрипов ${own.rate.toFixed(1)} в секунду`,
			)
			button('Без скрипов', buttons, () => playBuffer((ctx) => stretch(ctx, takeBuffer(ctx, run), 0, LOOP), LOOP))
			button('Со скрипами', buttons, () =>
				playBuffer((ctx) => {
					const out = stretch(ctx, takeBuffer(ctx, run), 0, LOOP)
					const d = out.getChannelData(0)
					const q = squeakLoop(ctx, own, run.level, LOOP).getChannelData(0)
					for (let i = 0; i < d.length; i++) d[i] += q[i]
					return out
				}, LOOP),
			)
		}
		const take = recipe.run[0]
		const buttons = row(
			`squeak:${recipe.refs}/loop`,
			'Скрипы подряд',
			`скрипы из рецепта вразнобой, ${squeaks.rate} в секунду, как в звуке движения`,
		)
		needsRecording(
			recipe.refs,
			take.file,
			button('Образец', buttons, () => playBuffer((ctx) => recording(ctx, recipe.refs, take.file), LOOP)),
		)
		button('Копия', buttons, () => playBuffer((ctx) => squeakLoop(ctx, squeaks, take.level, LOOP), LOOP))
		button('Копия в шуме', buttons, () =>
			playBuffer((ctx) => {
				const out = stretch(ctx, takeBuffer(ctx, take), 0, LOOP)
				const d = out.getChannelData(0)
				const s = squeakLoop(ctx, squeaks, take.level, LOOP).getChannelData(0)
				for (let i = 0; i < d.length; i++) d[i] += s[i]
				return out
			}, LOOP),
		)
	}
}

/** The same trembling every time a squeak is played. */
function mulberry(sq: Squeak): () => number {
	let seed = Math.round(sq.at * 1000) + sq.file.length
	return () => {
		seed = (seed * 16807) % 2147483647
		return seed / 2147483647
	}
}
