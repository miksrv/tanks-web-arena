import type { Archetype, TreeSpecies } from './world'

// Map generation tunables: relief, terrain shaping, structures and props. Units: metres, seconds; colours are hex.
// The per-archetype layout numbers (forest and village counts, flora odds, the railway bank) are in world.ts.

/** Base relief of the heightmap, per relief style. */
export const RELIEF = {
	erosionPasses: 40, // thermal erosion passes over the heightmap (~30 reach a fixed point)
	smoothPasses: 3, // 1-2-1 blur passes after the erosion: rounds the creases it leaves at a hill's top and foot
	floor: [-6, 1.6] as const, // m: relief below the first is squeezed into at most the second under it (the ground is 8 m higher)
	swell: 0.4, // × the map's hills: long swells (~600 m) under the hills of the rolling relief
	// Heights: one broad hill on a flank, on the line between the sides, and a lowland on the other flank
	heightsAt: 250, // m across the axis: the hill's centre
	heightsRadius: [45, 190] as const, // m: the flat top, and where the hill is gone
	heightsTop: 12, // m
	heightsLow: 4, // m the other flank lies lower
	heightsChance: 0.18, // of the maps with a rolled relief (central Russia, coast, lake country)
	// Knolls: low rounded mounds on a plain, at most one per cell
	knollCell: 150, // m
	knollCut: -0.15, // noise threshold: about three cells in five get a knoll
	knollRadius: [38, 62] as const, // m
	knollHeight: [4.5, 8] as const, // m
	knollsChance: 0.16, // of the maps with a rolled relief…
	knollsSteppe: 0.35, // …and of the steppe maps (kurgans instead of gullies)
	// Steppe gullies (balki): depth, and how thin the noise's zero lines are cut (closer to 1 = narrower)
	gullyDepth: 6.5, // m
	gullyEdge: [0.9, 0.985] as const,
	// Pass: the ridge across the middle of the map, and the saddles where the three lanes go over it
	ridgeHeight: 24, // m
	ridgeSpan: [55, 210] as const, // m from the middle line: full height inside, gone outside
	saddles: [-200, 0, 200], // m across the axis (the lane anchors on a dry map)
	saddleWidth: [28, 85] as const, // m
}

/** Terrain shaping, the layout's placement tries, the railway profile and the water. */
export const TERRAIN_GEN = {
	waterLevel: -1.5, // m, height of the water plane
	// Ground speed multiplier per surface (deep water is a wall: DRIVE.deepWater)
	biomeSpeed: {
		field: 1,
		meadow: 1,
		forest: 0.85,
		mountain: 0.7,
		road: 1.15,
		water: 0.35,
		mud: 0.6,
		village: 1,
		town: 0.75,
		base: 1,
		sand: 0.85,
		rail: 1,
	},
	baseFlatRadius: 70, // m of levelled ground around each base
	settlementFlat: 0.9, // of a settlement's radius: level ground out to here, blending back to the relief by 1.7 r
	bunkerPad: { flat: 6, blend: 14 }, // m: level ground under a pillbox, blending back to the slope by `blend`
	baseBiomeRadius: 45, // m of the base biome around each base
	floodplain: 2.5, // m above the water level: the land beside the river, just above the water
	riverBank: 22, // m: from the water's edge up to the floodplain
	/**
	 * The last pass over a finished map. A road gets a level bed: the ground within `roadBed[0]` m of its centre
	 * line is brought to the height of the line there, blending out by `roadBed[1]`. Then no slope steeper than
	 * `featureSlope` is left anywhere a vehicle goes (lake and bog basins, the river's valley and the banks of a base
	 * are laid over the relief after its own erosion, and could be walls): the mountains, the bridges with their
	 * ramps, the railway's bank, the bunkers' pads and the road beds keep their shape.
	 */
	roadBed: [4.5, 11] as const,
	featureSlope: 0.33, // rise per metre (≈ 18°): a vehicle climbs it slowly, and a bot takes it for a way out
	featurePasses: 30,
	maxPassableGradient: 0.5, // rise/run: steeper ground is not a place to stand or to route through (a wall is 0.6)
	outsideHeight: 120, // m: the ground "outside the world" is a wall
	townRadius: 95, // m, the central town
	noTown: 0.25, // share of maps with no town or factory at all (a Frontline always has one: its middle point)
	placeTries: 80, // tries to place one village, farmstead, forest or bog
	lakeTries: 250, // tries to place one lake
	windmillCandidates: 60, // spots tried for the windmill
	railStep: 4, // m between profile samples of the railway
	railSmooth: 20, // samples each side in the box filter (±80 m), applied three times
	railEndFade: 40, // m over which the bank runs out at each end
	roadCell: 48, // m, cell of the road distance grid
	roadReach: 24, // m: the grid answers exactly within this distance of a road
	waterStyle: {
		spring: { color: '#3f86c8', roughness: 0.25 },
		summer: { color: '#3b7cc0', roughness: 0.25 },
		autumn: { color: '#3a70ae', roughness: 0.25 },
		winter: { color: '#3d6c9c', roughness: 0.45 },
	},
	bogWater: { color: '#3b5238', roughness: 0.5 }, // marsh water: dark and green, whatever the season
	plots: { size: 64, grain: 0.42, ploughed: 0.28, tone: 0.08 }, // field plots: side in m, shares of ripe grain and of ploughed earth (the rest is green), ± tone between plots
	facetTone: 0.025, // ± share: how much lighter or darker than its paint one triangle of the ground is
	facetShare: 0.5, // how much of a ground triangle's paint is the mean of its corners (1 = one flat colour)
	waterPlane: 6, // × WORLD_HALF: the water plane reaches well past the map edge, so a coast map's sea runs to the horizon
}

