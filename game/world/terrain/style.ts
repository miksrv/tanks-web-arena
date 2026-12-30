import {
	ARCHETYPES,
	BASE_BANK,
	BREAKTHROUGH,
	BUILDING_KIT,
	FLORA,
	MATCH,
	RELIEF,
	ROCKS,
	WEATHER_ODDS,
	type Archetype,
	type BattleMode,
	type Weather,
} from '../../config'
import { mulberry32 } from '../../core/noise'
import type { BuildingKit, Features, Flora, Relief, Rnd, Season, Stone } from './types'

// The rolls that decide what a map is like: season, relief, features, archetype, weather and battle mode.

/** Season, relief style and feature mix of a map, drawn from its RNG. */
export function rollStyle(r: Rnd) {
	const sr = r()
	const season: Season = sr < 0.2 ? 'spring' : sr < 0.55 ? 'summer' : sr < 0.77 ? 'autumn' : 'winter'
	const rr = r()
	const relief: Relief = rr < 0.4 ? 'rolling' : rr < 0.6 ? 'plains' : rr < 0.8 ? 'ridges' : 'valley'
	const ob = r()
	const features: Omit<Features, 'revetments'> = {
		alleys: r() < 0.5,
		bunkers: r() < 0.5,
		obstacles: ob < 0.4 ? 'hedgehogs' : ob < 0.65 ? 'teeth' : 'none',
		windmill: r() < 0.45,
		farms: r() < 0.65,
	}
	return { season, relief, features }
}

/** A key by its weight (the weights add up to 1). */
export function weighted<K extends string>(r: number, odds: Partial<Record<K, number>>, fallback: K): K {
	let acc = 0
	for (const [k, p] of Object.entries(odds) as [K, number][]) {
		acc += p
		if (r < acc) return k
	}
	return fallback
}

/** Weather and the battle mode come from their own RNG streams, so they never shift the layout of a seed. */
export const rollWeather = (seed: number, season: Season): Weather =>
	weighted(mulberry32(seed * 104729 + 71)(), WEATHER_ODDS[season], 'clear')
/** The weather asked for, on a map of that season: «Осадки» (Precipitation) is snowfall in winter, rain otherwise. */
export const askedWeather = (w: Weather | 'precip' | undefined, season: Season): Weather | undefined =>
	w === 'precip' ? (season === 'winter' ? 'snow' : 'rain') : w
export const rollMode = (seed: number): BattleMode =>
	weighted(mulberry32(seed * 7907 + 3)(), MATCH.modeOdds, 'standard')
const ARCHETYPE_ODDS = Object.fromEntries(Object.entries(ARCHETYPES).map(([k, a]) => [k, a.weight])) as Record<
	Archetype,
	number
>

/**
 * A map's archetype from a roll 0…1: a breakthrough's is never one of `BREAKTHROUGH.noArchetypes` (a sea or a ridge
 * would take its corners or its middle), the others keep their odds; one asked for is kept unless it is ruled out.
 */
export function rollArchetype(roll: number, mode: BattleMode, asked?: Archetype): Archetype {
	if (mode !== 'breakthrough') return asked ?? weighted(roll, ARCHETYPE_ODDS, 'classic')
	if (asked) return BREAKTHROUGH.noArchetypes.includes(asked) ? 'classic' : asked
	const odds = Object.fromEntries(
		Object.entries(ARCHETYPE_ODDS).filter(([k]) => !BREAKTHROUGH.noArchetypes.includes(k)),
	) as Partial<Record<Archetype, number>>
	const sum = Object.values(odds).reduce((a, b) => a + b, 0)
	return weighted(roll * sum, odds, 'classic')
}

/** The relief an archetype is built on (classic and coast maps keep the rolled one). */
export function archetypeRelief(a: Archetype, rolled: Relief): Relief {
	if (a === 'steppe') return 'steppe'
	if (a === 'pass') return 'pass'
	if (a === 'swamp') return 'plains'
	if (a === 'coast' && rolled === 'valley') return 'rolling'
	return rolled
}

/**
 * What was added to the maps later, from a stream of its own (so the older rolls of a seed stay as they were): a
 * relief of the newer styles in place of the rolled one, the flank the heights rise on, the bank before the bases.
 */
