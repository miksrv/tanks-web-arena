import type { Role } from './types'

// Combat, driving and spotting tunables. Units: metres, seconds, millimetres of armour, hit points.

export const COMBAT = {
	penRng: 0.25, // ±25 % on penetration
	dmgRng: 0.25, // ±25 % on damage
	overmatch: 3, // caliber ≥ 3 × plate thickness: no ricochet, stronger normalisation (the slope still counts)
	heNonPenFactor: 0.5, // HE that fails to penetrate: dmg × 0.5 − armour × heArmorFactor
	heArmorFactor: 1.1, // each mm of armour takes this much off a blast (non-penetrating HE and splash)
	minSlopeCos: 0.2, // cap on the slope multiplier of effective armour (1 / 0.2 = 5×)
	guessSlopeCos: 0.35, // the same cap where armour is only guessed from a tank's facing (the reticle, the bots)
	overmatchNormalization: 1.4, // × the shell's normalisation when its caliber overmatches the plate
	splashDamage: 0.6, // HE splash: share of the shell's damage at the centre of the blast, falling to 0 at its edge
	splashRng: 0.5, // ± half of this on splash damage
	splashHullShare: 0.5, // share of a tank's radius taken off its distance to the blast
	splashPerCaliber: 1 / 40, // default blast radius, m per mm of caliber…
	splashMin: 1.5, // …but at least this, m
	trackHitChance: 0.6, // side/low hit on the running gear breaks a track
	trackRepair: 45, // s to put a track back on without a repair kit
	trackAbsorb: 0.5, // hull damage multiplier when the running gear is struck
	engineFireChance: 0.25, // penetrating hit on the engine compartment
	engineHitChance: 0.4, // …otherwise the engine may be damaged: top speed and acceleration × engineSpeed
	engineSpeed: 0.5,
	engineTime: 15, // s, unless repaired
	engineShare: 0.3, // rear share of the hull length over the engine (side hits there reach it)
	fireDps: 25, // hp/s while burning
	fireTime: 8, // s, unless extinguished
	gunDamageChance: 0.15, // penetrating hit on the turret front: dispersion × gunDamageDispersion for a while
	gunDamageDispersion: 1.5,
	gunDamageElev: 0.5, // …and the gun elevates at this share of its speed
	mantletGunChance: 0.5, // …through the mantlet itself
	gunDamageTime: 12,
	ringChance: 0.35, // penetrating hit low on the turret: traverse × ringTurn
	ringTurn: 0.4,
	ringTime: 15,
	ringShare: 0.3, // lower share of the turret height around the ring
	ammoRackChance: 0.045, // penetrating side hit on the hull or a turret hit from the side or rear: the rack detonates
	rackDamageChance: 0.18, // …otherwise it may only be damaged: reload ×rackReload for rackDamageTime
	rackReload: 1.35,
	rackDamageTime: 15,
	ramDamageMult: 1.4, // × relative speed × mass ratio (wrecks stay as cover until the round ends)
	shellLife: 6, // s, max flight
	howitzerShellLife: 18, // s, howitzer shells fly longer arcs (the siege mortar's longest)
	tracerLen: 10, // m
	maxShells: 128,
	groundStep: 1, // m between ground samples along a shell's step (a crest narrower than this can be missed)
	treeTrunk: 0.7, // m per unit of tree scale: a shell passing this close to a trunk (below its top) brings the tree down and bursts on it
	groundRefine: 6, // halvings of the sample gap that place a ground impact (1 m → 1.6 cm)
	outOfWorld: 2000, // m from the centre: a shell this far out is dropped
	longShot: 250, // m: a penetration from this far counts toward the sniper medal
	swapReloadMax: 2.5, // s: changing shells costs at most this much reload
	salvoInterval: 0.1, // s between the rockets of a salvo (unless the launcher sets its own)
	aimPast: 2, // m the aim ray runs on past the reticle point, to be sure to enter the box
}

/**
 * Howitzers do not use a fixed muzzle velocity: as in World of Tanks the shell is lobbed on an arc that arrives in a
 * few seconds, so the time of flight is a law of the distance and the launch velocity is derived from it. The
 * stronger "gravity" keeps the arc high enough to clear any hill while staying quick.
 */