/** The earth bank before a base (always in a frontline, where tanks come back; otherwise on some maps). */
export const BASE_BANK = {
	chance: 0.5,
	radius: 92, // m from the base centre to the crest: outside the level ground of the base
	half: 14, // m from the crest to the foot on each side
	height: 3.2, // m: hides a hull standing at the base from level ground beyond it
	arc: [0.95, 1.3] as const, // rad off the way to the enemy: full height inside, gone outside
	gap: [7, 17] as const, // m from a road: the bank is cut through where the roads leave the base
}

/** What the layout puts on the flanks of a map without a river, so the battle is not all in the middle. */
export const FLANKS = {
	lane: [292, 312] as const, // m across the axis: the outer roads, one on each flank
	laneAlong: 110, // m: their middle points lie within half of this of the line between the sides
	coastClear: 70, // m short of where the ground falls to the sea: no outer road past this
	grove: [48, 62] as const, // m: radius of the wood an outer road passes through at its middle
	crossingSpan: 600, // m across the axis the river crossings are spread over (was 540)
	crossingSpanCoast: 430,
}

/** A frontline's three middle points: where they lie and what stands at them (`points.ts`, `places.ts`). */
export const POINTS = {
	staggerChance: 0.5, // of the maps: the flank points leave the line between the sides, one toward each base
	stagger: 90, // m along the axis
	townFlankChance: 0.4, // of the maps: the town stands at a flank point, the middle one is open ground or a height
	/**
	 * m, a point's circle: natural ground, not levelled or cleared, with whatever the map has there (slopes, trees,
	 * rocks, a place's buildings). Only the flag's pad at its centre is level and bare.
	 */
	radius: 45,
	pad: 10, // m, the flag's pad: level and kept clear (blended into the ground around over as much again)
	lift: 6, // m a height stands above the ground around it
	hill: 95, // m, a height's hill: from its top at the point down to the ground around
	railClear: 90, // m: no height closer to a railway (it would run through the hill in a cutting)
	grove: 58, // m, radius of the wood around a point in a grove
	ring: [39, 57] as const, // m from the point's centre: where the buildings of a place stand (partly in the circle)
	houses: [4, 6] as const, // of a hamlet
	walls: 3, // stone walls of a hamlet or a yard
	heightRevetments: 2, // revetments each side finds on its approach to a height (elsewhere one or two)
}

/**
 * The place round the one point of an assault or an encounter: a quarter of buildings hides it from whoever drives in,
 * and no road runs from their start straight into it (its streets: `STREETS`).
 */
export const QUARTER = {
	blocks: { assault: 2, encounter: 1 }, // blocks of houses from the main street toward a start
	half: 84, // m the streets run to each side of the point
	empty: 0.03, // the share of its lots left empty; of the lots away from a start: `STREETS`
	places: { factory: 0.33, village: 0.33 }, // odds of what stands at the point; a ruined town otherwise
	fewerVillages: 2, // villages left out of the map for it: the number of buildings on a map stays about the same
}

/**
 * The streets inside a settlement (`world/terrain/streets.ts`). A town is blocks between parallel streets: two rows of
 * houses back to back, each facing its own street. The lanes across from street to street are staggered from block to
 * block, so there is no straight view through. A village is two streets that cross.
 */
