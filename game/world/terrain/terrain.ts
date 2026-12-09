import * as THREE from 'three'
import {
	ARCHETYPES,
	COAST,
	NO_RIVER_MODES,
	POINTS,
	DRIVE,
	ROADS,
	SPOTTING,
	TERRAIN_GEN,
	TERRAIN_RES,
	WORLD,
	WORLD_HALF,
	type Archetype,
	type ArchetypeDef,
	type BattleMode,
	type Weather,
} from '../../config'
import { Simplex2D, mulberry32 } from '../../core/noise'
import { baseBankAt, baseLevel, padAt } from './bank'
import { MapLayout, type LayoutTarget } from './layout'
import { buildTerrainMesh, buildWaterMesh, groundPaint } from './mesh'
import { Railway } from './railway'
import { axisAngle, placeBases } from './bases'
import { hillAt, inGroveCircle } from './points'
import { bakeRelief, cellSize, sampleClamped, settleSlopes } from './relief'
import { crossingPath, deckAt, nearCrossing, onBridgeRamp, River } from './river'
import { RoadNetwork } from './roadNetwork'
import { inPlace, inWood, inYard } from './patch'
import { exitDist, type RoadExit } from './roads'
import {
	archetypeRelief,
	rollArchetype,
	rollLayoutExtras,
	rollLooks,
	rollMode,
	rollStyle,
	askedWeather,
	rollWeather,
	weighted,
} from './style'
import {
	BIOME_ID,
	BIOME_SPEED,
	WATER_LEVEL,
	type Biome,
	type BuildingKit,
	type Stone,
	type Bunker,
	type Crossing,
	type Features,
	type Flora,
	type LanePoint,
	type LayoutAxis,
	type MapSpec,
	type NeutralPoint,
	type Patch,
	type Point,
	type Relief,
	type Rnd,
	type Season,
	type Settlement,
} from './types'

const { smoothstep } = THREE.MathUtils
const tmpG = new THREE.Vector2()
type Blocked = (x: number, z: number) => boolean

/**
 * Heightmap world, laid out afresh for every seed: the base-to-base axis points in a random direction, a river
 * (about half of the maps) crosses it at a random tilt and offset with 3–4 bridges and up to two fords, lakes,
 * forests, villages and a ruined town at the middle bridge. The bots' lanes run base → crossing → base; the dirt
 * roads are laid apart from them (`roads.ts`).
 */
