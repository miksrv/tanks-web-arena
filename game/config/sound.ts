// The sound's numbers: the voices of the vehicles (the old engines, kept for `SOUND_REBUILD.legacy`), the shots
// (`SHOT_SOUND`, from recordings: `GUN_SOUNDS`), movement (`MOVE_SOUND`) and the mix. Hits, the world and the weather
// are in `worldSound.ts`.

/** An engine and the running gear it drives, as the synthesiser hears them. */
export interface EngineVoice {
	cylinders: number
	/** Firing frequency, Hz (rpm / 60 × cylinders / 2; a two-stroke fires every turn), at idle and at full revs. */
	idle: number
	max: number
	/** 0…1: the knock of a diesel on every firing stroke (petrol engines run smooth). */
	diesel: number
	/** 0…1: how unevenly the cylinders fire (the lumpy beat under the note). */
	lope: number
	/** Hz: resonances of the exhaust and the hull the note rings in. */
	body: readonly [number, number]
	/** Hz: how bright the note gets under full load. */
	bright: number
	/** Loudness against the other engines (displacement). */
	level: number
	/** Gear whine: its level and its pitch as a multiple of the firing frequency. */
	whine: number
	whineRatio: number
	/** Petrol-electric drive (Ferdinand): the whine follows the speed, the engines hold their revs. */
	electric?: boolean
	/** Gears the revs climb through on the way to top speed. */
	gears: number
	/** Tracks: loudness of the clatter, its pitch (Hz), links per second at top speed, squeal in a turn. */
	/** …and `rumble`: the low roll of the road wheels over the links (a heavy vehicle's is most of its sound). */
	tracks: { level: number; tone: number; rate: number; squeal: number; rumble: number }
}

const WIDE_TRACKS = { level: 1.3, tone: 1050, rate: 24, squeal: 0.45, rumble: 0.5 } // T-34: loud pin clatter
const HEAVY_TRACKS = { level: 1.15, tone: 780, rate: 16, squeal: 0.6, rumble: 0.9 }
const LIGHT_TRACKS = { level: 0.7, tone: 1400, rate: 28, squeal: 0.3, rumble: 0.15 }
const GERMAN_TRACKS = { level: 0.85, tone: 900, rate: 22, squeal: 0.8, rumble: 0.4 }
const GERMAN_HEAVY_TRACKS = { level: 1.0, tone: 640, rate: 15, squeal: 1.0, rumble: 1 } // interleaved wheels squeal
const WHEELS = { level: 0, tone: 600, rate: 0, squeal: 0, rumble: 0 }