export const HOWITZER = {
	gravity: 40, // m/s², for howitzer shells only
	minTime: 2.0, // s of flight at point blank
	timePerMetre: 1 / 150, // + s per metre of range (300 m → 4 s, 900 m → 8 s)
	maxRange: 1150, // m, enough to reach across the whole map
}

/**
 * Rocket mortar (`gun.mortar`, the Sturmtiger): the 350 kg round is hoisted by a crane, so it is loaded at a halt
 * (and so are the rocket launchers' rails, `gun.salvo`: the crew climbs out to load them), and its blast is a shock wave (`HE_FRAG.kinds.shock`) that works on what the splash damage alone would spare.
 */
export const MORTAR = {
	standSpeed: 1, // m/s: slower than this the crew loads at full speed (the rocket launchers' rails too)
	movingReload: 0.4, // × loading speed while the vehicle moves faster
	fellRadius: 1.3, // × the blast radius: trees, haystacks and fences inside go down
	trailStep: 0.03, // s between the smoke puffs behind the rocket
	shake: 0.9, // camera shake of the shot for the player
	shellLife: 12, // s of flight: the slow round (153 m/s) still crosses the whole map
}

/**
 * Siege mortar (`gun.siege`, the Karl): before it fires the crew lets the hull down onto the ground, and it must be
 * raised again before the vehicle can move; the shell flies a slower, steeper arc than a howitzer's, and the flash of
 * the shot shows the vehicle to the enemy wherever it stands.
 */
export const SIEGE = {
	setUp: 4, // s to let the hull down (and as long to raise it)
	drop: 0.15, // m the hull and the mortar sink when set up (looks only)
	flight: 1.5, // × the howitzer's time of flight (`HOWITZER`): 900 m → 12 s
	reveal: 6, // s the enemy sees the vehicle after its shot
	laid: 0.05, // rad: the barrel this close to the aim point's elevation may fire
}

/** What kind of HE a shell is, for its fragments (`HE_FRAG`). */
export type FragKind = 'gun' | 'heavy' | 'howitzer' | 'rockets' | 'shock'

/**
 * Chances that an HE burst's fragments and blast wave do something besides hit points: knock a track off, wound one
 * man (and, with `crew2`, a second one too), jam the turret ring. They hold at the centre of the blast and for a
 * direct hit that did not go through, falling to `edge` × at the blast's edge.
 */
export interface FragDef {
	track: number
	crew: number
	crew2: number
	ring: number
	edge: number
	/** Only a blast that gets through the roof does anything (a small shell against armour does nothing). */
	roof: boolean
	/** A direct hit that does not go through rolls too (a penetration rolls the modules inside instead). */
	direct: boolean
}

/**
 * HE fragments. Big HE is a nuisance even when the armour holds: the artillery and the heavy guns break tracks,
 * wound crews and now and then jam a turret with a shell that lands beside a tank. Rockets do little damage but come
 * in a salvo spread over a wide patch: each rolls on its own, so one salvo nearby nearly always breaks a track.
 */
export const HE_FRAG = {
	heavyCaliber: 100, // mm: a direct-fire gun this big fires "heavy" HE
	turretTrack: 0.4, // × the track chance of a direct hit on the turret: the running gear is far below it
	maxCrew: 0.9, // at most this chance of a wound, open-topped vehicles included (× CREW.openTopSplash)
	kinds: {
		gun: { track: 0.3, crew: 0.12, crew2: 0, ring: 0, edge: 0, roof: true, direct: false },
		heavy: { track: 0.65, crew: 0.35, crew2: 0.3, ring: 0.12, edge: 0.3, roof: false, direct: true },
		howitzer: { track: 0.85, crew: 0.45, crew2: 0.35, ring: 0.15, edge: 0.5, roof: false, direct: true },
		rockets: { track: 0.5, crew: 0.2, crew2: 0.25, ring: 0.05, edge: 0.6, roof: false, direct: true },
		shock: { track: 0.9, crew: 0.6, crew2: 0.5, ring: 0.25, edge: 0, roof: false, direct: true },
	} as Record<FragKind, FragDef>,
}