export class Terrain implements LayoutTarget {
	readonly heights = new Float32Array(TERRAIN_RES * TERRAIN_RES)
	readonly biomes = new Uint8Array(TERRAIN_RES * TERRAIN_RES)
	readonly mesh: THREE.Mesh
	readonly water: THREE.Mesh
	/** The ground of each heightmap point: its colour and how thick the grass grows there (the client draws the grass). */
	readonly paint: { colors: Float32Array; grass: Float32Array }
	readonly forests: Patch[] = []
	readonly lakes: Patch[] = []
	/** Shallow marsh pools: passable, slow; roads cross them on causeways. */
	readonly bogs: Patch[] = []
	readonly settlements: Settlement[] = []
	readonly bases: Point[] = [] // [0] = USSR, [1] = Germany
	readonly homes: readonly Point[] // the bases as made (`bases` moves with a breakthrough's front, these never do)
	readonly crossings: Crossing[] = [] // sorted along the river; empty when there is none
	readonly lanes: LanePoint[][] = [] // bases[0] → bases[1], one per crossing (or three open lanes)
	readonly bunkers: Bunker[] = []
	windmill: { x: number; z: number; rot: number } | null = null
	readonly hasRiver: boolean
	readonly riverWidth: number
	readonly hills: number
	readonly archetype: Archetype
	/** The archetype's layout numbers. */
	readonly params: ArchetypeDef
	/** Coast maps: which side of the base axis is the sea (+1 / −1), else 0. */
	readonly coastSign: -1 | 0 | 1
	railway: Railway | null = null
	readonly season: Season
	readonly weather: Weather
	readonly mode: BattleMode
	/** Assault: the side that holds its base. */
	readonly defender: 0 | 1
	/**
	 * Circles nobody owns at the start, equally far from both bases: the encounter's one base in the middle, the
	 * frontline's three points across it (from one flank to the other). A breakthrough's sector points stand in the
	 * two free corners and the middle (`layBreakthrough`), from bases[0]'s side.
	 */
	readonly neutrals: NeutralPoint[] = []
	readonly relief_: Relief
	readonly features: Features
	/** Tree species planted on this map. */
	readonly flora: Flora
	/** Building variants of its villages. */
	readonly kit: BuildingKit
	/** Its stones: a few kinds out of the game's ten, one colour of rock. */
	readonly stone: Stone
	/** Unit vectors of the layout: `d` from bases[0] toward bases[1], `p` perpendicular to it. */
	readonly axis: LayoutAxis
	readonly rnd: Rnd
	/** A stream of its own for what the layout adds on the flanks, so those never shift the rest of a seed's map. */
	readonly flankRnd: Rnd
	/** An earth bank shields each base from the middle of the map. */
	readonly baseBank: boolean
	readonly noise: Simplex2D
	readonly river: River
	/** The painted roads. */
	readonly roads = new RoadNetwork()
	/** The bots' lanes, base to base: not painted, but kept clear like a road. */
	readonly tracks = new RoadNetwork()
	/** Where the roads leave the map. */
	readonly roadExits: RoadExit[] = []
	/** Lane midpoints on maps without a river. */
	readonly anchors: LanePoint[] = []
	/** Natural rolling relief (hills + bumps, no mountains or features), slope-capped; sampled by `heightAnalytic`. */
	private readonly relief: Float32Array
	/** Pillbox pads are levelled once their centres' ground is known (after the layout). */
	private padsReady = false
	/** Field / meadow split for this map: the fbm zone threshold (low = mostly fields). */
	private readonly zoneCut: number

	constructor(
		readonly seed: number,
		spec: MapSpec = {},
	) {
		this.noise = new Simplex2D(seed)
		const r = (this.rnd = mulberry32(seed * 7919 + 13))
		this.mode = spec.mode ?? rollMode(seed)
		const laneRot = axisAngle(r(), this.mode)
		this.axis = { dx: Math.cos(laneRot), dz: Math.sin(laneRot), px: -Math.sin(laneRot), pz: Math.cos(laneRot) }
		this.hills = WORLD.hills * (0.75 + 0.45 * r())
		const style = rollStyle(r)
		// Archetype, its season, revetments, the coast side and the railway come from a stream of their own
		const extra = mulberry32(seed * 2654435 + 101)
		const archetypeRoll = extra()
		this.archetype = rollArchetype(archetypeRoll, this.mode, spec.archetype)
		this.params = ARCHETYPES[this.archetype]
		const season = weighted(extra(), this.params.seasons, 'summer')
		this.season = spec.season ?? (this.archetype === 'classic' ? style.season : season)
		this.weather = askedWeather(spec.weather, this.season) ?? rollWeather(seed, this.season)
		this.defender = mulberry32(seed * 31 + 17)() < 0.5 ? 0 : 1
		this.flankRnd = mulberry32(Math.imul(seed, 2246822519) + 211)
		const more = rollLayoutExtras(seed, this.archetype)
		const relief = more.relief ?? archetypeRelief(this.archetype, style.relief)
		// A valley's sides would lift a breakthrough's corner points out of it
		this.relief_ = this.mode === 'breakthrough' && relief === 'valley' ? 'rolling' : relief
		// Tanks come back to the base in a frontline: there it is always shielded
		this.baseBank = more.baseBank || this.mode === 'frontline'
		this.features = { ...style.features, revetments: extra() < 0.5 }
		;({ flora: this.flora, kit: this.kit, stone: this.stone } = rollLooks(seed, this.archetype))
		this.coastSign = this.archetype === 'coast' ? (extra() < 0.5 ? 1 : -1) : 0
		const wantsRail = extra() < this.params.railway
		const zoneCut = -0.15 + 0.4 * r()
		this.zoneCut = this.params.fields ?? zoneCut
		// The encounter base, the frontline's points and a breakthrough's sectors sit in the open middle of the map: no river runs through them
		this.hasRiver = r() < this.params.riverChance && !NO_RIVER_MODES.includes(this.mode)
		this.riverWidth = WORLD.riverWidth[0] + r() * (WORLD.riverWidth[1] - WORLD.riverWidth[0])
		// The river flows roughly perpendicular to the base axis; its "across" direction is tilted off the axis a little
		this.river = new River(this.hasRiver, this.riverWidth, laneRot + (r() - 0.5) * 0.7, r, this.noise)
		this.homes = placeBases(this.bases, this.axis, r, this.mode)
		// The heights rise on the flank away from any sea
		const side = this.coastSign ? -this.coastSign : more.side
		this.relief = bakeRelief(this.relief_, this.noise, this.hills, this.axis, r() * Math.PI, side)
		if (wantsRail && !this.hasRiver) this.railway = this.layRailway()
		new MapLayout(this).run()
		for (const b of this.bunkers) b.ground = this.heightAnalytic(b.x, b.z, false)
		this.padsReady = true
		this.bake()
		this.paint = groundPaint(this)
		this.mesh = buildTerrainMesh(this, this.paint.colors)
		this.water = buildWaterMesh(this.season, this.archetype === 'swamp')
	}

