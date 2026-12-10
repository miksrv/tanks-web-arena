import { HARD_HITS } from './sounds/hardHits'
import { INCOMING } from './sounds/incoming'
import { ARMOR_HITS } from './sounds/armorHits'
import { BIRDSONG } from './sounds/birdsong'
import { BUILDING_HITS } from './sounds/buildingHits'
import { FIRE } from './sounds/fire'
import { RADIO } from './sounds/radio'
import { RAIN } from './sounds/rain'
import { RELOADED } from './sounds/reloaded'
import { RICOCHETS } from './sounds/ricochets'
import { SOFT_HITS } from './sounds/softHits'
import { TREE_FALLS } from './sounds/treeFalls'
import { WATER_HITS } from './sounds/waterHits'
import type { ShotRecipe } from './sounds/types'
import { WINTER } from './sounds/winter'
import type { GunDef } from './types'

// The sounds of a battle's shells and of the world around it, made from the user's recordings: ricochets, shells
// coming down and bursting, striking armour and buildings, trees falling, a fire, the radio. The guns, the movement
// and the rest are in `sound.ts`.

/**
 * The radio opening for a quick command of the player's side (the Q ring of signals, `TeamSignals`): the measured
 * chatter (`set`, `Radar03_loop.wav`), heard in the player's own tank as loud as `level`, never again within `gap` s
 * (a burst of signals is one opening of the radio).
 */
export const RADIO_SOUND = { set: RADIO, level: 0.5, gap: 0.6 }

/**
 * The player's gun loaded again (`Audio.reloaded`, for a reload of `CONTROLS.reloadCueMin` s or more): the user's
 * recording (`bmbreal4.wav`, 2026-12-10), heard in the player's own tank, × `level`, ± `vary` in pitch.
 */
export const RELOADED_SOUND = { set: RELOADED, level: 1.4, vary: 0.04 } // level 0.6 until 2026-12-10: barely heard

/**
 * The whistle of a shell coming down (`client/src/app/incoming.ts`), only for fire that is not direct: an SPG's
 * howitzer shell (`shell`), a rocket launcher's rockets and the Sturmtiger's rocket mortar round (`rocket`). It is
 * heard only near where the shell passes closest to the listener (mostly where it lands), and ends as it gets there:
 * one of the kind's recordings (`files` of `set`), never the same twice running, as loud as `level` and heard up to
 * `reach` m. The howitzer's shell is heard farther, the rockets louder. Its pitch is rolled within ± `vary`; at most
 * `voices` are heard at once (a salvo).
 */
export const INCOMING_SOUND = {
	set: INCOMING,
	shell: {
		files: ['messilesTr01.wav', 'messilesTr02.wav', 'messilesTr03.wav', 'cannonTr08.wav'],
		reach: 70,
		level: 1,
	},
	rocket: { files: ['cannonTr09.wav', 'cannonTr10.wav'], reach: 45, level: 1.4 },
	vary: 0.04,
	voices: 4,
}

/**
 * A tank's or a tank destroyer's shell going through a vehicle's armour (`Audio.hit`), the user's recordings
 * (2026-12-10): an AP or APCR shell (`ap`) or an HE one (`he`), × `level`, heard up to `reach` m; lower for a bigger
 * shell, as `WALL_HIT_SOUND`. Heard alone: the burst (`HIT_SOUND`) over it is off (`CombatFeedback.pierced`). A howitzer's, a rocket's or the
 * Sturmtiger's shell (`hitKind` 'hard') has only its own burst; one the armour held, with no ricochet, the ricochets'
 * clang.
 */
export const ARMOR_HIT_SOUND = {
	set: ARMOR_HITS,
	ap: 'armorhit1.wav',
	he: 'armorhit2.wav',
	reach: 300,
	level: 0.7,
	caliber: 76,
	pitch: 0.3,
	rate: [0.75, 1.3] as const,
	vary: 0.06,
}

