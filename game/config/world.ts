// World size and map generation. Units: metres.

/** Half the side of the map, m: the playable area is [-WORLD_HALF, WORLD_HALF] on X and Z (900 × 900 m, every mode). */
export const WORLD_HALF = 450
export const TERRAIN_RES = 256 // heightmap resolution (≈ 3.5 m per cell on a standard map)
export const GRAVITY = 9.8

export const WORLD = {
	hills: 17, // m amplitude of rolling terrain (each map scales it 0.75–1.2)
	maxSlope: 0.3, // steepest natural slope (rise/run ≈ 17°): anything steeper is levelled off into plateaus and basins
	detail: 1.3, // m amplitude of the small bumps on top of the hills
	mountainBand: 80, // m from the edge where the terrain climbs into mountains
	mountainHeight: 70,
	// Forest, village, lake, bush and haystack counts and the river chance are per archetype (ARCHETYPES)
	riverWidth: [14, 26] as const, // m, bed width range of the meandering stream
	bridges: [3, 4] as const, // bridges on a map with a river — never fewer than three
	fords: [1, 2] as const, // shallow crossings besides the bridges: always one, so a river can be crossed with every bridge down
	bridgeWidth: 11, // m, deck width
	bridgeRamp: [60, 110] as const, // m, embankment from each deck end up to the natural ground: longer for a higher bank
}

/** The time of year of a battle: the player picks one in the garage or leaves it to chance. */
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter'
export const SEASONS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter']

/** What kind of country a map is: each archetype sets its own layout numbers, relief and seasons. */
export type Archetype = 'classic' | 'steppe' | 'swamp' | 'pass' | 'coast' | 'lakes'

export interface ArchetypeDef {
	weight: number // share of random maps
	seasons: Record<SeasonId, number>
	riverChance: number
	forests: readonly [number, number]
	villages: readonly [number, number]
	lakes: readonly [number, number] // on a map with a river
	lakesDry: readonly [number, number] // on a map without one
	bogs: readonly [number, number] // shallow marsh pools (passable, slow); roads cross them on causeways
	railway: number // chance of a railway embankment on a map without a river
	haystacks: number
	bushClusters: number
	rocks: number // boulders scattered over meadows, forests and the mountain rim
	/** Field / meadow split override (low = mostly fields), or null for the map's own roll. */
	fields: number | null
}

export const ARCHETYPES: Record<Archetype, ArchetypeDef> = {
	classic: {
		weight: 0.34,
		seasons: { spring: 0.2, summer: 0.35, autumn: 0.22, winter: 0.23 },
		riverChance: 0.5,
		forests: [7, 12],
		villages: [1, 3],
		lakes: [0, 2],
		lakesDry: [1, 3],
		bogs: [0, 0],
		railway: 0.3,
		haystacks: 35,
		bushClusters: 60,
		rocks: 70,
		fields: null,
	},
	steppe: {
		weight: 0.16,
		seasons: { spring: 0.2, summer: 0.45, autumn: 0.23, winter: 0.12 },
		riverChance: 0.3,
		forests: [1, 4],
		villages: [2, 3],
		lakes: [0, 1],
		lakesDry: [0, 1],
		bogs: [0, 0],
		railway: 0.9,
		haystacks: 70,
		bushClusters: 45,
		rocks: 35,
		fields: -0.35,
	},
	swamp: {
		weight: 0.14,
		seasons: { spring: 0.2, summer: 0.3, autumn: 0.38, winter: 0.12 },
		riverChance: 0.45,
		forests: [11, 16],
		villages: [1, 2],
		lakes: [0, 1],
		lakesDry: [0, 1],
		bogs: [5, 8],
		railway: 0,
		haystacks: 12,
		bushClusters: 85,
		rocks: 45,
		fields: 0.2,
	},
	pass: {
		weight: 0.12,
		seasons: { spring: 0.15, summer: 0.3, autumn: 0.2, winter: 0.35 },
		riverChance: 0,
		forests: [6, 10],
		villages: [1, 2],
		lakes: [0, 0],
		lakesDry: [0, 1],
		bogs: [0, 0],
		railway: 0,
		haystacks: 20,
		bushClusters: 60,
		rocks: 110,
		fields: null,
	},
	coast: {
		weight: 0.14,
		seasons: { spring: 0.2, summer: 0.45, autumn: 0.23, winter: 0.12 },
		riverChance: 0.5,
		forests: [5, 9],
		villages: [1, 3],
		lakes: [0, 1],
		lakesDry: [1, 2],
		bogs: [0, 0],
		railway: 0.25,
		haystacks: 30,
		bushClusters: 60,
		rocks: 70,
		fields: null,
	},
	lakes: {
		weight: 0.1,
		seasons: { spring: 0.2, summer: 0.38, autumn: 0.22, winter: 0.2 },
		riverChance: 0.25,
		forests: [9, 13],
		villages: [1, 2],
		lakes: [2, 3],
		lakesDry: [3, 4],
		bogs: [0, 2],
		railway: 0,
		haystacks: 8,
		bushClusters: 55,
		rocks: 130,
		fields: 0.3,
	},
}