	/** The railway runs along the line equally far from both bases (through the middle of the map). */
	private layRailway(): Railway {
		const [W, E] = this.bases
		const ground = (x: number, z: number) => 8 + this.reliefAt(x, z)
		const inland = (x: number, z: number) => this.seaward(x, z) < COAST.start - 30
		return new Railway({ x: (W.x + E.x) / 2, z: (W.z + E.z) / 2 }, { x: W.z - E.z, z: E.x - W.x }, ground, inland)
	}

	/** 0 inside the town, 1 well outside it (the railway runs at street level through a town). */
	private outsideTown(x: number, z: number): number {
		const town = this.settlements.find((s) => s.kind === 'town')
		return town ? smoothstep(Math.hypot(x - town.x, z - town.z), town.r * 0.8, town.r * 1.25) : 1
	}

	/** Coast maps: metres toward the sea from the base axis (−∞ elsewhere). */
	seaward(x: number, z: number): number {
		return this.coastSign ? (x * this.axis.px + z * this.axis.pz) * this.coastSign : -Infinity
	}

	/** Distance to the nearest road or lane: what must stay clear for driving (exact within the roads' grid reach). */
	routeDist(x: number, z: number, far = false): number {
		return Math.min(this.roads.dist(x, z, far), this.tracks.dist(x, z, far))
	}

	// ---------------------------------------------------------------- river
	/** Signed distance across the river axis (negative on the bases[0] side); +∞ when the map has no river. */
	riverDist(x: number, z: number): number {
		return this.river.dist(x, z)
	}
	/** −1 / +1 for the two banks, 0 when there is no river. */
	riverSide(x: number, z: number): -1 | 0 | 1 {
		return this.river.side(x, z)
	}
	/** Waypoints through a crossing, starting on the bank `fromSide` (−1 / +1) and ending on the far bank. */
	crossingPath(c: Crossing, fromSide: number): LanePoint[] {
		return crossingPath(c, fromSide)
	}
	/** The bridge whose deck covers (x, z), if any. */
	deckAt(x: number, z: number): Crossing | null {
		return deckAt(this.crossings, x, z)
	}

	// ---------------------------------------------------------------- height & biome (analytic)
	/** Bilinear sample of the baked relief (clamped at the world edge). */
	reliefAt(x: number, z: number): number {
		return sampleClamped(this.relief, x, z)
	}

	/** Normalised distance to a lake centre (1 = its noisy shoreline radius). */
	private lakeD(l: Patch, i: number, x: number, z: number): number {
		const dist = Math.hypot(x - l.x, z - l.z)
		if (dist > l.r * 2.9) return Infinity
		return dist / (l.r * (1 + 0.25 * this.noise.noise(x * 0.02 + i * 13, z * 0.02 - i * 7)))
	}

	/** In a lake's water at least `depth` m deep (not a river's, not a bog's). */
	inLake(x: number, z: number, depth: number): boolean {
		return this.waterDepth(x, z) > depth && this.lakes.some((l, i) => this.lakeD(l, i, x, z) < 1.5)
	}

