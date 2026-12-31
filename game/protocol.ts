import type { AmmoId, Archetype, BattleMode, Build, SeasonId, StructureState, Weather } from './config'
import type { HitResult } from './combat/armor'
import type { SplashHit } from './combat/shells'
import type { Outcome, Phase } from './match/match'
import type { MapChoice } from './world/choice'
import type { Signal, SignalKind, SignalNote, SignalSay } from './ai/comms'
import type { BattleStats } from './tank/crew'

// What the browser and the ranked server say to each other (JSON over one WebSocket), and the server's state for the
// garage (`GET /status`). Requirements: docs/online.md.

/**
 * Both ends must speak the same version: a client with another one is told to reload the page. Raised by a change to
 * the messages, and by one to map generation: each end builds the battle's map from its seed.
 */
export const PROTOCOL = 21
export const DEFAULT_PORT = 3100
/**
 * The ranked server speaks another version than the page: `reload` (the page is older: a new one is out) or
 * `updating` (the server is older: it is being updated).
 */
export type Mismatch = 'reload' | 'updating'
/** Simulation steps per second on the server; a snapshot goes out with every step. */
export const TICK_RATE = 30
/** How far behind the newest snapshot the browser draws, s: two steps, so there are always two snapshots to blend. */
export const INTERP_DELAY = 2 / TICK_RATE
/** The browser's side of an online battle. */
export const ONLINE = {
	/** s between two questions to the server about its state, while the garage is open. */
	statusEvery: 2,
	/** s between two questions to the hosting about where the server is, while it does not answer, and how many times. */
	findEvery: 10,
	findTries: 6,
	/** The same while the hosting names no server (one may be set up later), or has stopped answering. */
	findIdle: 300,
	/** s before the player's totals are asked for again when the hosting did not answer, and how many times. */
	recordsRetry: 5,
	recordsTries: 3,
	/** s after an online battle before the player's totals are asked for again (the server reports it to the hosting). */
	recordsAfter: 2,
	/**
	 * Battles fought while the hosting was out of reach wait in the browser to be reported: at most this many (the
	 * newest), none older than this many days. The API takes no more, nor older (`offlineMax`, `offlineWindow` in
	 * api/app/Config/Game.php).
	 */
	offlineMax: 20,
	offlineDays: 7,
	/** s between two pings in a battle (the round trip shown on the HUD), and the share a new one moves the shown value. */
	pingEvery: 2,
	pingBlend: 0.5,
}

/**
 * The room before a network battle: everyone stands at their base on the map and says when they are ready. The
 * battle begins when all are; nobody can hold the others up.
 */
export const ROOM = {
	/** s from the first «Готов» (Ready) to the start, whoever is still not ready. */
	readyTime: 60,
	/** s the room lasts at most, even with nobody ready. */
	maxTime: 300,
}

/** The server's state, for the garage. */
export interface ServerStatus {
	protocol: number
	state: 'idle' | 'battle'
	/** The battle in progress. */
	battle?: {
		mode: BattleMode
		season: SeasonId
		weather: Weather
		phase: Phase
		/** People are still gathering: the battle has not begun. */
		waiting: boolean
		roundLeft: number
		/** People on each side, and the bots' vehicles still in the battle there (a person can take the place of one). */
		humans: [number, number]
		free: [number, number]
	}
}

/** A map both ends build the same: the seed and everything that would otherwise be rolled. */
export interface MapSeed {
	seed: number
	mode: BattleMode
	season: SeasonId
	weather: Weather
	archetype: Archetype
}

export interface SeatInfo {
	/** Vehicle id (`TANKS`). */
	def: string
	/** The build laid on it (`tuned`): a person's own, a bot's dealt at random. */
	build: Build
	team: 0 | 1
	name: string
	human: boolean
	/** The level of the person's rank (0: a bot, or a person the API did not name). */
	level: number
}

/** A vehicle the player's side sees, in a snapshot: a bare list, to keep it short; `V` names its places. */
export type SeenTank = [
	x: number,
	z: number,
	yaw: number,
	turretYaw: number,
	gunPitch: number,
	speed: number,
	yawRate: number,
	hp: number,
	/** Which of `F` hold. */
	flags: number,
	kills: number,
	damage: number,
	/** Its battle score (`scoreOf`). */
	score: number,
]

/** The places of a `SeenTank`. */
export const V = {
	x: 0,
	z: 1,
	yaw: 2,
	turretYaw: 3,
	gunPitch: 4,
	speed: 5,
	yawRate: 6,
	hp: 7,
	flags: 8,
	kills: 9,
	damage: 10,
	score: 11,
} as const