export function rollLayoutExtras(
	seed: number,
	a: Archetype,
): { relief: Relief | null; side: 1 | -1; baseBank: boolean } {
	// A multiplicative hash of the seed: neighbouring seeds must not roll alike
	const r = mulberry32(Math.imul(seed, 2654435761) + 53)
	const roll = r()
	const side = r() < 0.5 ? 1 : -1
	const baseBank = r() < BASE_BANK.chance
	let relief: Relief | null = null
	if (a === 'steppe') relief = roll < RELIEF.knollsSteppe ? 'knolls' : null
	else if (a === 'classic' || a === 'coast' || a === 'lakes')
		relief =
			roll < RELIEF.heightsChance
				? 'heights'
				: roll < RELIEF.heightsChance + RELIEF.knollsChance
					? 'knolls'
					: null
	return { relief, side, baseBank }
}

/** Tree species of a map, from a stream of their own: one per role, so a map has two to four of them. */
function rollFlora(seed: number, archetype: Archetype): Flora {
	const r = mulberry32(seed * 48271 + 29)
	const def = FLORA[archetype]
	const conifer = weighted(r(), def.conifer, 'pine')
	const leafy = weighted(r(), def.leafy, 'linden')
	const willow = r() < def.willow
	// Willows take the place of a separate alley species: at most three besides the orchards' apples
	const alley = willow ? leafy : weighted(r(), def.alley, leafy)
	const coniferShare = def.coniferShare[0] + r() * (def.coniferShare[1] - def.coniferShare[0])
	return { conifer, leafy, alley, waterside: willow ? 'willow' : null, coniferShare }
}

/** What a map is furnished with: its tree species, its building kit and its stones (a stream each). */
export const rollLooks = (seed: number, archetype: Archetype) => ({
	flora: rollFlora(seed, archetype),
	kit: rollKit(seed),
	stone: rollStone(seed),
})

/** `n` different numbers out of 0 … `of` − 1, in a rolled order. */
function pickSome(r: Rnd, of: number, n: number): number[] {
	const all = Array.from({ length: of }, (_, i) => i)
	for (let i = all.length - 1; i > 0; i--) {
		const j = Math.floor(r() * (i + 1))
		;[all[i], all[j]] = [all[j], all[i]]
	}
	return all.slice(0, n)
}

/** The stones of a map, from a stream of their own: a few of the game's kinds and one colour of stone. */
export function rollStone(seed: number): Stone {
	const r = mulberry32(Math.imul(seed, 2246822519) + 101)
	const [n0, n1] = ROCKS.perMap
	return {
		kinds: pickSome(r, ROCKS.kinds, n0 + Math.floor(r() * (n1 - n0 + 1))),
		tone: ROCKS.tones[Math.floor(r() * ROCKS.tones.length)],
	}
}

/** Building variants of a map, from a stream of their own. */
function rollKit(seed: number): BuildingKit {
	const r = mulberry32(seed * 69621 + 47)
	const [b0, b1] = BUILDING_KIT.brickShare
	const kit = {
		chapel: r() < BUILDING_KIT.chapel,
		brick: r() < BUILDING_KIT.brickHouses ? b0 + r() * (b1 - b0) : 0,
		warehouse: r() < BUILDING_KIT.warehouse,
		waterTower: r() < BUILDING_KIT.waterTower,
	}
	const some = (f: { of: number; perMap: readonly [number, number] }) =>
		pickSome(r, f.of, f.perMap[0] + Math.floor(r() * (f.perMap[1] - f.perMap[0] + 1)))
	const forms = { houseForms: some(BUILDING_KIT.houseForms), barnForms: some(BUILDING_KIT.barnForms) }
	const trim = BUILDING_KIT.trims[Math.floor(r() * BUILDING_KIT.trims.length)]
	const base = { ...kit, ...forms, yard: some(BUILDING_KIT.yard), trim }
	// Rolled after the older parts of the kit, so adding a pool leaves what the maps already had as it was
	return {
		...base,
		townRoofs: some(BUILDING_KIT.townRoofs),
		publicForms: some(BUILDING_KIT.publicForms),
		hallRoof: Math.floor(r() * BUILDING_KIT.hallRoofs),
		well: Math.floor(r() * BUILDING_KIT.wells),
		woodChurch: r() < BUILDING_KIT.woodChurch,
		brickForms: some(BUILDING_KIT.brickForms),
		storeForms: some(BUILDING_KIT.storeForms),
		civicForms: some(BUILDING_KIT.civicForms),
		worksForms: some(BUILDING_KIT.worksForms),
		waterTowerForm: Math.floor(r() * BUILDING_KIT.waterTowers),
		stationHouse: Math.floor(r() * BUILDING_KIT.stationHouses),
		hangar: Math.floor(r() * BUILDING_KIT.hangars),
		controlTower: Math.floor(r() * BUILDING_KIT.controlTowers),
	}
}