	/** The ground height at (x, z) from all the map features; baked into the grid once the layout is done. */
	heightAnalytic(x: number, z: number, withBridges = true): number {
		let h = 8 + this.reliefAt(x, z)
		h = this.withMountains(h, x, z)
		if (this.coastSign) h = this.withCoast(h, x, z)
		// Flat ground for bases and settlements (out to their outermost buildings), blended out over a wide ring
		for (const s of this.settlements) h = this.flattened(h, x, z, s.x, s.z, s.r, TERRAIN_GEN.settlementFlat)
		for (const b of this.homes) h = this.flattened(h, x, z, b.x, b.z, baseLevel(this.baseBank))
		if (this.baseBank) h += baseBankAt(this.homes, this.axis, this.routeDist(x, z), x, z)
		// A point keeps the ground the map has there (a height its hill): only the flag's pad is levelled
		for (const n of this.neutrals) h = this.flattened(h + hillAt(n, x, z), x, z, n.x, n.z, POINTS.pad, 1, n.lift)
		if (this.hasRiver) h = this.withRiverValley(h, x, z)
		this.lakes.forEach((l, i) => (h = this.withLake(h, l, i, x, z)))
		this.bogs.forEach((l, i) => (h = this.withBog(h, l, i, x, z)))
		if (this.railway) h = this.railway.shape(h, x, z, this.routeDist(x, z), this.outsideTown(x, z))
		h = this.withCauseway(h, x, z)
		if (this.padsReady) for (const b of this.bunkers) h = padAt(h, x, z, b)
		if (withBridges) for (const c of this.crossings) if (c.kind === 'bridge') h = this.withEmbankment(h, c, x, z)
		return h
	}

	/** Mountains at the edge (none on the sea side of a coast map). */
	private withMountains(h: number, x: number, z: number) {
		const edge = Math.max(Math.abs(x), Math.abs(z))
		const coast = this.coastSign ? 1 - smoothstep(this.seaward(x, z), 120, COAST.start) : 1
		const m = smoothstep(edge, WORLD_HALF - WORLD.mountainBand, WORLD_HALF - 20) * coast
		if (m <= 0) return h
		// A road that leaves the map runs level through a cutting to its tunnel
		const gap = smoothstep(exitDist(this.roadExits, x, z), ...ROADS.tunnel.cut)
		return h + m * m * gap * WORLD.mountainHeight * (0.6 + 0.5 * this.noise.fbm(x * 0.012 + 3, z * 0.012, 3))
	}

	/** The sea: past COAST.start the ground falls away to the sea bed. */
	private withCoast(h: number, x: number, z: number) {
		const c = this.seaward(x, z)
		if (c <= COAST.start) return h
		return h + (COAST.depth - h) * smoothstep(c, COAST.start, COAST.sea)
	}

	private flattened(h: number, x: number, z: number, cx: number, cz: number, r: number, flatTo = 0.55, lift = 0) {
		const d = Math.hypot(x - cx, z - cz) / r
		if (d >= 1.7) return h
		const flat = Math.max(WATER_LEVEL + 3, 8 + this.reliefAt(cx, cz)) + lift
		return flat + (h - flat) * smoothstep(d, flatTo, 1.7)
	}

	/**
	 * River valley: the bed, a low bank up to the floodplain a couple of metres above the water, then the valley side
	 * climbing gently back to the surrounding ground; fords raise the bed.
	 */
	private withRiverValley(h: number, x: number, z: number) {
		const rd = Math.abs(this.riverDist(x, z))
		const w = this.riverWidth / 2
		const plain = Math.min(h, WATER_LEVEL + TERRAIN_GEN.floodplain)
		// The valley side is wider where the surrounding ground is higher (slope ≤ ~0.15)
		const sideW = 90 + Math.max(0, h - plain - 6) * 8
		if (rd >= w + TERRAIN_GEN.riverBank + sideW) return h
		const ground =
			plain + (h - plain) * smoothstep(rd, w + TERRAIN_GEN.riverBank, w + TERRAIN_GEN.riverBank + sideW)
		let fordK = 0
		for (const c of this.crossings) {
			if (c.kind !== 'ford') continue
			const along = Math.abs(-(x - c.x) * c.nz + (z - c.z) * c.nx)
			fordK = Math.max(fordK, 1 - smoothstep(along, 10, c.half))
		}
		const bed = WATER_LEVEL - 2.4 + fordK * 1.9 + 0.4 * this.noise.noise(x * 0.1, z * 0.1)
		const k = smoothstep(rd, w, w + TERRAIN_GEN.riverBank)
		return rd < w ? bed : bed + (Math.max(ground, bed + 1) - bed) * k
	}