/** Coast maps: one flank (across the base axis) runs down to the sea. Distances from the map's middle line, m. */
export const COAST = {
	start: 240, // the ground starts to fall toward the sea
	sea: 330, // and is sea bed from here
	depth: -6.5, // m, sea bed height
	beach: 2.4, // m above the water: sand below this on the sea side
}

/** Railway on its embankment along the line equally far from both bases. */
export const RAIL = {
	bank: 2.1, // m, rail top above the smoothed ground profile (none through a town: it runs at street level there)
	top: 4, // m, half width of the embankment crown
	slope: 0.5, // side slope (rise per metre): a vehicle climbs it slowly
	/** The rail top stays within this much over / under the ground under it (a bridge's approach excepted), so the bank stays close to the line. */
	maxBank: 4,
	maxCut: 3,
	/** Where a road or a lane crosses: within `crossing[0]` m of it the bank's sides are ramps this gentle, back to `slope` by `crossing[1]`. */
	ramp: 0.12,
	crossing: [9, 24] as const, // m from a road, across it
	/**
	 * Underpasses: the line climbs on a higher bank and crosses a lane (or a road outside the town) on a girder
	 * bridge vehicles drive under. `clear`: rail top over the ground below; `gap`: half the opening at the ground,
	 * across the way under it; `cone`: rise per metre of the bank's ends under the deck; `plateau` + `climb`: m
	 * from the bridge over which the line is level, then climbs to it; `maxLift`: no bridge where the line would
	 * have to rise more than this (a cutting); `apart`: m between two of them.
	 */
	bridge: {
		count: [1, 2] as const,
		clear: 6.4,
		gap: 8,
		cone: 0.9,
		plateau: 14,
		climb: 150,
		maxLift: 4.6,
		minSin: 0.55, // the way under crosses the line at no less than ≈ 33°
		apart: 360,
		pointClear: 120, // m from a base or a point: none nearer (its high bank and piers would stand in the circle)
		maxGrade: 0.05, // the climb to it is lengthened (up to three times `climb`) until no steeper than this
		girder: 1.3, // m: the deck's depth under the rail top
		deck: 2.4, // m: half the deck's width (a vehicle on it drives on it, one under it passes)
	},
	/** Semaphore signals: one each way before every road crossing and bridge, `ahead` m out, on the right of the line. */
	signal: { ahead: 70, height: 7.2, offset: 3.4 },
	trains: [1, 2] as const,
	wagons: [3, 6] as const,
}

/** Tree species. A map plants only a few of them: one per role, rolled from FLORA. */
export type TreeSpecies =
	| 'pine'
	| 'spruce'
	| 'larch'
	| 'cypress'
	| 'stonepine'
	| 'linden'
	| 'birch'
	| 'oak'
	| 'acacia'
	| 'alder'
	| 'poplar'
	| 'willow'
	| 'apple'

/** Tree species odds of an archetype, per role. Orchards are always apple trees. */
export interface FloraDef {
	conifer: Partial<Record<TreeSpecies, number>> // forests and lone trees
	leafy: Partial<Record<TreeSpecies, number>> // forests and lone trees
	alley: Partial<Record<TreeSpecies, number>> // rows along the roads
	willow: number // chance of willows by the water (they take the place of a separate alley species)
	coniferShare: readonly [number, number] // share of conifers in the forests
}

export const FLORA: Record<Archetype, FloraDef> = {
	classic: {
		conifer: { pine: 0.5, spruce: 0.5 },
		leafy: { linden: 0.35, birch: 0.4, oak: 0.25 },
		alley: { linden: 0.35, birch: 0.35, poplar: 0.3 },
		willow: 0.45,
		coniferShare: [0.4, 0.7],
	},
	// Shelter belts of white acacia and poplar rows
	steppe: {
		conifer: { pine: 1 },
		leafy: { acacia: 0.55, oak: 0.3, linden: 0.15 },
		alley: { poplar: 0.6, acacia: 0.4 },
		willow: 0.35,
		coniferShare: [0.15, 0.4],
	},
	// Alder carr and birch on the wet ground
	swamp: {
		conifer: { spruce: 0.55, pine: 0.45 },
		leafy: { alder: 0.55, birch: 0.45 },
		alley: { birch: 0.6, alder: 0.4 },
		willow: 0.75,
		coniferShare: [0.35, 0.6],
	},
	// Larches on the slopes: gold in autumn, bare in winter
	pass: {
		conifer: { larch: 0.45, spruce: 0.4, pine: 0.15 },
		leafy: { birch: 0.45, oak: 0.35, linden: 0.2 },
		alley: { linden: 0.4, birch: 0.4, poplar: 0.2 },
		willow: 0.2,
		coniferShare: [0.55, 0.8],
	},
	// Southern shore: umbrella pines and cypress rows
	coast: {
		conifer: { stonepine: 0.6, pine: 0.4 },
		leafy: { oak: 0.45, linden: 0.35, acacia: 0.2 },
		alley: { cypress: 0.6, poplar: 0.4 },
		willow: 0.3,
		coniferShare: [0.45, 0.75],
	},
	// Northern taiga: spruce and pine with birch
	lakes: {
		conifer: { spruce: 0.55, pine: 0.45 },
		leafy: { birch: 0.8, alder: 0.2 },
		alley: { birch: 1 },
		willow: 0.15,
		coniferShare: [0.65, 0.85],
	},
}

