import type { GunSoundId } from './sounds/gunSounds'
import type { GunDef } from './types'

/** What a gun's barrel and shell give wherever it is mounted: the rest (loading, laying, traverse) is the vehicle's. */
export interface Ballistics {
	sound: GunSoundId // its shot: the gun's key in `GUNS` (`GUN_SOUNDS`)
	caliber: number // mm
	pen: number // mm at 100 m with the stock shell
	dmg: number // hp per penetrating hit
	shellSpeed: number // m/s
}
const gun = (caliber: number, pen: number, dmg: number, shellSpeed: number): Omit<Ballistics, 'sound'> => ({
	caliber,
	pen,
	dmg,
	shellSpeed,
})

/**
 * The direct-fire guns, one entry per barrel: a gun carried by several vehicles (the 75 mm KwK 40 of the Pz. IV, the
 * StuG III and the captured KV-1) is balanced here once. Howitzers, rocket launchers and the rocket mortar are one of
 * a kind and keep their numbers in their vehicle's file.
 */
const BARRELS = {
	// USSR and Lend-Lease
	tnsh: gun(20, 35, 14, 815), // 20 mm TNSh: T-60
	k20: gun(45, 62, 55, 760), // 45 mm 20-K: T-70, BT-7
	kt28: gun(76, 50, 115, 380), // 76 mm KT-28: T-28
	f34: gun(76, 86, 115, 660), // 76 mm F-34 and ZiS-5: T-34-76, KV-1, KV-1S
	qf2: gun(40, 64, 60, 790), // 2-pounder: Valentine
	m3: gun(75, 90, 115, 620), // 75 mm M3: Sherman
	m1: gun(57, 112, 90, 850), // 57 mm M1: T48
	d5: gun(85, 128, 185, 790), // 85 mm D-5S and ZiS-S-53: SU-85, T-34-85
	d10: gun(100, 178, 300, 895), // 100 mm D-10S: SU-100
	d25: gun(122, 178, 390, 780), // 122 mm D-25T: IS-2
	m10: gun(152, 75, 700, 430), // 152 mm M-10T howitzer: KV-2
	ml20: gun(152, 130, 700, 600), // 152 mm ML-20S: SU-152, ISU-152
	// [air] vya23: gun(23, 32, 12, 900), // 23 mm VYa-23 aircraft cannon, two in the wings: Il-2
	m2hb: gun(12.7, 25, 8, 890), // 12.7 mm M2HB machine gun, four of them in the M45 mount: M17
	// Germany
	kwk30: gun(20, 35, 14, 780), // 2 cm KwK 30: Pz. II
	// [air] mg151: gun(20, 28, 10, 800), // 2 cm MG 151/20 aircraft cannon, two in the wings: Ju 87 D
	flak38: gun(20, 40, 14, 900), // 2 cm Flak 38, four of them in the Flakvierling: Wirbelwind
	kwk38t: gun(37, 55, 42, 750), // 3.7 cm KwK 38(t): Pz. 38(t)
	kwk38: gun(50, 72, 70, 685), // 5 cm KwK 38 L/42: Luchs
	kwk39: gun(50, 85, 70, 835), // 5 cm KwK 39 L/60: Pz. III J
	kwk40l43: gun(75, 106, 140, 740), // 7.5 cm KwK 40 L/43: Pz. IV G
	kwk40: gun(75, 118, 140, 790), // 7.5 cm KwK 40 / StuK 40 L/48: Pz. IV, StuG III, KV-1 753(r)
	kwk42: gun(75, 170, 140, 925), // 7.5 cm KwK 42 L/70: Panther
	kwk36: gun(88, 150, 245, 810), // 8.8 cm KwK 36 L/56: Tiger
	pak43: gun(88, 200, 245, 1000), // 8.8 cm Pak 43 L/71: Nashorn, Ferdinand
	pak36r: gun(76, 125, 140, 740), // 7.62 cm Pak 36(r): Marder III
	stuh42: gun(105, 64, 380, 470), // 10.5 cm StuH 42
} satisfies Partial<Record<GunSoundId, Omit<Ballistics, 'sound'>>>

/** Each gun with its shot: the sound of the same name (`GUN_SOUNDS`). */
export const GUNS = Object.fromEntries(
	Object.entries(BARRELS).map(([key, b]) => [key, { ...b, sound: key as GunSoundId }]),
) as Record<keyof typeof BARRELS, Ballistics>

// Gun factories: each vehicle picks one, names its gun and fills in how the vehicle handles it.

export const turretGun = (
	b: Ballistics,
	reload: number,
	dispersion: number,
	aimTime: number,
	dep = -0.12,
	elev = 0.3,
): GunDef => ({ ...b, reload, dispersion, aimTime, arc: Math.PI, elevMin: dep, elevMax: elev })
export const casemateGun = (
	b: Ballistics,
	reload: number,
	dispersion: number,
	aimTime: number,
	arc: number,
): GunDef => ({
	...b,
	reload,
	dispersion,
	aimTime,
	arc,
	elevMin: -0.1,
	elevMax: 0.25,
})
export const howitzer = (
	sound: GunSoundId,
	caliber: number,
	pen: number,
	dmg: number,
	reload: number,
	dispersion: number,
	aimTime: number,
	splash: number,
	arc: number,
	/** rad: the gun's real elevation limit; a closer target than the lobbed arc allows gets a flatter one */
	elev: number,
): GunDef => ({
	sound,
	caliber,
	pen,
	dmg,
	reload,
	dispersion,
	aimTime,
	shellSpeed: 260,
	arc,
	elevMin: -0.05,
	elevMax: elev,
	howitzer: true,
	splash,
})
export const rockets = (
	sound: GunSoundId,
	caliber: number,
	dmg: number,
	reload: number,
	dispersion: number,
	aimTime: number,
	splash: number,
	arc: number,
	salvo: number,
	/** rad: the launcher's real elevation limit */
	elev: number,
	/** s from the first rocket of a salvo to the last (set for play, 2026-12-09: shorter than the real ones) */
	salvoTime: number,
): GunDef => ({
	sound,
	caliber,
	pen: 30,
	dmg,
	reload,
	dispersion,
	aimTime,
	shellSpeed: 260,
	arc,
	elevMin: 0.05,
	elevMax: elev,
	howitzer: true,
	splash,
	salvo,
	salvoInterval: salvo > 1 ? salvoTime / (salvo - 1) : salvoTime, // one rocket: no interval to speak of
	bloomShot: 0.15,
})
/** Rocket mortar: a slow rocket-assisted HE shell with a huge blast, fired directly; a handful of rounds. */
export const rocketMortar = (
	sound: GunSoundId,
	caliber: number,
	pen: number,
	dmg: number,
	reload: number,
	dispersion: number,
	aimTime: number,
	shellSpeed: number,
	splash: number,
	arc: number,
	rounds: number,
): GunDef => ({
	...casemateGun({ ...gun(caliber, pen, dmg, shellSpeed), sound }, reload, dispersion, aimTime, arc),
	elevMin: -0.05,
	elevMax: 0.4,
	mortar: true,
	splash,
	rounds,
})
export const autocannon = (b: Ballistics, reload: number, dispersion: number, aimTime: number): GunDef => ({
	...turretGun(b, reload, dispersion, aimTime),
	bloomShot: 0.35,
})