	/**
	 * Lakes: a bowl with a noisy shoreline. The land around is held near the water level and only climbs back to the
	 * natural ground beyond 1.5 r, so the shore itself is a gentle ramp.
	 */
	private withLake(h: number, l: Patch, i: number, x: number, z: number) {
		const d = this.lakeD(l, i, x, z)
		if (d >= 2.8) return h
		const bed = WATER_LEVEL - 3.5 + 0.4 * this.noise.noise(x * 0.1, z * 0.1)
		const basin = Math.min(h, WATER_LEVEL + 4)
		const rim = basin + (h - basin) * smoothstep(d, 1.4, 2.8)
		const k = smoothstep(d, 0.35, 1.5)
		return d < 0.35 ? bed : bed + (Math.max(rim, bed + 1) - bed) * k
	}

	/**
	 * Bogs: a shallow pool (0.5–1 m of water, passable but slow) with the ground around held just above the water,
	 * so a marsh rather than a bowl.
	 */
	private withBog(h: number, l: Patch, i: number, x: number, z: number) {
		const d = this.lakeD(l, i + 40, x, z)
		if (d >= 2.4) return h
		const bed = WATER_LEVEL - 0.75 + 0.25 * this.noise.noise(x * 0.15, z * 0.15)
		const basin = Math.min(h, WATER_LEVEL + 1.5)
		const rim = basin + (h - basin) * smoothstep(d, 1.2, 2.4)
		return bed + (Math.max(rim, bed + 0.3) - bed) * smoothstep(d, 0.6, 1.25)
	}

	/**
	 * Roads never drown: a low causeway carries them through hollows, also along the river, except in the channel
	 * itself and at the crossings (a ford goes into the water on purpose, a bridge has its own embankment).
	 */
	private withCauseway(h: number, x: number, z: number) {
		if (h >= WATER_LEVEL + 1 || this.nearCrossing(x, z)) return h
		const rdist = this.routeDist(x, z)
		if (rdist >= 14) return h
		return h + (WATER_LEVEL + 1 - h) * (1 - smoothstep(rdist, 5, 14))
	}

	/** In the river channel, or close enough to a crossing that the road there is the crossing's own. */
	private nearCrossing(x: number, z: number): boolean {
		if (!this.hasRiver) return false
		return Math.abs(this.riverDist(x, z)) <= this.riverWidth / 2 + 2 || nearCrossing(this.crossings, x, z)
	}

	/** Bridge embankments: flat at deck height past each deck end, then rising to the natural ground over the ramp. */
	private withEmbankment(h: number, c: Crossing, x: number, z: number) {
		const dx = x - c.x
		const dz = z - c.z
		const reach = c.half + c.ramp + 24
		if (Math.abs(dx) > reach || Math.abs(dz) > reach) return h
		const along = Math.abs(dx * c.nx + dz * c.nz)
		const across = Math.abs(-dx * c.nz + dz * c.nx)
		if (along < c.half - 12 || along > c.half + c.ramp || across > c.hw + 22) return h
		// Under the last metres of the deck the bank is cut so it never pokes through; past the end, the embankment
		// climbs linearly: the gentlest climb for a given ramp
		const ramp = THREE.MathUtils.clamp((along - c.half - 2) / (c.ramp - 2), 0, 1)
		const emb = along < c.half - 3 ? Math.min(h, c.h - 0.2) : c.h + (Math.max(h, WATER_LEVEL + 1.2) - c.h) * ramp
		// Side slopes no steeper than ~0.33: the shoulder widens with the embankment's height
		return h + (emb - h) * (1 - smoothstep(across, c.hw, c.hw + Math.max(4, Math.abs(emb - h) * 3)))
	}