export const ENGINES = {
	/** GAZ-202 petrol six (T-60). */
	gaz: {
		cylinders: 6,
		idle: 32,
		max: 165,
		diesel: 0.2,
		lope: 0.22,
		body: [150, 520],
		bright: 1700,
		level: 0.55,
		whine: 0.5,
		whineRatio: 5.2,
		gears: 4,
		tracks: LIGHT_TRACKS,
	},
	/** Two GAZ sixes in line (T-70, SU-76M). */
	gazTwin: {
		cylinders: 12,
		idle: 62,
		max: 320,
		diesel: 0.2,
		lope: 0.3,
		body: [140, 480],
		bright: 1800,
		level: 0.8,
		whine: 0.5,
		whineRatio: 2.7,
		gears: 4,
		tracks: LIGHT_TRACKS,
	},
	/** ZiS-5 lorry six (BM-13). */
	zis: {
		cylinders: 6,
		idle: 28,
		max: 115,
		diesel: 0.3,
		lope: 0.3,
		body: [130, 430],
		bright: 1400,
		level: 0.6,
		whine: 0.7,
		whineRatio: 6.3,
		gears: 4,
		tracks: WHEELS,
	},
	/** V-2-34 diesel V12, 500 hp (T-34 and the guns on its chassis). */
	v2: {
		cylinders: 12,
		idle: 60,
		max: 180,
		diesel: 0.85,
		lope: 0.32,
		body: [140, 250],
		bright: 1100,
		level: 1.2,
		whine: 0.25,
		whineRatio: 3.4,
		gears: 4,
		tracks: WIDE_TRACKS,
	},
	/** V-2K / V-2-IS, 600 hp, pulling 45 tonnes (KV, IS and their guns). */
	v2Heavy: {
		cylinders: 12,
		idle: 55,
		max: 200,
		diesel: 0.95,
		lope: 0.38,
		body: [78, 250],
		bright: 950,
		level: 1.35,
		whine: 0.35,
		whineRatio: 2.9,
		gears: 5,
		tracks: HEAVY_TRACKS,
	},
	/** Maybach HL 62 / HL 66 petrol six (Pz. II, Luchs, Wespe). */
	maybachSix: {
		cylinders: 6,
		idle: 40,
		max: 150,
		diesel: 0.12,
		lope: 0.18,
		body: [160, 560],
		bright: 1900,
		level: 0.55,
		whine: 0.7,
		whineRatio: 5.6,
		gears: 5,
		tracks: LIGHT_TRACKS,
	},
	/** Praga EPA six (Marder III on the 38(t) chassis). */
	praga: {
		cylinders: 6,
		idle: 36,
		max: 130,
		diesel: 0.2,
		lope: 0.28,
		body: [135, 470],
		bright: 1600,
		level: 0.58,
		whine: 0.6,
		whineRatio: 6,
		gears: 5,
		tracks: LIGHT_TRACKS,
	},
	/** Opel lorry six on a half-track (Panzerwerfer 42). */
	opel: {
		cylinders: 6,
		idle: 34,
		max: 150,
		diesel: 0.2,
		lope: 0.25,
		body: [145, 500],
		bright: 1500,
		level: 0.55,
		whine: 0.6,
		whineRatio: 5.8,
		gears: 5,
		tracks: { level: 0.5, tone: 1300, rate: 26, squeal: 0.2, rumble: 0.15 },
	},
	/** White 160AX petrol six of the M3 half-track (T48). */
	white: {
		cylinders: 6,
		idle: 33,
		max: 150,
		diesel: 0.22,
		lope: 0.24,
		body: [140, 460],
		bright: 1550,
		level: 0.6,
		whine: 0.65,
		whineRatio: 5.5,
		gears: 4,
		tracks: { level: 0.45, tone: 900, rate: 24, squeal: 0.15, rumble: 0.1 }, // rubber band tracks
	},
	/** GM 6046: two two-stroke diesel sixes with blowers (M4A2 Sherman), a high even howl over a diesel rattle. */
	gm6046: {
		cylinders: 12,
		idle: 85,
		max: 400,
		diesel: 0.6,
		lope: 0.2,
		body: [125, 430],
		bright: 1800,
		level: 0.8,
		whine: 0.7,
		whineRatio: 2.2,
		gears: 5,
		tracks: { level: 0.75, tone: 700, rate: 20, squeal: 0.3, rumble: 0.35 }, // rubber-block tracks
	},
	/** Maybach HL 120 petrol V12, 300 hp (Pz. III, Pz. IV and everything built on them). */
	hl120: {
		cylinders: 12,
		idle: 80,
		max: 260,
		diesel: 0.14,
		lope: 0.16,
		body: [125, 420],
		bright: 1700,
		level: 0.9,
		whine: 0.75,
		whineRatio: 3.1,
		gears: 6,
		tracks: GERMAN_TRACKS,
	},
	/** Maybach HL 210 / HL 230 petrol V12, 650–700 hp (Tiger, Panther, Sturmtiger): a smooth howl. */
	hl230: {
		cylinders: 12,
		idle: 80,
		max: 300,
		diesel: 0.1,
		lope: 0.12,
		body: [105, 360],
		bright: 1900,
		level: 0.95,
		whine: 1,
		whineRatio: 2.6,
		gears: 7,
		tracks: GERMAN_HEAVY_TRACKS,
	},
	/** Two HL 120 driving generators and electric motors (Ferdinand). */
	porsche: {
		cylinders: 12,
		idle: 110,
		max: 215,
		diesel: 0.14,
		lope: 0.22,
		body: [115, 400],
		bright: 1500,
		level: 0.95,
		whine: 1.6,
		whineRatio: 0,
		electric: true,
		gears: 1,
		tracks: GERMAN_HEAVY_TRACKS,
	},
} satisfies Record<string, EngineVoice>

export type EngineId = keyof typeof ENGINES

