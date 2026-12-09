// The voices of the vehicles: what each engine with its running gear sounds like. Guns need no table: a shot is
// voiced from the gun's calibre, muzzle velocity and muzzle brake.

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
	reach: 140, // m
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

/** A machine gun of the war beyond the map (`AMBIENCE.bursts.guns`). */
export interface FarGun {
	share: number
	rate: readonly [number, number]
	rounds: readonly [number, number]
	tone: readonly [number, number]
}

/**
 * The war beyond the map: guns and machine guns heard from far off, their flashes on the sky behind the mountains,
 * aircraft passing high overhead, the wind. Sound and a look of the browser's own; the battle knows nothing of it.
 */
export const AMBIENCE = {
	guns: {
		every: [4, 13] as const, // s between reports
		// A far report is nearly all under 100 Hz and rolls: up to `bumps` more of it, `gap` s apart, each × `fall`
		roll: { top: 230, thump: 58, bumps: 2, gap: [0.22, 0.5] as const, fall: 0.6 },
		battery: 0.35, // the share of them that are a battery firing…
		volley: [3, 5] as const, // …this many guns…
		apart: [0.22, 0.6] as const, // …this far apart, s
		beyond: [220, 420] as const, // m past the map's edge
		sound: 340, // m/s: the flash first, the report after it…
		maxLag: 4, // …but never later than this, s
		level: [0.15, 0.3] as const,
	},
	bursts: {
		every: [5, 16] as const, // s between far machine-gun bursts
		level: [0.045, 0.09] as const,
		// The machine guns heard, as recordings of far bursts show them (2026-12-08): a slow heavy one that thuds, a
		// medium one, and a fast one that tears. `share` of the bursts, rounds a second, rounds, the tap's pitch, Hz
		guns: [
			{ share: 0.35, rate: [9.5, 10.5], rounds: [4, 8], tone: [520, 800] },
			{ share: 0.4, rate: [12, 17], rounds: [5, 10], tone: [850, 1400] },
			{ share: 0.25, rate: [24, 25], rounds: [5, 17], tone: [1300, 1900] },
		] as readonly FarGun[],
		pause: 0.3, // chance of a break in a burst (the gunner lets go and presses again)
		answer: 0.4, // chance that another gun answers…
		answerIn: [0.5, 1.8] as const, // …this long after, s
	},
	flight: {
		first: [25, 70] as const, // s into a battle before the first aircraft
		every: [60, 140] as const, // s between flights
		// Now and then one or two come over low and fast instead: loud, and the pitch drops as they pass
		low: { chance: 0.3, height: [110, 190] as const, planes: [1, 2] as const, speed: [125, 150] as const },
		planes: [2, 4] as const,
		height: [380, 520] as const, // m over the field
		speed: [95, 120] as const, // m/s
		run: 1500, // m from the middle of the map a flight starts and ends at
		offset: 500, // m to either side of the middle its line may pass
		spacing: 38, // m between the aircraft of a flight
		reach: 1700, // m: heard this far
		level: 0.06,
		note: [84, 104] as const, // Hz, the engines' drone
		color: '#22262b',
		weather: ['clear', 'overcast', 'dawn', 'dusk'] as readonly string[], // none flies in fog, rain or snow
	},
	/** A flash on the sky behind the rim (one sprite a gun), by the weather: brightest in the half-light. */
	flash: {
		size: [520, 300] as const, // m, the glow's width and height
		rise: 0.06, // s
		fade: 0.5, // s
		color: '#ffd8a0',
		level: { clear: 0.22, overcast: 0.45, dawn: 0.7, dusk: 0.8, fog: 0.3, rain: 0.45, snow: 0.35 } as Record<
			string,
			number
		>,
	},
	/** The wind over the field, by the weather (× `level`). */
	// A vehicle on fire, heard within `reach` m: the roar below `roar` Hz, how fast the flames flutter and the
	// crackle snaps (× the speed of the noise that shakes them); a wreck only smoulders (`wreck` × the level)
	fire: { reach: 90, level: 0.5, wreck: 0.3, roar: 380, flutter: 0.0012, snap: 0.006, crackle: 0.05 },
	// Running water, heard within `reach` m of the river's middle: the wash at `wash` Hz and how fast it burbles
	river: { reach: 110, level: 0.16, wash: 1050, burble: 0.0006 },
	// A howitzer or mortar shell coming down within `near` m of the listener is heard for its last `time` s: a
	// whistle falling from the first pitch to the second, Hz
	whistle: { near: 130, time: 1.5, pitch: [2300, 800] as const, level: 0.16 },
	places: 0.25, // s between looks for the nearest fire and the river
	wind: {
		level: 0.05,
		gust: 0.11, // Hz: how fast it swells and drops
		low: [150, 0.45] as const, // the rumble under it: below this, Hz, and its level against the band
		weather: { clear: 0.5, overcast: 0.7, dawn: 0.4, dusk: 0.4, fog: 0.3, rain: 0.8, snow: 1 } as Record<
			string,
			number
		>,
	},
}

/**
 * The music (the only recorded sound in the game, `client/src/assets/music/`): a loop in the garage, and a piece
 * as long as the count before a battle (`MATCH.countdown`), played while the camera flies in to the tank.
 */
export const MUSIC = {
	garage: 0.45, // level of the garage's loop
	countdown: 0.8, // level of the count's piece
	fade: 0.6, // s: the garage's loop fading in (out: with the screen into black, `HUD.transition.out`)
	garageStart: 3, // s into the garage's piece where its first play starts: it opens with three seconds of near silence
	/** s left of the count when the battle's own sounds start to rise (silent before it), full when the battle starts */
	worldFrom: 2,
}