export const STREETS = {
	half: 2.2, // m, half width of the roadway
	verge: 3.2, // m, half width with the verges
	/**
	 * By what stands there. `block`: m from street to street; `front`: m from a street's middle to its houses' fronts;
	 * `pitch`: m along the street from house to house; `cross`: m between the lanes across; `empty`: the share of the
	 * lots left empty.
	 */
	ruins: { block: 45, front: 6.8, pitch: 17, cross: 62, empty: 0.45 },
	village: { block: 38, front: 6.4, pitch: 15.5, cross: 60, empty: 0.5 },
	factory: { block: 56, front: 7.5, pitch: 30, cross: 72, empty: 0.45 },
	ground: 22, // m from a street: the settlement's own ground reaches as far, fields begin past it
	edge: 0.45, // the share of lots left empty on the outer side of a town's last street, at least
	set: 1.5, // m a house may stand farther back than the fronts
	rail: 14, // m from a railway along the main street to the street on each side of it
	/** A village's own two streets: m each runs from the middle. */
	villageHalf: [46, 38] as const,
}

/** The painted roads (the bots' lanes are apart from them and are not painted). */
export const ROADS = {
	bypass: 62, // m to one side of a base: the highway passes it there
	wander: 50, // m: how far the road across the map strays between two lanes
	beach: 15, // m past the top of a beach: a road to the sea ends there
	villageReach: 300, // m: a village farther than this from any road gets no lane to it
	baseClear: 85, // m: no village lane passes a base or a neutral circle closer
	// A road that leaves the map stays level and ends at a closed tunnel in the mountains
	tunnel: {
		depth: 34, // m into the mountain band: where the portal stands
		cut: [9, 22] as const, // m from the road: the level floor of the cutting, and the mountains' full height again
		minRise: 7, // m the ground must climb within `behind` m past the portal, or no portal is built (a low rim)
		behind: 16,
		width: 8.4, // m, the opening
		height: 6,
	},
}

/** Building palette (hex). */
export const BUILDING_PALETTE = {
	wall: '#c9b89a',
	wallDark: '#9a8a6c',
	log: '#806448',
	roof: '#7a3a2a',
	roofGrey: '#5a5a5a',
	brick: '#8a5a48',
	brickDark: '#5a3a30',
	rubble: '#6d6760',
	plaster: '#b8aa98',
	window: '#2a2a30',
	church: '#e0dcd0',
	dome: '#2a6a9a',
	domeSnow: '#7fa6c6',
	gilt: '#d8b24a',
	concrete: '#9a9890',
	stone: '#6c6760',
	plank: '#8a6a44',
	timber: '#5e4228',
	logDark: '#4e3a28',
	whitewash: '#e4dccb',
	trim: '#e8e2d2',
	trimBlue: '#4f7fae',
	trimGreen: '#5c8c62',
	trimOchre: '#cfa24c',
	earth: '#6f7a44',
	snow: '#eef2f6',
	hay: '#c9a84c',
	hayPale: '#b8ad8a',
	thatch: '#b09a5e',
	tile: '#a8502f',
	slate: '#4a4e56',
}

export type BuildingColor = keyof typeof BUILDING_PALETTE
type HouseStyle = readonly [
	walls: BuildingColor,
	roof: BuildingColor,
	barnWalls: BuildingColor,
	barnRoof: BuildingColor,
]
/** How a country builds its houses: [walls, roof, barn walls, barn roof]. Colours only, the shape is shared. */
const houseStyle: Record<Archetype, HouseStyle> = {
	classic: ['log', 'roof', 'wallDark', 'roofGrey'],
	steppe: ['whitewash', 'thatch', 'wall', 'thatch'], // whitewashed khata under thatch
	swamp: ['logDark', 'thatch', 'timber', 'roofGrey'],
	pass: ['stone', 'slate', 'wallDark', 'slate'], // stone huts under slate
	coast: ['plaster', 'tile', 'wall', 'tile'],
	lakes: ['logDark', 'plank', 'log', 'plank'], // northern log houses with plank roofs
}