/** A vehicle in a snapshot; 0: an enemy the player's side does not see. */
export type TankSnap = SeenTank | 0

/** `setUp`: a siege mortar set up or being set up. */
export const F = {
	alive: 1,
	burning: 2,
	tracked: 4,
	shield: 8,
	setUp: 16,
} as const

/** The player's own vehicle: what only its HUD shows. */
export interface OwnSnap {
	reload: number
	reloadFull: number
	bloom: number
	ammo: AmmoId
	count: Record<AmmoId, number>
	/** s left: track, gun, engine, turret ring, ammunition rack, fire. */
	mods: [number, number, number, number, number, number]
	/** Wounded: commander, gunner, driver, loader. */
	crew: [boolean, boolean, boolean, boolean]
	/** Still unused: repair kit, medkit, extinguisher. */
	kits: [boolean, boolean, boolean]
	/** The enemy sees the vehicle. */
	seen: boolean
	/** At a supply station: taking on shells and consumables, and being repaired too ('repair'); null: not. */
	resupply: 'supply' | 'repair' | null
	salvoLeft: number
	/** Rounds left in a magazine gun's magazines (0: fresh ones). */
	mag: number
	spots: number
	/** The vehicle's score by what it is made of (`SCORE_PARTS`, whole points): the battle screen shows what comes in. */
	parts: number[]
	/** Knocked out in a mode with returns: s until the vehicle is back in the battle; −1 otherwise. */
	wait: number
	/**
	 * The last of the player's inputs (`n`) the vehicle in this snapshot has been driven on (0: none yet): the browser
	 * drives it on from here with the ones sent after it.
	 */
	ack: number
}

/**
 * The score of a mode with returns: each side's reserves (null: not counted, a breakthrough's defenders), the
 * sector fought over and the sectors taken (both 0 outside a breakthrough), and a breakthrough's overtime
 * (`Breakthrough.overtime`).
 */
export type FrontSnap = [number | null, number | null, number, number, boolean]

/** A base circle: points, owner (−1 neutral), the side taking it (−1 nobody), contested. */
type ZoneSnap = [number, number, number, boolean]

/** A supply station, in the battle's order (`Stations.list`): s of rebuilding left, put up. */
type StationSnap = [number, boolean]

/** Things that happened in a step, in their order. Vehicles are named by their seat number. */
export type NetEvent =
	| {
			e: 'fire'
			id: number
			by: number
			/** Origin and direction. */
			o: [number, number, number]
			d: [number, number, number]
			speed: number
			ammo: AmmoId
			pen: number
			dmg: number
			caliber: number
			splash: number
			howitzer: boolean
			rocket: boolean
			shock: boolean
	  }
	| { e: 'hit'; target: number; by: number; hit: HitResult; ammo: AmmoId }
	| {
			e: 'impact'
			id: number
			by: number
			x: number
			y: number
			z: number
			he: boolean
			splash: number
			shock: boolean
			/** m around the burst in which trees, haystacks and fences go down (0: none). */
			fell: number
			/** It burst on a building, a rock, a tree or a supply station. */
			solid: boolean
			/** It struck a building or a bridge. */
			wall: boolean
	  }
	/** Trees came down (rammed, shot through, blown over): `[index in the map's trees, dirX, dirZ]` each. */
	| { e: 'trees'; fell: [number, number, number][] }
	/**
	 * Buildings and bridges went down a state: `[structure number, state]` each. `quiet`: not just now, the state of
	 * the battle told to a player joining it.
	 */
	| { e: 'ruin'; s: [number, StructureState][]; quiet?: boolean }
	/** An HE blast beside a vehicle: hit points, and what its fragments did (`SplashHit`). */
	| ({ e: 'splash'; target: number; by: number } & SplashHit)
	| { e: 'dead'; tank: number; by: number; detonated: boolean }
	/**
	 * A seat changed hands. A person came: the bot's vehicle is gone and theirs (`def`) stands at the base. A person
	 * left: a bot drives their vehicle on.
	 */
	| { e: 'seat'; tank: number; name: string; human: boolean; level: number; def: string; build: Build }
	/** A knocked-out vehicle is back in the battle, whole (every mode but a skirmish). */
	| { e: 'back'; tank: number }
	| SignalEvent

