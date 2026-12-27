import type { GunSound, ShotRecipe, ShotTake } from './types'

// Every gun's shot. The sound belongs to the gun, not the vehicle: a vehicle given another gun sounds like that gun.
// A gun takes the recording of its own calibre, else the nearest, scaled to its calibre. A new gun: add it here
// (the type checker asks for every gun of `GUNS` and every one-off gun's factory call), listen to it on the board.

/** The measured sets the guns take their recordings from, by their `refs` (`BANK.guns`, `scripts/shot-recipe.mjs`). */
const CANNONS = { refs: 'Tank_Cannons' }
const LAUNCHES = { refs: 'Launches' }
const SHOTS = { refs: 'Shots' }

const cannon = (label: string, caliber: number, from: number): GunSound => ({
	label,
	refs: CANNONS.refs,
	file: `TCannon${from}mm.wav`,
	caliber,
})
const launch = (label: string, caliber: number, file: string, refs = LAUNCHES.refs): GunSound => ({
	label,
	refs,
	file,
	caliber,
})

export const GUN_SOUNDS = {
	// Autocannons: under the smallest recording, so the 40 mm made smaller
	tnsh: cannon('20 mm TNSh: T-60', 20, 40),
	// [air] vya23: cannon('23 mm VYa-23: Il-2', 23, 40),
	// [air] mg151: cannon('2 cm MG 151/20: Ju 87', 20, 40),
	m2hb: cannon('12.7 mm M2HB, the M45 mount: M17', 13, 40),
	kwk30: cannon('2 cm KwK 30: Pz. II', 20, 40),
	flak38: cannon('2 cm Flakvierling 38: Wirbelwind', 20, 40),
	kwk38t: cannon('3.7 cm KwK 38(t): Pz. 38(t)', 37, 40),
	qf2: cannon('40 mm 2-pounder: Valentine', 40, 40),
	k20: cannon('45 mm 20-K: T-70, BT-7', 45, 45),
	kwk38: cannon('5 cm KwK 38 L/42: Luchs', 50, 50),
	kwk39: cannon('5 cm KwK 39 L/60: Pz. III J', 50, 50),
	m1: cannon('57 mm M1: SU-57', 57, 55),
	m3: cannon('75 mm M3: Sherman', 75, 75),
	kwk40l43: cannon('7.5 cm KwK 40 L/43: Pz. IV G', 75, 75),
	kwk40: cannon('7.5 cm KwK 40 / StuK 40: Pz. IV, StuG III, KV-1 753(r)', 75, 75),
	kwk42: cannon('7.5 cm KwK 42 L/70: Panther', 75, 75),
	kt28: cannon('76 mm KT-28: T-28', 76, 75),
	f34: cannon('76 mm F-34 / ZiS-5: T-34-76, KV-1, KV-1S', 76, 75),
	pak36r: cannon('7.62 cm Pak 36(r): Marder III', 76, 75),
	zis3sh: cannon('76 mm ZiS-3Sh: SU-76', 76, 75),
	d5: cannon('85 mm D-5S / ZiS-S-53: SU-85, T-34-85', 85, 85),
	kwk36: cannon('8.8 cm KwK 36: Tiger', 88, 85),
	pak43: cannon('8.8 cm Pak 43: Nashorn, Ferdinand', 88, 85),
	d10: cannon('100 mm D-10S: SU-100', 100, 100),
	stuh42: cannon('10.5 cm StuH 42: StuH 42', 105, 100),
	lefh18: cannon('10.5 cm leFH 18/2: Wespe', 105, 100),
	d25: cannon('122 mm D-25T: IS-2', 122, 120),
	m30: cannon('122 mm M-30S: SU-122', 122, 120),
	// Over the largest cannon recording: the 135 mm made larger
	sfh18: cannon('15 cm sFH 18/1: Hummel', 150, 135),
	m10: cannon('152 mm M-10T: KV-2', 152, 135),
	ml20: cannon('152 mm ML-20S: SU-152, ISU-152', 152, 135),
	// The rocket mortar: the heavy shot of the first set (`Shots/300mm.wav`), made larger
	rw61: { label: '38 cm RW 61 rocket mortar: Sturmtiger', refs: SHOTS.refs, file: '300mm.wav', caliber: 380 },
	// The siege mortar: the same heavy shot, made larger still
	karl: { label: '60 cm Gerät 040 siege mortar: Karl', refs: SHOTS.refs, file: '300mm.wav', caliber: 600 },
	// Rocket launchers: one launch per rocket of a salvo
	nebelwerfer: launch('15 cm Panzerwerfer 42: Pz. Werfer', 150, 'Nibelwerfer01.wav'),
	bm13: launch('132 mm M-13 rockets: BM-13', 132, 'katusha.wav', CANNONS.refs),
} satisfies Record<string, GunSound>

export type GunSoundId = keyof typeof GUN_SOUNDS

/**
 * The measured shot a gun's sound is made from (before it is scaled to the gun's calibre), out of `sets` (the sound
 * bank's `guns`); null: none.
 */
export function gunTake(sound: GunSound, sets: readonly ShotRecipe[]): ShotTake | null {
	if (!sound.file) return null
	const set = sets.find((s) => s.refs === sound.refs)
	return set?.shots.find((s) => s.file === sound.file) ?? null
}