/** Buildings: house styles, the railway track and its rolling stock, tank revetments and the collider grid. */
export const STRUCTURES = {
	houseStyle,
	railClear: 6, // m kept clear of houses and walls on each side of the track centre
	roadClear: 5, // m kept clear of houses and walls from a road's centre line (the painted road: `ROAD_LOOK`)
	coverSize: [5, 2.6] as const, // m: the least length and height of a collider a retreating bot takes for cover
	footprintStep: 7, // m between the ground samples of a building's footprint (finer than a road is wide)
	sleeperStep: 1.6, // m
	railSegment: 24, // m: the track is drawn in pieces this long (one scenery sector each), sampled every `railSample`
	railSample: 2, // m
	gauge: 1.52, // m (Russian broad gauge)
	/** Goods wagons: the body's size, the frame's height over the rail top, the wheels. */
	wagon: { length: 12, gap: 1.4, width: 2.9, height: 3, wheels: 1.25, wheelR: 0.46, bogie: 3.6, axle: 1.85 }, // m
	/** One kind is rolled per wagon by these odds: boxcars, open wagons with a load, tank wagons. */
	wagonKinds: { box: 0.6, open: 0.25, tank: 0.15 },
	wagonPaint: ['#7e4530', '#5d6545', '#6c6860'], // one is rolled per boxcar and open wagon
	tankPaint: ['#2e2e2c', '#4a4a46', '#5c5446'], // tank wagons
	coal: '#26262a',
	steel: '#4a4844', // rails, frames and bogies
	wheel: '#2c2a28',
	/** The bank's ballast by season (its slopes; the crown between the sleepers is `bed`), the signal's colours. */
	ballast: { spring: '#8a8378', summer: '#8f877a', autumn: '#857d72', winter: '#b9bcc0' },
	bed: '#5e574f',
	signalArm: '#b8302a',
	signalWhite: '#e4e0d8',
	wagonRoadClear: 26, // m: no wagon stands nearer a road or a lane that crosses the line
	wagonBaseClear: 70, // m: nor in or by a base circle
	revetment: {
		front: 8.5, // m, the front berm (the tank's nose goes up to it)
		side: 6, // m, side berms
		thick: 1.4, // m
		height: 1.25, // m: hull-down for most hulls, the turret free to shoot
		routeClear: 30, // m from roads and lane waypoints
		baseAhead: [112, 145] as const, // m before a base, beyond its bank
		baseAcross: 130, // m: spread across the way to the enemy
		pointBack: [38, 58] as const, // m from a neutral circle's centre toward the side it covers
		pointAcross: [30, 55] as const, // m to one side of the way in
		flankAlong: [40, 200] as const, // m from the line between the sides: the overlooks of each half…
		flankAcross: [170, 340] as const, // …and how far out on the flank they stand
		earth: '#6a5a40',
		sandbag: '#a8976c',
		// Biomes no revetment stands on
		badGround: [
			'water',
			'mud',
			'road',
			'rail',
			'town',
			'village',
			'forest',
			'mountain',
			'sand',
		] as readonly string[],
	},
	gridCell: 32, // m, cell of the building collider grid
	gridPad: 1, // m added around every footprint, so rounding at a cell edge never drops a box
	gridMargin: 80, // m: the grid reaches this far past the playable edge (bunkers and bridges sit near it)
}

/** Trees, bushes, rocks, haystacks and fences. */
export const PROPS = {
	gridCell: 24, // m, spatial hash cell
	fallSpeed: 0.9, // fallT per second: a knocked tree is flat after 1 / this
	treeTop: 9, // m per unit of tree scale above its foot: a line of sight or a shell higher than this passes over the tree
	treeScaleMax: 1.4, // the largest tree scale the scatter plants (wild trees: 0.7…1.4)
	haySlow: 0.85, // speed multiplier while crushing a haystack
	rockTopMax: 8, // m above the ground: nothing higher is checked against a rock's top
	forestTrees: 0.065, // trees of a wood per m² of its radius squared (≈ one per 8 × 8 m): close enough to stop a hull
	minWillows: 15, // fewer waterside willows than this on a map are planted as its leafy species instead
	roadClear: 6, // m from a road's centre line: no tree, bush or rock stands closer
	crownClear: 2.5, // m per unit of tree scale: a crown's reach, kept clear of the buildings
	// Where no vegetation stands: water, mud, roads, bases, the town, the mountains, a beach or a railway
	bareGround: ['water', 'mud', 'road', 'base', 'town', 'mountain', 'sand', 'rail'] as readonly string[],
	/**
	 * Telegraph poles along the map's longest roads, wires hanging between them. A pole is a tree to the battle: a
	 * hull drives it down and loses speed, a shell or a heavy blast fells it (the server tells an online browser so);
	 * it hides nothing. The wires are a look only: the two spans at a fallen pole are gone.
	 */
	poles: {
		roads: 2, // the longest roads of a map carry a line…
		minRoad: 260, // …if they are this long, m
		step: 42, // m between poles
		side: 8.5, // m from the road's centre line
		scale: 0.75, // as a tree's scale: what speed knocks it down (`DRIVE.tree.knock`)
		kept: 0.7, // of its speed a hull keeps after driving one down, whatever its mass (a tree takes far more)
		height: 7.6, // m
		trunk: 0.3, // m: a shell passing this close to the post brings it down
		arm: 1.7, // m, the crossarm's length: a wire at each end
		sag: 1.1, // m a span hangs in the middle
		spanParts: 6, // straight pieces a hanging span is drawn in
		post: '#4f4032',
		wire: '#1c1c1e',
	},
}