/**
 * A team signal (`game/ai/comms.ts`), told only to its own side. Seats and circles by number, −1 for none; the mark
 * stays `life` s; `ans`: who has answered it; an answer names its request (`re`) and who has answered that one now.
 */
export interface SignalEvent {
	e: 'signal'
	id: number
	sig: Signal
	kind: SignalKind
	by: number
	say: SignalSay
	on: number
	at: [number, number] | null
	zone: number
	life: number
	ans: number[]
	re: number
	reAns: number[]
	/** For the sender: why nothing will come of it, or ''. */
	note: SignalNote
}

/** The room before the battle, while people gather in it. */
export interface RoomSnap {
	/** s until the battle begins whoever is ready. */
	left: number
	/** Somebody is ready: the last minute is running. */
	counting: boolean
	/** Seats of the people in the room, and of those of them who are ready. */
	people: number[]
	ready: number[]
}

export interface Snapshot {
	t: 'snap'
	time: number
	/** Null once the battle has begun (its countdown included). */
	room: RoomSnap | null
	phase: Phase
	/** Countdown left, s. */
	timer: number
	roundLeft: number
	tanks: TankSnap[]
	zones: ZoneSnap[]
	stations: StationSnap[]
	/** Null in a mode without reserves. */
	front: FrontSnap | null
	me: OwnSnap
	ev: NetEvent[]
}

/** One vehicle's numbers in the battle's result. */
export interface TankResult {
	kills: number
	damageDealt: number
	damageTaken: number
	deaths: number
	spots: number
	/** Most enemies alive while it was the last of its team (the Kolobanov medal). */
	lastStand: number
	stats: BattleStats
}

export type ServerMsg =
	| {
			t: 'welcome'
			/** The player's seat. */
			you: number
			map: MapSeed
			seats: SeatInfo[]
			/** Where everything is right now. */
			snap: Snapshot
	  }
	| Snapshot
	| { t: 'result'; winner: 0 | 1 | -1; outcome: Outcome; tanks: TankResult[] }
	/** The request was turned down, and why (the client puts it into words: `refused.*`). */
	| { t: 'refused'; code: RefusalCode }
	/** The answer to a ping, with its moment sent back. */
	| { t: 'pong'; at: number }

/** Why the server turned a request down. */
export type RefusalCode =
	| 'outdated' // another protocol: the page is older than the server
	| 'unknownVehicle'
	| 'battleRunning' // a new battle asked for while one is on
	| 'battleOver' // a battle to join that has ended
	| 'alreadyIn' // the player has a seat in it already
	| 'sideFull' // seven people on that side
	| 'noVehicles' // no bot of that side left to take the place of

export type ClientMsg =
	/**
	 * `build`, `level`: the vehicle's tuning and its level, as the browser has them (the server cuts them to size).
	 * `ticket`: the hosting's proof of who the player is ('' for a guest, whose battle is not recorded).
	 */
	| { t: 'create'; protocol: number; tank: string; build: Build; level: number; ticket: string; choice: MapChoice }
	| { t: 'join'; protocol: number; tank: string; build: Build; level: number; ticket: string }
	/**
	 * One step's controls, numbered (`n`, from 1): throttle, steer, the aim point, the step of the gun sight looked through, 0 out of it (the crew
	 * looks along the turret). Sent once a step; the server acts on them one a step, in order (`OwnSnap.ack`).
	 */
	| {
			t: 'input'
			n: number
			th: number
			st: number
			aim: [number, number, number]
			sight: number
	  }
	/**
	 * The trigger. `view`: the battle's clock of the snapshot the browser was drawing (a newer browser says it), so
	 * the server judges the shell against the vehicles where the player saw them.
	 */
	| { t: 'fire'; view?: number }
	/** In the room before the battle: the player is ready. */
	| { t: 'ready' }
	| { t: 'ammo'; id: AmmoId }
	| { t: 'kit'; kit: 'repair' | 'medkit' | 'extinguisher' }
	/** A siege mortar: let the hull down to fire, or raise it to drive. */
	| { t: 'setUp' }
	/** A team signal from the ring: the seat under the reticle when it opened (−1: none) and the point on the ground. */
	| { t: 'signal'; sig: Signal; tank: number; x: number; z: number }
	/** A mode with returns: where the waiting player wants to come back, a circle by its number or −1 for the base. */
	| { t: 'spawn'; zone: number }
	/** How long the way to the server and back is: `at` (the browser's clock, ms) comes back in a `pong`. */
	| { t: 'ping'; at: number }