	/** On the muddy shore of a lake or in a bog. */
	private boggy(x: number, z: number): boolean {
		return (
			this.lakes.some((l, i) => this.lakeD(l, i, x, z) < 0.8) ||
			this.bogs.some((l, i) => this.lakeD(l, i + 40, x, z) < 1.45)
		)
	}

	biomeAnalytic(x: number, z: number, h: number): Biome {
		if (h < WATER_LEVEL + 0.2) return 'water'
		if (this.seaward(x, z) > COAST.start - 40 && h < WATER_LEVEL + COAST.beach) return 'sand'
		const edge = Math.max(Math.abs(x), Math.abs(z))
		const road = this.roads.dist(x, z)
		// A road keeps its paint over the mountain rim, where it leaves the map
		if (road >= 4.5 && (h > 26 || edge > WORLD_HALF - WORLD.mountainBand + 40)) return 'mountain'
		if (onBridgeRamp(this.crossings, x, z)) return 'road'
		if (Math.abs(this.riverDist(x, z)) < this.riverWidth / 2 + 7) return 'mud'
		if (this.boggy(x, z)) return 'mud'
		for (const b of this.homes) if (inYard(b, TERRAIN_GEN.baseBiomeRadius, x, z)) return 'base'
		for (const n of this.neutrals) if (inYard(n, POINTS.pad, x, z)) return 'base'
		// Roads before settlements: a road through a village or the town keeps its paint, its speed and its houses off it
		if (road < 4.5) return 'road'
		for (const s of this.settlements) if (inPlace(s, x, z)) return s.kind
		if (this.railway?.onTrack(x, z, this.routeDist(x, z))) return 'rail'
		if (!inGroveCircle(this.neutrals, x, z)) for (const f of this.forests) if (inWood(f, x, z)) return 'forest'
		const zone = this.noise.fbm(x * 0.006 + 11, z * 0.006 - 5, 2)
		return zone > this.zoneCut ? 'field' : 'meadow'
	}

	private bake() {
		const each = (visit: (k: number, x: number, z: number) => void) => {
			for (let j = 0; j < TERRAIN_RES; j++)
				for (let i = 0; i < TERRAIN_RES; i++)
					visit(j * TERRAIN_RES + i, -WORLD_HALF + i * cellSize(), -WORLD_HALF + j * cellSize())
		}
		each((k, x, z) => (this.heights[k] = this.heightAnalytic(x, z)))
		this.finishGround(each)
		each((k, x, z) => (this.biomes[k] = BIOME_ID.indexOf(this.biomeAnalytic(x, z, this.heights[k]))))
	}

	/**
	 * The last pass over the baked heights (`TERRAIN_GEN.roadBed`, `featureSlope`): a level bed under every road,
	 * so a road along a hillside does not lean with it, then no slope left that a vehicle cannot climb.
	 */
	private finishGround(each: (visit: (k: number, x: number, z: number) => void) => void) {
		const G = TERRAIN_GEN
		const natural = this.heights.slice()
		const fixed = new Uint8Array(natural.length)
		const on: Point = { x: 0, z: 0 }
		const rim = WORLD_HALF - WORLD.mountainBand - cellSize()
		each((k, x, z) => {
			const h = natural[k]
			// What keeps its shape: the mountains, a bridge and its ramps, the railway's bank, a bunker's pad
			const built =
				Math.max(Math.abs(x), Math.abs(z)) > rim ||
				nearCrossing(this.crossings, x, z) ||
				(this.railway !== null && Math.abs(this.railway.shape(h, x, z, this.routeDist(x, z)) - h) > 0.05) ||
				this.bunkers.some((b) => Math.hypot(b.x - x, b.z - z) < G.bunkerPad.blend)
			if (built) {
				fixed[k] = 1
				return
			}
			if (h < WATER_LEVEL + 1) return // a causeway or a ford: the road is laid there already
			const d = this.roads.closest(x, z, on)
			if (d >= G.roadBed[1]) return
			const bed = sampleClamped(natural, on.x, on.z)
			this.heights[k] = bed + (h - bed) * smoothstep(d, G.roadBed[0], G.roadBed[1])
			if (d < G.roadBed[0]) fixed[k] = 1
		})
		settleSlopes(this.heights, G.featureSlope, G.featurePasses, fixed)
	}

