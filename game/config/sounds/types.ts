import type { BANK } from './bank'
// Sounds kept as recipes: numbers measured off a reference recording (`scripts/sound-recipe.mjs`) that the client
// builds the sound from (`client/src/fx/recipeSound.ts`). No recording reaches the game.

/**
 * Where a take's noise spectrum is given: a point every `1/perOctave` octave from `from` Hz (fine enough for the
 * narrow peaks of ringing steel and the gaps between the engine's harmonics). The script's `GRID`.
 */
export const NOISE_GRID = { from: 20, perOctave: 48 } as const

/** One recording as numbers. */
export interface SoundTake {
	/**
	 * The recording it was measured off, in its folder under `sound-refs/`. Kept once the recording is deleted: it
	 * seeds the take's random parts, so changing it changes the sound.
	 */
	file: string
	/** RMS of its steady part (1 = full scale). */
	level: number
	/** The engine's firing rate, Hz: the harmonics are its multiples. */
	f0: number
	/** Amplitude of each multiple of `f0` (the first is `f0` itself), as a share of `level`. */
	harmonics: number[]
	/** The phase of each, rad: with the amplitudes, the shape of the engine's beat. */
	phases: number[]
	/** The rest of it: its RMS, and its spectrum on `NOISE_GRID`, dB under its loudest point. */
	noise: { level: number; spectrum: number[] }
	/**
	 * The narrow lines of ringing steel standing out of the noise: frequency, Hz; height over the noise, dB; width at
	 * half the height, Hz.
	 */
	rings: (readonly [number, number, number])[]
	/**
	 * How the noise over `from` Hz and the rings pulse (the engine's firings, the links turning): pulses per second,
	 * and the shape of one, its level over a period as a share of the mean. Under `from` the noise runs even.
	 */
	beat: { from: number; rate: number; shape: number[] }
	/**
	 * Short uneven bursts of the noise and rings between `from` and `to` Hz over the take: the squeaks of the links, the
	 * rattle of a loose part. The beat's even pulse lays them over every period and loses them, so they are set by ear,
	 * not measured: about `rate` a second at random, each rising at once and dying away over `decay` s, the strongest
	 * `gain` dB over the band's own level.
	 */
	bursts?: { from: number; to: number; rate: number; decay: number; gain: number }
}

/** The sounds of a vehicle's movement: every variant of each, a vehicle picks among them. */
export interface SoundRecipe {
	/** The folder under `sound-refs/` its recordings are in (the sound board plays them beside the recipe). */
	refs: string
	/** Loops: on the move. */
	run: SoundTake[]
	/** Loops: standing with the engine running. */
	idle: SoundTake[]
	/**
	 * The squeaks of its running gear, laid over the loops on the move (`run`). The steady rings a squeak leaves in
	 * the measurement of a loop are taken out of that loop's `rings` by hand, or the squeaks drown in them.
	 */
	squeaks?: SqueakRecipe
	/** × the level of its loops on the move in the game (a recording made at another gain than its class's). */
	runGain?: number
}

/** One squeak of the running gear as numbers (`scripts/squeak-recipe.mjs`): a whistle of steel on steel. */
export interface Squeak {
	/** The recording it was found in (kept once the recording is deleted: it seeds the squeak's trembling), and where, s. */
	file: string
	at: number
	/** Its pitch every `SqueakRecipe.step` s, Hz. */
	freq: number[]
	/** Its amplitude at the same points, as a share of the recording's RMS. */
	amp: number[]
	/** Hz its line is wider than a pure tone's: a rough whistle, not a clean one. */
	width: number
}

/** The squeaks found in a vehicle's loops on the move. */
export interface SqueakRecipe {
	/** The folder under `sound-refs/` they were found in. */
	refs: string
	/** s between two points of a squeak's track. */
	step: number
	/** How many a second the recordings have. */
	rate: number
	squeaks: Squeak[]
}

/**
 * Where a shot's level is kept (`ShotTake.env`): bands a third of an octave apart from 31.5 Hz, the lowest taking
 * everything under it and the highest everything over it. The script's `BANDS`.
 */