/**
 * A vehicle going up (`Tank.onDestroyed`), the user's choice (2026-12-10): the bursts of the shells (`HIT_SOUND`), a
 * tank's (`soft`) as for a shell of `caliber` mm × the vehicle's size (a heavy one lower and louder); its ammunition
 * going up, a howitzer's (`hard`) over it as of `rack` mm × the size, `rackAfter` s later. The shell that killed it
 * is heard as this, not as its blow on the armour (`ARMOR_HIT_SOUND`).
 */
export const TANK_BLAST_SOUND = { caliber: 100, rack: 150, rackAfter: 0.12 }

/**
 * A shell striking a building or a bridge (`Impact.wall`), whatever the shell (the user, 2026-12-10): the measured
 * blow on stone and timber (`set`), heard up to `reach` m; lower for a bigger shell (× (`caliber` / its) ^ `pitch`,
 * within `rate`) and a little different each time (± `vary`). An HE shell's burst (`HIT_SOUND`) comes over it.
 */
export const WALL_HIT_SOUND = {
	set: BUILDING_HITS,
	reach: 400,
	level: 0.6,
	caliber: 76,
	pitch: 0.3,
	rate: [0.75, 1.3] as const,
	vary: 0.06,
}

/**
 * A shell coming down in water, whatever the shell (the user's recording `explwaterfar1.wav`, 2026-12-10): heard
 * instead of its burst (`HIT_SOUND`), up to `reach` m, lower for a bigger shell, as `WALL_HIT_SOUND`.
 */
export const WATER_HIT_SOUND = {
	set: WATER_HITS,
	reach: 500,
	level: 0.6,
	caliber: 76,
	pitch: 0.3,
	rate: [0.7, 1.3] as const,
	vary: 0.06,
}

/**
 * A tree or a telegraph pole coming down (`Props.onFell`): the measured crack, swish and thud (`set`), heard up to
 * `reach` m; a bigger tree lower (× its scale ^ −`pitch`, within `rate`), ± `vary`.
 */
export const FALL_SOUND = {
	set: TREE_FALLS,
	reach: 250,
	level: 0.7,
	pitch: 0.3,
	rate: [0.8, 1.25] as const,
	vary: 0.08,
}

/**
 * A burning vehicle's fire, the nearest one (`Ambience`): the measured recording (`set`, 15.6 s) made into a loop
 * of its steady middle (`trim` s off each end, the seam crossfaded over `seam` s), heard up to `reach` m, × `level`
 * and the fire's strength; `glide` s to follow the nearest fire's distance and side.
 */
export const FIRE_SOUND = { set: FIRE, reach: 90, level: 0.7, trim: 1, seam: 0.6, glide: 0.3 }

/**
 * A bed of the weather or the season, heard everywhere on the map (`WeatherBed`): the measured recordings (`set`), one
 * at random after another (never the same twice running), each without `trim` s at its ends, the next coming in over
 * the last `seam` s of the one before, each brought to the set's mean RMS; × `level`, `glide` s to come and go.
 */
export interface BedSound {
	set: ShotRecipe
	level: number
	trim: number
	seam: number
	glide: number
}

/** The rain, on a map where it rains (the user's recordings, 2026-12-10). */
export const RAIN_SOUND: BedSound = { set: RAIN, level: 0.35, trim: 0.4, seam: 1, glide: 1.5 }

/**
 * Birds singing around the listener (`BirdSong`), the user's recordings of single calls (2026-12-10): in spring,
 * summer and autumn (`seasons`) with no rain or snow (`quiet`), one call at random every `gap` s (from the first to
 * the second, at random), somewhere `near` m away on any side, heard up to `reach` m, × `level`, each brought to the
 * set's mean RMS, ± `vary` in pitch; in fog (`fog`) the calls come `fog.gap` × as seldom and × `fog.level` as loud.
 */
export const BIRDSONG_SOUND = {
	set: BIRDSONG,
	seasons: ['spring', 'summer', 'autumn'] as readonly string[],
	quiet: ['rain', 'snow'] as readonly string[],
	gap: [2, 7] as const,
	near: [25, 110] as const,
	reach: 160,
	level: 0.6,
	vary: 0.06,
	fog: { gap: 2.5, level: 0.5 },
}

