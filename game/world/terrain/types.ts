// Map data types shared by the terrain modules, the props and the buildings.

import {
	TERRAIN_GEN,
	type BUILDING_KIT,
	type Archetype,
	type BattleMode,
	type SeasonId,
	type TreeSpecies,
	type Weather,
} from '../../config'

export type Biome =
	| 'field'
	| 'meadow'
	| 'forest'
	| 'mountain'
	| 'road'
	| 'water'
	| 'mud'
	| 'village'
	| 'town'
	| 'base'
	| 'sand'
	| 'rail'
/** Ground speed multiplier per surface (the numbers are in the config). */
export const BIOME_SPEED: Record<Biome, number> = TERRAIN_GEN.biomeSpeed
/** Biome ↔ byte code of the baked biome grid. */
export const BIOME_ID: Biome[] = [
	'field',
	'meadow',
	'forest',
	'mountain',
	'road',
	'water',
	'mud',
	'village',
	'town',
	'base',
	'sand',
	'rail',
]

export interface Patch {
	x: number
	z: number
	r: number
}
/**
 * `rot`: village — angle of its street grid; town — direction of the main street (across the river).
 * `variant`: what stands there — ruined town or a factory district in the centre, a village or a lone farmstead.
 */
export interface Settlement extends Patch {
	kind: 'village' | 'town'
	rot: number
	variant: 'ruins' | 'factory' | 'village' | 'farm'
	church: boolean
	walls: boolean
	orchard: boolean
	/** Where its buildings may stand, along its streets (`streets.ts`); none for a farm. */
	lots?: Lot[]
}
/** Room for a building on a street: the middle of its front at (x, z), and the way away from the street. */
export interface Lot {
	x: number
	z: number
	/** The street's heading here. */
	along: number
	/** Unit vector away from the street, into the block. */
	nx: number
	nz: number
	/** The odds that it stays empty. */
	empty: number
}
export type Season = SeasonId
export type { Archetype, TreeSpecies, Weather }

/** What a map is asked to be; anything left out is rolled from the seed. */
export interface MapSpec {
	season?: Season
	weather?: Weather | 'precip'
	mode?: BattleMode
	archetype?: Archetype
}
export type Relief = 'rolling' | 'plains' | 'ridges' | 'valley' | 'steppe' | 'pass' | 'heights' | 'knolls'
/** Map-wide extras: each map mixes a few so no two feel alike. */
export interface Features {
	alleys: boolean
	bunkers: boolean
	obstacles: 'none' | 'hedgehogs' | 'teeth'
	windmill: boolean
	farms: boolean
	/** Earth tank revetments on the flank heights too (the bases and the neutral circles always have theirs). */
	revetments: boolean
}
/** The few tree species a map plants, by role (see FLORA). */
export interface Flora {
	conifer: TreeSpecies
	leafy: TreeSpecies
	alley: TreeSpecies
	/** Willows on the banks of the river, lakes and bogs, or null. */
	waterside: TreeSpecies | null
	/** Share of conifers in the forests. */
	coniferShare: number
}
/** The stones of a map: which of the game's stone kinds lie on it and the colour of its rock (see ROCKS). */
export interface Stone {
	kinds: number[]
	tone: string
}
/** Building variants a map's villages use (see BUILDING_KIT). */
export interface BuildingKit {
	chapel: boolean
	/** Share of two-storey brick houses among the village houses. */
	brick: number
	warehouse: boolean
	waterTower: boolean
	/** The forms of house and of barn its villages are built of (indices into the game's forms). */
	houseForms: number[]
	barnForms: number[]
	/** The roofs of its town's houses, the forms of its villages' public buildings, the roof of its factory halls, its well. */
	townRoofs: number[]
	publicForms: number[]
	hallRoof: number
	well: number
	/** Its churches are wooden tent churches. */
	woodChurch: boolean
	/** The kinds of thing that stand in its yards. */
	yard: number[]
	/** The colour of its window frames (a key of the building palette). */
	trim: (typeof BUILDING_KIT.trims)[number]
}
export interface Bunker {
	x: number
	z: number
	rot: number
	/** Ground height at its centre: the level of its pad. */
	ground: number
}

/** Lane waypoint. `fixed` points sit on a crossing: bots must pass through them exactly. */
export interface LanePoint {
	x: number
	z: number
	fixed?: boolean
}
export interface Crossing {
	kind: 'bridge' | 'ford'
	x: number
	z: number // centre, on the river axis
	nx: number
	nz: number // unit normal across the river, pointing toward the bases[1] side
	half: number // bridge: deck half-length along the normal; ford: half-length of the shallow bed along the river
	hw: number // bridge: deck half-width
	h: number // bridge: deck height
	ramp: number // bridge: embankment length past each deck end
	style: 'stone' | 'wood'
	/** A bridge brought down by shells: no deck to drive on (`Buildings`). */
	down?: boolean
}
/** Height of the water plane, m. */
export const WATER_LEVEL = TERRAIN_GEN.waterLevel

export type Rnd = () => number

export interface Point {
	x: number
	z: number
}

/** What stands at a frontline's middle point (`open`: a bare circle in the field). */
export type PointPlace = 'town' | 'hamlet' | 'church' | 'yard' | 'height' | 'grove' | 'open'
/** A circle nobody owns at the start; a frontline's also say what kind of place they are. */
export interface NeutralPoint extends Point {
	place?: PointPlace
	/** m the ground of the point is raised above what lies around it (a height). */
	lift?: number
}

/** Unit vectors of the layout: `d` from bases[0] toward bases[1], `p` perpendicular to it. */
export interface LayoutAxis {
	dx: number
	dz: number
	px: number
	pz: number
}