/** Hulls against walls, props and each other. */
export const COLLISION = {
	hullPad: 0.15, // m added to half the hull width for the three collision circles
	wallDamping: 4, // 1/s: how fast speed into an obstacle bleeds off (× how head-on the contact is)
	crushRate: 4, // 1/s: how fast a crushed prop's slowdown sets in
	ramMinSpeed: 3, // m/s closing speed for a ram
	ramSpeedKept: 0.3, // share of its speed each tank keeps after a ram
	rammerBonus: 2, // × damage to the rammed vehicle
	nudgeSlide: 1.5, // m/s sideways slide around a hull in the way
	nudgeDrag: 0.92, // speed kept per 1/60 s while nudging another hull
}

/** Weak and strong spots inside the hull and turret boxes, and how a struck face is classified. */
export const ZONES = {
	lowerFront: 0.75, // lower front plate × the front armour (unless the vehicle sets `armor.lowerFront`)
	lowerShare: 0.45, // lower share of the hull box height that is the lower plate
	mantlet: 1.3, // × the turret front
	mantletW: 0.35, // default mantlet width as a share of the turret width
	mantletBand: 0.3, // share of the turret height above and below the trunnions
	cupola: 0.7, // × the turret side
	cupolaR: 0.3, // m, half-size of the cupola box
	cupolaH: 0.3, // m above the roof
	cupolaWound: 0.6, // chance a penetrated cupola wounds the commander
	topNormalY: 0.7, // a struck face whose normal points up more than this is the roof
	frontDot: 0.6, // |cos| to the hull axis beyond which a vertical face counts as front / rear
	trackMargin: 0.1, // m above the running gear still counted as a track hit
	screen: 4, // mm a Schürzen plate adds against AP: next to nothing, they were hung against rifles and HE
	screenHe: 0.35, // HE damage × when it bursts on the screen
	// × the chance of a wounded man or a hit ammo rack behind a screen a shell went through, and of HE fragments
	// wounding the crew or jamming the ring of a vehicle with Schürzen
	screenGuard: 0.55,
	screenTrack: 0.5, // × the chance a hit or HE fragments break the track of a vehicle with Schürzen over it
	screenSplash: 0.8, // × the blast damage of HE bursting beside a vehicle with Schürzen
	// The details drawn on the plates (`ArmorSpot`: the model puts each where it draws it)
	visor: 0.8, // × the plate at the driver's hatch or visor…
	visorWound: 0.6, // …and the chance a shell through it wounds the driver
	mg: 0.8, // × the plate at the bow machine gun's ball mount
	links: 12, // mm that spare track links hung on a plate add to it
	// The turret ring itself: a narrow band at the foot of a rotating turret, under the wider one (`COMBAT.ringShare`)
	ringBand: 0.14, // share of the turret height…
	ringBandMin: 0.1, // …and no lower than this, m
	ring: 0.85, // × the turret plate there
	ringJam: 0.7, // chance a shell through it jams the ring (`COMBAT.ringChance` above the band)
	ringDamage: 1.15, // × the damage of a shell through it
	// The open top of a fighting compartment (`ShapeDef.openTop`): a shell that comes in from above meets no plate
	openWound: 0.9, // chance it wounds a man…
	openWound2: 0.5, // …and a second one
	openRack: 0.25, // chance it reaches the ready rounds (blown up at `COMBAT.ammoRackChance` of it, damaged otherwise)
	/**
	 * A round (cast) turret is not the box it is hit by: how far its plates turn away from a shell that strikes off
	 * its middle, between the box's flat face (0) and a true cylinder (1). A shell at the edge glances off; one from
	 * a corner no longer meets a slanted face.
	 */
	roundTurret: 0.5,
	// The barrel: a shell that strikes it goes no further and may damage the gun, by its calibre against the gun's
	barrelFrom: 0.45, // m ahead of the trunnions the barrel is struck from (the mantlet's own up to there)
	barrelMin: 1, // m: a shorter barrel is not struck apart from its mount
	barrelPad: 0.03, // m over the drawn radius: a shell is not a point
	barrelSlack: 0.2, // m past the muzzle a shell's path is still looked at for the barrel
	spotMin: 0.3, // m: the smallest a spot (a hatch, a machine gun) is across; a slit is drawn thinner than a shell is aimed
	barrelChanceMin: 0.25, // the least chance, however small the shell
}