/** How the engines of the tanks around the listener are mixed. */
export const ENGINE_MIX = {
	voices: 3, // nearest running engines heard besides the listener's own
	reach: 180, // m
	// Another vehicle as far as this from the listener is as loud as the listener's own; farther, it falls by 6 dB
	// with every doubling of the distance (and fades out over the last quarter of `reach`)
	near: 10, // m
	level: 0.9, // against the listener's own engine
	revTime: 0.16, // s: how fast the revs follow the driver
	shaftPerLoad: 0.5, // revs a floored throttle adds over what the gear gives (standing start, climbing)
	/**
	 * What every engine shares, set against a recording of a tank engine (2026-12-08): it is loud, it beats (every
	 * other firing is the stronger one, so the ear hears half the firing rate as a putter), its weight sits at
	 * 60–130 Hz whatever the revs, it rises in pitch far less than its revs do, and a rattle of valves and gears
	 * reaches all the way up.
	 */
	loudness: 1.25, // × every engine's exhaust, knock and rumble
	beat: 0.4, // how much stronger and weaker the firings are in turn (0 = an even hum)
	pitchCurve: 0.55, // the note rises as the revs to this power: 3.75 × the revs is 2.1 × the pitch
	hull: [92, 1.1, 9] as const, // the steel box around it: a resonance at Hz, its Q and its gain, dB
	rattle: 0.09, // level of the mechanical rattle (× the engine's own level), shaken by every firing
	rattleBand: [700, 5200] as const, // Hz
	// A vehicle moving off lurches (a thud of the drive taking up, the links snatching tight) and one stopping
	// squeals on its brakes and settles: `from` and `below` are shares of its top speed
	lurch: { level: 0.16, throttle: 0.5, below: 0.04, again: 1.5 },
	brake: { level: 3, from: 0.3, below: 0.07, squeal: [1900, 3400] as const, dur: [0.35, 0.8] as const },
	// No two vehicles sound alike, even of one type: each gets its own pitch, track pitch and rattle (± these)
	own: { pitch: 0.06, tracks: 0.12, rattle: 0.35 },
	roll: { level: 0.5, below: 95 }, // the road wheels' rumble: its level (× the tracks' `rumble`) and its top, Hz
	// The player's engine comes to life as the battle opens: it turns over at `crank` × its idle for `time` s,
	// catches and flares to `flare` × before it settles
	start: { crank: 0.6, time: 0.45, flare: 1.35 },
	tracks: 0.24, // level of the track clatter (× the vehicle's own): heard from a crawl, as loud as the engine at speed
	swell: 0.45, // the firings rise and fall over every six of them: the notes a recording shows beside the main one
}

/** A cannon shot. */
export const GUN_SOUND = {
	refCaliber: 85, // mm: the gun every size factor is measured against
	sound: 340, // m/s: distant shots and explosions are heard this late…
	maxLag: 1.6, // …but never later than this, s
	crackFrom: 250, // m/s: muzzle velocity with no supersonic crack; a full crack at `crackFull`
	crackFull: 900,
	autoCaliber: 30, // mm: smaller guns are automatic cannons (a short dry bark, no case clatter)
	// Set against recordings of tank guns (2026-12-08): a report is a dense block a quarter of a second long, and
	// guns differ most at 120–500 Hz (a long fast gun barks there, a short one only booms)
	hold: 0.21, // s the thump keeps its weight on the reference gun before it dies away
	voice: { level: 3.2, dur: 0.16, freq: [210, 340] as const }, // the barrel's bark: Hz from a slow gun to a fast one
	blastHp: 760, // a vehicle of this many hit points goes up with the reference blast; a heavier one lower and louder
	weight: 4.2, // level of the low band of noise that is the weight of a report (a held tone there rings like a drum)
	// The opening of a report is dull, as a far gun's is (the user's ear, 2026-12-08: it was too ringing): its
	// layers are this much lower than they were written, and come in over `attack` s, not at once
	onset: { top: 0.55, attack: 0.006 },
	crack: 0.8, // level of the crack and of the tearing top of the blast
	bigBite: 0.5, // × the size factor: the least crack and bark of a gun, whatever its velocity (KV-2: 0.9 of the full)
	thumpFloor: 70, // Hz: no gun's thump starts lower (what an ordinary speaker still plays)
	// A rocket leaving its rail: the howl's band, Hz (it swells over `swell` s and lasts about `howl` s); rockets
	// less than `salvoGap` s apart are one salvo, and only its first one cracks
	rocket: { pitch: [1500, 420] as const, swell: 0.09, howl: 1.7, salvoGap: 0.35 },
	howitzerCrackle: 1.6, // × more of the tearing top of the blast on a howitzer, which has no crack of its own
	vary: { pitch: 0.08, mix: 0.2, tail: 0.25 }, // ± of every shot: pitch, the balance of its layers, the tail
}

/**
 * The music (the only recorded sound in the game, `client/src/assets/music/`): a loop in the garage, and a piece
 * as long as the count before a battle (`MATCH.countdown`), played while the camera flies in to the tank.
 */
export const MUSIC = {
	garage: 0.45, // level of the garage's loop
	countdown: 0.8, // level of the count's piece
	fade: 0.6, // s: the garage's loop fading in (out: with the screen into black, `HUD.transition.out`)
	retry: 0.5, // s before a refused start of the garage's loop is tried again
	garageStart: 3, // s into the garage's piece where its first play starts: it opens with three seconds of near silence
	/** s left of the count when the battle's own sounds start to rise (silent before it), full when the battle starts */
	worldFrom: 2,
}