export interface TreeLook {
	conifer: boolean
	/** Scale of the shared 5 m trunk: [girth, height]. */
	trunk: readonly [number, number]
	bark: string
	/** Summer crown colour (evergreens: also autumn). */
	leaf: string
	/** Autumn leaves: hue range and lightness of the HSL colour (all zero for an evergreen). */
	autumn: readonly [h0: number, h1: number, l: number]
	/** Winter: the snow-dusted needles or the bare branches. */
	winter: string
}

/** The leafless crown of a tree in winter (and of some in autumn): the bare boughs. */
export const TWIGS = {
	/** Share of the leafy trees of an autumn map that have dropped their leaves already. */
	autumnShare: 0.3,
	boughs: 6,
	/** Thickness at the foot, m: the stem inside the crown and a bough (kept thick enough to show from afar). */
	stem: 0.16,
	bough: 0.11,
	/** How steeply a bough climbs: its rise per metre of reach. */
	rise: 0.55,
	/** A winter bush, in units of its radius: bare rods out of one root (4-sided, 8 triangles each). */
	bush: {
		rods: 9,
		rod: 0.07,
		height: 1.5,
		/** How far a rod's tip leans out from the root: [nearly upright, wide]. */
		lean: [0.25, 1.15],
	},
}

/** Tree species: trunk proportions and colours (the crown meshes are in game/world/props/species.ts). */
export const TREES: Record<TreeSpecies, TreeLook> = {
	pine: { conifer: true, trunk: [1, 1], bark: '#6a4630', leaf: '#3a7436', autumn: [0, 0, 0], winter: '#4f6a52' },
	spruce: {
		conifer: true,
		trunk: [0.9, 0.8],
		bark: '#4a3a2e',
		leaf: '#2c6238',
		autumn: [0, 0, 0],
		winter: '#4a6252',
	},
	// Larch turns gold in autumn and drops its needles for the winter
	larch: {
		conifer: true,
		trunk: [0.9, 1.1],
		bark: '#6e5442',
		leaf: '#5d8a3c',
		autumn: [0.11, 0.13, 0.48],
		winter: '#6a5a48',
	},
	cypress: {
		conifer: true,
		trunk: [0.8, 0.5],
		bark: '#5a4a3c',
		leaf: '#28583a',
		autumn: [0, 0, 0],
		winter: '#3f5c48',
	},
	stonepine: {
		conifer: true,
		trunk: [1.1, 1.5],
		bark: '#7a5236',
		leaf: '#35602c',
		autumn: [0, 0, 0],
		winter: '#4f6a52',
	},
	linden: {
		conifer: false,
		trunk: [1, 1],
		bark: '#5a4030',
		leaf: '#4f8a33',
		autumn: [0.02, 0.14, 0.4],
		winter: '#5a4a3c',
	},
	birch: {
		conifer: false,
		trunk: [0.7, 1.1],
		bark: '#e4e0d6',
		leaf: '#76a03e',
		autumn: [0.11, 0.15, 0.5],
		winter: '#6a5654',
	},
	oak: {
		conifer: false,
		trunk: [1.5, 0.75],
		bark: '#4a3c30',
		leaf: '#3c6a2a',
		autumn: [0.05, 0.09, 0.32],
		winter: '#4e4034',
	},
	acacia: {
		conifer: false,
		trunk: [1.1, 0.85],
		bark: '#4e4034',
		leaf: '#6a9440',
		autumn: [0.12, 0.16, 0.46],
		winter: '#54463a',
	},
	alder: {
		conifer: false,
		trunk: [0.8, 1],
		bark: '#3e342c',
		leaf: '#3a7032',
		autumn: [0.2, 0.26, 0.3],
		winter: '#4a3e36',
	},
	poplar: {
		conifer: false,
		trunk: [0.9, 1.4],
		bark: '#6a6458',
		leaf: '#557f30',
		autumn: [0.12, 0.15, 0.45],
		winter: '#5e5040',
	},
	willow: {
		conifer: false,
		trunk: [1.4, 0.6],
		bark: '#5a5040',
		leaf: '#7f9a52',
		autumn: [0.13, 0.16, 0.45],
		winter: '#7a6a48',
	},
	apple: {
		conifer: false,
		trunk: [0.9, 0.45],
		bark: '#5a4636',
		leaf: '#5a8f36',
		autumn: [0.06, 0.2, 0.38],
		winter: '#5a4a3c',
	},
}