/** How much the birds sing (`BIRDSONG_SOUND`) on a map of `season` and `weather`: 1, less in fog, 0 none. */
export function birdsongShare(season: string, weather: string): number {
	const B = BIRDSONG_SOUND
	if (!B.seasons.includes(season) || B.quiet.includes(weather)) return 0
	return weather === 'fog' ? 1 / B.fog.gap : 1
}

/** The winter's wind and stillness, on a winter map, whatever its weather (likewise). */
export const WINTER_SOUND: BedSound = { set: WINTER, level: 0.5, trim: 1, seam: 2.5, glide: 2 }

/**
 * How a ricochet is heard (`Audio.hit`): one of the measured ones (`set`) at random, never the same twice running,
 * heard up to `reach` m, as loud as `level`. Its pitch is rolled within ± `vary` (no two alike) and set by the shell:
 * × (`refCaliber` / calibre)^`caliberPitch`, a heavier one whirring off lower, kept within `pitchRange`.
 */
export const RICOCHET_SOUND = {
	set: RICOCHETS,
	reach: 120, // m: closer than the engines (`ENGINE_MIX.reach`), which are closer than the shots (`SHOT_SOUND.reach`)
	level: 0.8,
	vary: 0.08,
	refCaliber: 76,
	caliberPitch: 0.25,
	pitchRange: [0.8, 1.25] as const,
}

/** Which hits a gun's shells make (`HIT_SOUND`). */
export type HitKind = 'hard' | 'soft'

/** Heavy fire (SPGs, rocket launchers, the Sturmtiger) lands `hard`; the tanks' guns `soft`. */
export function hitKind(gun: Pick<GunDef, 'howitzer' | 'salvo' | 'mortar'>): HitKind {
	return gun.howitzer || gun.salvo !== undefined || gun.mortar ? 'hard' : 'soft'
}

/**
 * Where a shell lands or strikes (a vehicle, the ground, a building; not a ricochet, which has its own), by the kind
 * of its gun (`hitKind`): one of the kind's recordings at random, never the same twice running, taken as the hit of
 * a `caliber` mm shell and played × (that / the gun's calibre)^`scale` as fast (a larger one lower and longer, as
 * `SHOT_SOUND.scale` does to a shot), kept within `rate`, rolled within ± `vary`. Heard up to `reach` m, as loud as
 * `level` × the size of the gun (`size`, as `SHOT_SOUND.size`).
 */
export const HIT_SOUND = {
	hard: { set: HARD_HITS, caliber: 150 },
	soft: { set: SOFT_HITS, caliber: 76 },
	reach: 600, // m: closer than the shots, farther than the engines
	level: 0.6, // 1 until the playtest of 2026-12-09, likewise
	size: [0.55, 85] as const,
	scale: 0.5,
	rate: [0.6, 1.5] as const,
	vary: 0.05,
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
		level: [0.24, 0.48] as const, // [0.15, 0.3] until 2026-12-10: the user wanted them louder
	},
	bursts: {
		every: [5, 16] as const, // s between far machine-gun bursts
		level: [0.072, 0.144] as const, // [0.045, 0.09] until 2026-12-10, likewise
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
	// A vehicle on fire, heard within `reach` m: the roar below `roar` Hz, how fast the flames flutter and the
	// crackle snaps (× the speed of the noise that shakes them); a wreck only smoulders (`wreck` × the level)
	fire: { reach: 90, level: 0.5, wreck: 0.3, roar: 380, flutter: 0.0012, snap: 0.006, crackle: 0.05 },
	// Running water, heard within `reach` m of the river's middle: the wash at `wash` Hz and how fast it burbles
	river: { reach: 110, level: 0.16, wash: 1050, burble: 0.0006 },
	// A howitzer or mortar shell coming down within `near` m of the listener is heard for its last `time` s: a
	// whistle falling from the first pitch to the second, Hz
	whistle: { near: 130, time: 1.5, pitch: [2300, 800] as const, level: 0.16 },
	places: 0.25, // s between looks for the nearest fire and the river
	/** The wind over the field, by the weather (× `level`). */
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