/**
 * The sounds are being made anew, a group at a time, from recipes measured off reference recordings
 * (`scripts/sound-recipe.mjs`, `game/config/sounds/`). Until a group is made it is silent: the old procedural sounds
 * are kept but off. `legacy: true` brings them all back, the old engines in place of the new.
 */
export const SOUND_REBUILD = {
	legacy: false,
	/**
	 * Old sounds the user kept (2026-12-09), heard whatever `legacy` is: the guns far beyond the map (`farGun`), the
	 * machine guns far off (`farBurst`), the birds leaving their cover (`wings`) and a flight of aircraft overhead
	 * (`drone`).
	 */
	kept: ['farGun', 'farBurst', 'wings', 'drone'] as readonly KeptSound[],
}

/** An old sound that can be kept (`SOUND_REBUILD.kept`). */
export type KeptSound = 'farGun' | 'farBurst' | 'wings' | 'drone'

/**
 * How a gun's shot is played (`GUN_SOUNDS`, `Audio.gun`): heard up to `reach` m, as loud as `level` × the size of
 * the gun (`size`: from `size[0]` for the smallest to 1 at `size[1]` mm and on). A rocket of a salvo is brought to
 * `salvo` dB RMS whatever its recording's level (the launch recordings differ by 9 dB, and a salvo's rockets follow
 * each other): a little under a heavy hit (`HIT_SOUND`), so a salvo never drowns the bursts around the listener.
 * A recording of another calibre than the gun's is scaled (`scale`): × (gun / recording)^`time` as long, and its
 * spectrum moved down by × (gun / recording)^`pitch` (a larger gun is lower and longer).
 */
export const SHOT_SOUND = {
	reach: 1000,
	level: 0.6, // 1 until the playtest of 2026-12-09: the shots drowned the background (the war beyond the map, the engines)
	size: [0.55, 85] as const,
	salvo: -16,
	scale: { time: 0.5, pitch: 0.5 },
}

/**
 * How a vehicle's movement is played from its recipe, in two layers. The engine (the idle recording) runs all the
 * time: an open throttle, the speed and a turn on the spot raise its revs (pitch and level), and they fall back as the
 * vehicle stops. Over it the tracks (the run recording): silent standing, heard from the first metre, their beat and
 * level rising with the speed, and running in a turn on the spot too. Shares of speed are of the vehicle's top speed.
 */
export const MOVE_SOUND = {
	level: 0.3, // the whole, × the recordings' own level, in the mix (0.45 until the heavy and medium sets came in)
	engine: {
		level: 1.3, // × `level`
		pitch: [1, 1.7] as const, // at idle and at full revs, × the recording
		gain: [1, 1.5] as const, // its level at idle and at full revs
		spool: [0.35, 0.8] as const, // s: how fast the revs climb and fall back
		// What raises the revs, each as a share of full revs: an open throttle, the speed, a turn on the spot
		revs: { throttle: 0.55, speed: 0.6, turn: 0.6 },
	},
	tracks: {
		level: 1, // × `level`
		// The links' beat at a crawl and at top speed, × the recording: kept narrow, as it moves the ringing steel too
		pitch: [0.85, 1.05] as const,
		gain: [0.35, 1] as const, // their level at a crawl and at top speed (silent standing)
		turn: 0.4, // a turn on the spot runs the tracks as at this share of top speed
		turnRate: 0.6, // rad/s of hull turn that is a full turn on the spot
		follow: 0.12, // s: how fast they follow the speed
		// dB the squeaks are raised over the tracks in the game: the engine's own layer over them hides them more than
		// in the recording, where the engine is inside the same sound
		squeaks: 6,
		squeakLoop: 5.3, // s of squeaks before they repeat: not the tracks' loop, so the two do not repeat together
	},
	own: 0.04, // every vehicle's pitch of its own, ± (two of one kind are not one sound twice)
	/**
	 * The turret's traverse drive, made, not measured (no recording yet; the old sound's recipe, 2026-12-10): the
	 * motor's hum, a sawtooth at `hum` Hz by the vehicle's class (a heavy turret lower) through a band at × `band`, and
	 * the whine of the gears, noise in a band at `whine` Hz (× `q`); × `level` and the share of top traverse speed, its
	 * pitch from `pitch[0]` to `pitch[1]` × with it; `follow` s to follow.
	 */
	traverse: {
		level: 0.3, // × `level` (0.06 until 2026-12-10: barely heard under the engine)
		hum: { light: 150, medium: 125, heavy: 100, td: 115, spg: 130 } as Record<string, number>,
		band: 4.4,
		whine: 1900,
		q: 3,
		whineLevel: 0.6, // × the hum's
		pitch: [0.85, 1.15] as const,
		follow: 0.06,
	},
}