/** Building variants: each map rolls which of them its villages use. */
export const BUILDING_KIT = {
	chapel: 0.35, // a village church is a small chapel instead
	brickHouses: 0.5, // chance a map has two-storey brick houses at all
	brickShare: [0.15, 0.4] as const, // their share of a village's houses on such a map
	warehouse: 0.5, // barns in the villages are long kolkhoz warehouses
	waterTower: 0.45, // a water tower at the edge of one village
	// Forms of the village houses and barns (game/world/buildings/houses.ts): how many the game has, how many a map builds
	houseForms: { of: 9, perMap: [2, 3] as const },
	barnForms: { of: 6, perMap: [1, 2] as const },
	roofTone: 0.1, // ± share: one roof lighter or darker than the next
	logCourses: 6, // courses of logs in a log house's wall
	trims: ['trim', 'trimBlue', 'trimGreen', 'trimOchre'] as const, // window frame colours: a map has one
	// Things in the yards (a woodpile, an outhouse, a root cellar, a shed, a cart, a table): kinds in the game, per map
	yard: { of: 6, perMap: [2, 3] as const },
	yardChance: 0.7, // of the houses have one
	// Houses of the town (game/world/buildings/ruins.ts): two to four floors under one of six kinds of roof (hipped,
	// gabled, flat behind a parapet, with a corner turret, a mansard, stepped gables); a map's town has a few of the kinds
	townRoofs: { of: 6, perMap: [2, 3] as const },
	townFloors: [2, 4] as const,
	floor: 3, // m a floor
	// How badly a zone was hit, 0 (whole) to 1 (flattened): each town, factory and village rolls its own in this range,
	// and each of its buildings its own state from that
	damage: { town: [0.3, 0.9] as const, factory: [0.15, 0.75] as const, village: [0, 0.4] as const, point: 0.8 },
	hallRoofs: 5, // factory roofs: a gable, a saw-tooth, flat with a lantern, a barrel vault, a raised clerestory; a map has one
	// Public buildings of a village (game/world/buildings/public.ts): a school, a shop, a smithy, a granary on stilts,
	// a fire watchtower, the village council, a club, a fire shed, a sawmill
	publicForms: { of: 9, perMap: [2, 3] as const },
	publicPerVillage: 2, // at most
	wells: 3, // a roofed well, a sweep well, a windlass under a lid; a map has one
	woodChurch: 0.45, // a map's churches are wooden tent churches instead of stone ones
	// Each of these stands in the place of an ordinary building of the same size: a map has other buildings, not more
	brickForms: { of: 3, perMap: [1, 2] as const }, // two-storey brick houses: gabled, half-timber, with a stair bay
	storeForms: { of: 4, perMap: [1, 2] as const }, // warehouses: gabled, barrel-roofed, with a loading dock, a brick store
	waterTowers: 3, // timber tank on a brick shaft, tank on a trestle, all brick; a map has one
	// Public buildings of a town (game/world/buildings/civic.ts): a town hall, a cinema, a fire station, a school
	civicForms: { of: 4, perMap: [1, 2] as const },
	civicChance: 0.3, // of a town's lots tried for one that is not built yet
	civicDamage: 0.6, // × the town's damage: the odds that a ruin stands there instead
	// Buildings of a factory besides its halls (works.ts): a boiler house, tanks, a cooling tower, an office, a gantry crane
	worksForms: { of: 5, perMap: [2, 3] as const },
	worksChance: 0.35, // of its lots tried for one that is not built yet
	stationHouses: 3, // a plastered range, a timber station with a clock turret, a brick one between two pavilions
	hangars: 3, // timber with a gable, barrel-roofed, brick with a flat roof; a map has one
	controlTowers: 3, // a plank shaft, a platform on legs, a two-storey staff house; a map has one
}