/** Rounds carried: enough for `fireTime` seconds of steady fire, within limits; topped up at a supply station of the side (`STATION`). */
export const AMMO_LOAD = {
	fireTime: 240, // s
	min: 8,
	max: 250,
	apcrShare: 0.2, // of the load, at most AMMO.apcr.count (howitzers carry none)
	altShare: 0.25, // the other common shell (HE for guns, AP for howitzers)
	resupplyStep: 0.5, // s between top-ups
	resupplyShare: 0.05, // of each shell type's full load per top-up
	kitTime: 5, // s at a supply station to get used consumables (repair kit, medkit, extinguisher) back
	lowShare: 0.15, // the player is warned (and bots go back) below this share of the whole load
}

export type CrewRole = 'commander' | 'gunner' | 'driver' | 'loader'
export const CREW_ROLES: CrewRole[] = ['commander', 'gunner', 'driver', 'loader']

/** Crew injuries: a penetrating hit may wound one member in the struck compartment; a medkit (E) treats them all. */
export const CREW = {
	hitChance: 0.3,
	openTopSplash: 2.5, // × the chance HE fragments wound someone in an open-topped vehicle (HE_FRAG)
	view: 0.85, // commander wounded: view range ×
	dispersion: 1.25, // gunner: dispersion and aim time ×
	speed: 0.85, // driver: top speed, acceleration and hull traverse ×
	reload: 1.25, // loader: reload ×
}

// Movement feel
export const DRIVE = {
	/**
	 * How far a class opens its dispersion circle: the bloom at top speed (the circle is `1 + bloom` times the aimed
	 * one). Light tanks fire on the move, tank destroyers and artillery have to stop. A vehicle may set its own
	 * (`TankDef.aimSpread`).
	 */
	aimSpread: { light: 4, medium: 9, heavy: 10, td: 12, spg: 14 } as Record<Role, number>,
	bloomTurn: 0.33, // share of the spread per rad/s of hull turn
	bloomTurret: 0.14, // share of the spread per rad/s of turret traverse, and of laying the gun for range
	bloomShot: 2.5, // after firing
	aimedBloom: 0.12, // at or under this the reticle counts as converged (green, the "aimed" cue)
	looseBloom: 0.9, // over this it is wide open (red); yellow in between
	slopeSpeed: 0.045, // speed loss per degree of uphill slope (fraction)
	maxSlope: 0.6, // rise per metre (≈ 31°); steeper terrain is a wall
	minSlopeSpeed: 0.15, // share of the top speed left on the steepest climb
	deepWater: 1.3, // m: deeper water is a wall
	edgeMargin: 8, // m from the world edge: the wall there
	wallBounce: 0.1, // share of its speed a tank bounces back with off a terrain wall
	brakeAccel: 2.2, // × acceleration when braking or reversing the throttle
	reverseAccel: 0.6, // × acceleration when gathering speed backward: one low gear
	/**
	 * × acceleration a person's vehicle loses speed with once the throttle is let go: it rolls on a little, and the
	 * throttle the other way is the brake. A bot's driver always brakes (its stopping distances are its routes').
	 */
	coast: 1,
	/**
	 * The engine and the gearbox. The engine takes `spinUp` s from idle to its full pull (`idlePull` of the
	 * acceleration at idle) and `spinDown` s back. On the way to top speed the gearbox shifts up through the engine's
	 * gears (`ENGINES[…].gears`, the same steps the engine's sound climbs through): for `shift` s the drive is all but
	 * cut (`shiftPull` of the acceleration), the hull nods (`HULL_ROCK.shift`) and takes up again. A gear is left
	 * for the one below `down` of a gear under its start. A petrol-electric drive has no gears.
	 */
	gearbox: { spinUp: 0.6, spinDown: 0.3, idlePull: 0.35, shift: 0.24, shiftPull: 0.1, down: 0.25 },
	softGroundAccel: 0.6, // share of the acceleration left on the slowest ground
	speedTurnLoss: 0.35, // share of the hull turn rate lost at top speed
	yawResponse: 6, // 1/s: how fast the hull turn rate follows the steering
	casemateTurnAt: 0.85, // share of the gun arc beyond which a casemate turns its hull toward the aim point…
	casemateSteer: 0.7, // …with at most this much steering
	/**
	 * rad/s of gun elevation by class (light 24°/s … SPG 10°/s), unless the vehicle sets its own (`GunDef.elevRate`).
	 * No WWII gun was stabilised: on rough ground the barrel lags behind the hull's pitching, and so does the circle.
	 */
	gunPitchRate: { light: 0.42, medium: 0.35, heavy: 0.26, td: 0.26, spg: 0.17 } as Record<Role, number>,
	poseSmoothing: 14, // 1/s: how fast the hull settles onto the ground's pitch and roll
	maxBloom: 16, // the dispersion circle never opens wider than this
	spawnBloom: 2, // reticle bloom at the start of a round
	bloomSettle: 3, // the bloom shrinks by this share per aim time
	/**
	 * A tank destroyer lying in wait: its hull still for `time[1]` s, the dispersion circle is `dispersion` of its
	 * size (it closes in from `time[0]` s on). Driving or turning the hull opens it again (`Tank.moving`).
	 */
	tdStill: { time: [4, 5] as const, dispersion: 0.9 },
	/**
	 * Trees against a hull. A vehicle lighter than `minMass` (the light tanks and the light self-propelled guns) fells
	 * none: a trunk is a wall to it. A heavier one fells a tree it hits at `knock` m/s or faster (× the tree's scale)
	 * and loses speed at once: it keeps `kept[0]` of it at `minMass`, `kept[1]` at `fullMass` and above. So a wood is
	 * crossed by ramming: back off, run up, bring down the next trunk.
	 */
	tree: { minMass: 500, fullMass: 1300, knock: 3, kept: [0.08, 0.3] as const },
}
// Ground speed per surface lives in TERRAIN_GEN.biomeSpeed (worldgen.ts).

