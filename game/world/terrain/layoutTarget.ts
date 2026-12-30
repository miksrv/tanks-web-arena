import type { ArchetypeDef, BattleMode } from '../../config'
import type { Railway } from './railway'
import type { River } from './river'
import type { RoadExit } from './roads'
import type { RoadNetwork } from './roadNetwork'
import type {
	Bunker,
	Crossing,
	Features,
	LanePoint,
	LayoutAxis,
	NeutralPoint,
	Patch,
	PlaceKind,
	Point,
	Relief,
	Rnd,
	Settlement,
} from './types'

/** The terrain state the layout fills in (Terrain implements it). */
export interface LayoutTarget {
	readonly rnd: Rnd
	readonly flankRnd: Rnd
	/** The districts' own stream (`districts.ts`). */
	readonly districtRnd: Rnd
	/** The place the map board asked for (`MapSpec.place`). */
	readonly place?: PlaceKind
	readonly axis: LayoutAxis
	readonly bases: Point[]
	readonly features: Features
	readonly river: River
	readonly hasRiver: boolean
	readonly riverWidth: number
	readonly crossings: Crossing[]
	readonly settlements: Settlement[]
	readonly forests: Patch[]
	readonly lakes: Patch[]
	readonly bogs: Patch[]
	readonly bunkers: Bunker[]
	readonly lanes: LanePoint[][]
	readonly roads: RoadNetwork
	readonly tracks: RoadNetwork
	readonly streets: RoadNetwork
	readonly roadExits: RoadExit[]
	routeDist(x: number, z: number, far?: boolean): number
	readonly anchors: LanePoint[]
	readonly mode: BattleMode
	readonly defender: 0 | 1
	readonly params: ArchetypeDef
	readonly relief_: Relief
	readonly railway: Railway | null
	readonly neutrals: NeutralPoint[]
	windmill: { x: number; z: number; rot: number } | null
	heightAnalytic(x: number, z: number, withBridges?: boolean): number
	reliefAt(x: number, z: number): number
	seaward(x: number, z: number): number
}