	// ---------------------------------------------------------------- queries
	/** Bilinear height of the ground itself from the baked grid (bridge decks ignored). Outside the world → a wall. */
	ground(x: number, z: number): number {
		const n = TERRAIN_RES - 1
		const fx = ((x + WORLD_HALF) / (WORLD_HALF * 2)) * n
		const fz = ((z + WORLD_HALF) / (WORLD_HALF * 2)) * n
		if (fx < 0 || fz < 0 || fx >= n || fz >= n) return TERRAIN_GEN.outsideHeight
		const i = Math.floor(fx)
		const j = Math.floor(fz)
		const tx = fx - i
		const tz = fz - j
		const h = this.heights
		const r = TERRAIN_RES
		const a = h[j * r + i]
		const b = h[j * r + i + 1]
		const c = h[(j + 1) * r + i]
		const d = h[(j + 1) * r + i + 1]
		return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
	}

	/** Surface height: the ground, or a bridge deck where one spans it. */
	height(x: number, z: number): number {
		const deck = this.deckAt(x, z)
		return Math.max(this.ground(x, z), deck ? deck.h : -Infinity)
	}

	biome(x: number, z: number): Biome {
		if (this.deckAt(x, z)) return 'road'
		const n = TERRAIN_RES - 1
		const i = Math.round(((x + WORLD_HALF) / (WORLD_HALF * 2)) * n)
		const j = Math.round(((z + WORLD_HALF) / (WORLD_HALF * 2)) * n)
		if (i < 0 || j < 0 || i > n || j > n) return 'mountain'
		return BIOME_ID[this.biomes[j * TERRAIN_RES + i]]
	}

	waterDepth(x: number, z: number): number {
		return Math.max(0, WATER_LEVEL - this.height(x, z))
	}

	/** Height gradient (rise per metre along x and z) by central differences. */
	gradient(x: number, z: number, out: THREE.Vector2): THREE.Vector2 {
		const e = 1.5
		out.set(
			(this.height(x + e, z) - this.height(x - e, z)) / (2 * e),
			(this.height(x, z + e) - this.height(x, z - e)) / (2 * e),
		)
		return out
	}

	/** Unit surface normal. */
	normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
		const e = 1.5
		out.set(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e))
		return out.normalize()
	}

	/** Ground movement multiplier at a point (surface type, water depth). */
	surfaceSpeed(x: number, z: number): number {
		const b = this.biome(x, z)
		if (b === 'water') return this.waterDepth(x, z) > DRIVE.deepWater ? 0 : BIOME_SPEED.water
		return BIOME_SPEED[b]
	}

	passable(x: number, z: number): boolean {
		if (this.waterDepth(x, z) > DRIVE.deepWater) return false
		return this.gradient(x, z, tmpG).length() < TERRAIN_GEN.maxPassableGradient
	}

	/** Heightmap line of sight between two eye points (buildings are checked separately). */
	lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
		const d = Math.hypot(bx - ax, bz - az)
		const steps = Math.max(2, Math.ceil(d / SPOTTING.losStep))
		for (let i = 1; i < steps; i++) {
			const t = i / steps
			if (this.height(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t) return false
		}
		return true
	}

	/** Random open spot near (cx, cz): no water, gentle slope, no bridge, nothing `blocked` there. Else the centre. */
	findSpot(cx: number, cz: number, radius: number, avoid: Point[] = [], away = 10, blocked?: Blocked): Point {
		for (let t = 0; t < 200; t++) {
			const a = Math.random() * Math.PI * 2
			const d = Math.sqrt(Math.random()) * radius
			const x = cx + Math.cos(a) * d
			const z = cz + Math.sin(a) * d
			if (!this.passable(x, z) || this.waterDepth(x, z) > 0 || this.deckAt(x, z)) continue
			if (avoid.some((p) => Math.hypot(p.x - x, p.z - z) < away) || blocked?.(x, z)) continue
			return { x, z }
		}
		return { x: cx, z: cz }
	}
}