export const SHOT_GRID = { from: 31.5, perOctave: 3, count: 28 } as const

/** The broadband start of a shot (`ShotTake.head`): how long, s, and every how long, s. The script's `HEAD`. */
export const SHOT_HEAD = { length: 0.1, step: 0.001 } as const

/** Until when (s) each step (s) holds between two of a shot's points: fine at the blow, coarse along the tail. */
const SHOT_STEPS: readonly (readonly [number, number])[] = [
	[0.02, 0.001],
	[0.1, 0.004],
	[0.5, 0.01],
	[Infinity, 0.04],
]

/** The times, s, a shot of `length` s has its levels at: the script's `shotTimes`. */
export function shotTimes(length: number): number[] {
	const out: number[] = []
	let t = 0
	for (const [until, step] of SHOT_STEPS) {
		for (; t < Math.min(until, length) - 1e-9; t += step) out.push(Math.round(t * 1e4) / 1e4)
	}
	out.push(Math.round(length * 1e4) / 1e4)
	return out
}

/** One gun shot as numbers (`scripts/shot-recipe.mjs`): a blow and a tail of noise, band by band. */
export interface ShotTake {
	/** The recording it was measured off, in its folder under `sound-refs/` (it also seeds the noise). */
	file: string
	/** mm of the gun, from the file's name; null when the name does not say. */
	caliber: number | null
	/** s it lasts. */
	length: number
	/** Where the recording is cut off (most are, at full scale, through the blow): the copy is cut there too. */
	ceiling: number
	/** dB of full scale: the whole recording's RMS, which the copy is brought to. */
	rms: number
	/**
	 * Its level, broadband, every `SHOT_HEAD.step` s from its start for `SHOT_HEAD.length` s, dB of full scale: when the
	 * blow starts and how it rises, finer than the bands can follow (split into bands, a blow spreads before its start).
	 */
	head: number[]
	/**
	 * Per band of `SHOT_GRID`, its RMS at each of `shotTimes(length)`, dB of full scale. With `tones`, only the noise:
	 * their power is taken out of the bands they fall in.
	 */
	env: number[][]
	/** The lines that ring or whine through it (a ricochet), laid over the noise as sines; `step`: s between points. */
	tones?: { step: number; lines: ShotTone[] }
}

/** A tone of a shot (`scripts/shot-recipe.mjs --tones`): a narrow line followed through it, its pitch sliding. */
export interface ShotTone {
	/** s from the shot's start to its first point. */
	at: number
	/** Its pitch at each point, Hz. */
	freq: number[]
	/** Its level at each point, dB of full scale: the amplitude of a sine. */
	level: number[]
}

/**
 * A recipe loaded only when it is first wanted, a chunk of its own (`import()`): the long beds of the weather and the
 * season and the birds, which most battles never play, stay out of the first download.
 */
export type LazyRecipe = () => Promise<ShotRecipe>

/** The sound bank: the battle's measured sounds, a chunk loaded once the sound starts (`loadSoundBank`). */
export type SoundBank = typeof BANK

/** A set of the sound bank, by its key (`BANK`). */
export type BankSet = Exclude<keyof SoundBank, 'guns' | 'moves'>

/** The sound bank, fetched (`BANK`): a chunk of its own. */
export const loadSoundBank = (): Promise<SoundBank> => import('./bank').then((m) => m.BANK)

/** The shots of a set of recordings. */
export interface ShotRecipe {
	/** The folder under `sound-refs/` its recordings are in (the sound board plays them beside the copies). */
	refs: string
	shots: ShotTake[]
}

/**
 * The shot of one gun (`GunDef.sound`): a measured recording (`file` in the set `refs`), made larger or smaller when
 * the gun's calibre is not the recording's (`client/src/fx/shotSound.ts`, `SHOT_SOUND.scale`).
 */
export interface GunSound {
	/** What it is, for the sound board: the gun and the vehicles that carry it. */
	label: string
	/** The set the recording is in: its `ShotRecipe.refs`. */
	refs: string
	/** The recording; `null`: the gun is silent until one is chosen. */
	file: string | null
	/** mm of the gun: a recording of another calibre is scaled to it. */
	caliber: number
}