/**
 * The gun sight (`TankDef.sight`: the vehicle's own magnification). A tank has the one picture; a tank destroyer
 * steps it up with the wheel, and that is what the class is for: the long shot. Looking through it the crew sees a
 * narrower sector and a little farther, more so with each step.
 */
export const SIGHT = {
	steps: { light: 1, medium: 1, heavy: 1, td: 3, spg: 1 } as Record<Role, number>,
	zoom: [1, 2, 4], // × the vehicle's magnification, by step
	sector: [0.4, 0.25, 0.15], // × the view sector, by step
	range: [1.1, 1.18, 1.25], // × the view range, by step (never past the weather's haze)
}

export const SPOTTING = {
	interval: 0.3, // s between spotting checks
	/**
	 * Full angle of the sector a crew watches, degrees, by class: it is centred on where the turret points (the
	 * player's too, not the camera), and only a tank inside it and inside the view range can be spotted. A vehicle may set its own
	 * (`viewSector`: a commander's cupola widens it, a cramped two-man turret narrows it).
	 */
	sector: { light: 64, medium: 54, heavy: 50, td: 44, spg: 40 } as Record<Role, number>,
	minRange: 50, // always seen inside this, whichever way the crew looks; a tank in a bush is seen only inside this or after its own shot
	bushCamo: 0.35, // concealment bonus standing in a bush
	bareBushCamo: 0.06, // …in a winter bush (bare rods): next to nothing, and it does not keep the tank unseen beyond minRange
	forestCamo: 0.18,
	movingPenalty: { light: 0, medium: 0.05, heavy: 0.08, td: 0.08, spg: 0.05 } as Record<Role, number>,
	firePenalty: 0.85, // concealment lost for firePenaltyTime after a shot
	firePenaltyTime: 5, // also how long a shot gives away a tank in a bush
	losStep: 6, // m, line-of-sight sampling step over the heightmap
	/**
	 * A wood hides what is behind it: the line of sight is blocked once it passes through the crowns of this many
	 * standing trees (≈ 40 m of wood). A tree within `treeClear` of either eye, or one the line passes over (`PROPS.treeTop`), does not count, so a tank at the edge
	 * of a wood sees out of it and is seen; a felled tree no longer counts.
	 */
	treeCrowns: 3,
	treeClear: 6, // m
	treeCrown: 2.2, // m per unit of tree scale: the crown's radius for the line of sight
	bareCrown: 0.35, // a leafless crown (winter) counts as this much of a leafy one
	memory: 2.0, // s a spotted tank stays drawn after it is lost (fades)
}
