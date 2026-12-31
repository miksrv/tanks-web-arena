import type { GunSoundId } from './sounds/gunSounds'
// Shared data types of the vehicle and ammunition tables.

import type { EngineId } from './engines'
import type { PaintId } from './fx'
import type { Build } from './progress'

export type Nation = 'ussr' | 'germany'
/**
 * What is etched on the glass of a gun sight: the crossed threads and the chevrons of the earlier and the later Soviet
 * ones, the triangles of the German tanks and of their assault guns, the cross of the Lend-Lease vehicles.
 */
export type SightMarks = 'threads' | 'chevrons' | 'triangles' | 'assault' | 'allied'
export type Role = 'light' | 'medium' | 'heavy' | 'td' | 'spg'
export type AmmoId = 'ap' | 'apcr' | 'he'

export interface GunDef {
	/** Its shot (`GUN_SOUNDS`): the gun's, wherever it is mounted. */
	sound: GunSoundId
	caliber: number // mm, cosmetic + overmatch
	pen: number // mm at 100 m with the stock shell
	dmg: number // hp per penetrating hit
	reload: number // s
	dispersion: number // m at 100 m when fully aimed
	aimTime: number // s to shrink the reticle to its minimum
	shellSpeed: number // m/s
	arc: number // rad, horizontal gun traverse (π for a full turret)
	elevMin: number // rad, depression (negative)
	elevMax: number // rad, elevation
	elevRate?: number // rad/s of elevation (default DRIVE.gunPitchRate of the role)
	howitzer?: boolean // indirect fire (SPG): HE by default, satellite view, high arc
	derp?: boolean // direct-fire howitzer (KV-2, StuH 42): HE by default, big splash, no indirect view
	mortar?: boolean // rocket mortar (Sturmtiger): HE only, shock-wave blast, loads only while standing (MORTAR)
	salvo?: number // rocket launcher: one trigger pull fires this many rockets in a ripple (HE only)
	salvoInterval?: number // s between rockets of a salvo
	bloomShot?: number // reticle bloom per shot (default DRIVE.bloomShot); small for autocannons
	splash?: number // m, HE splash radius
	rounds?: number // rounds carried (default from the reload, AMMO_LOAD)
	/**
	 * Siege mortar (Karl): HE only, a slower and steeper arc than the other howitzers; it fires only set up, the hull
	 * let down onto the ground, and a set-up vehicle does not drive (`SIEGE`); its flash gives it away.
	 */
	siege?: boolean
	/**
	 * A magazine-fed automatic gun (Wirbelwind): while the trigger is held it fires `rate` rounds a second until the
	 * `size` rounds of its magazines are gone, then `reload` s goes on changing them; a pause keeps what is left.
	 */
	magazine?: { size: number; rate: number }
}

export interface ArmorDef {
	front: number
	side: number
	rear: number
	top: number
	tFront: number
	tSide: number
	tRear: number
	lowerFront?: number // lower front plate (default ZONES.lowerFront × front)
}

/** A corner of a part's side outline, normalised: z 0 = rear … 1 = front, y 0 = bottom … 1 = top. */
export type OutlinePoint = readonly [z: number, y: number]

/** The armoured hull over the tracks (or the lorry body). */
export interface HullLook {
	/** Side outline of the upper hull, normalised to hullL × hullH (bottom = the fender line, top = the roof). */
	outline: OutlinePoint[]
	/** Roof width as a fraction of hullW: below 1 for sloped side plates (T-34, Panther). */
	roofW?: number
	/**
	 * Width at the fender line as a fraction of hullW (1 by default: over the tracks). Below 1 the upper hull stands
	 * between wide fenders, its sides leaning in from there to `roofW` (KV).
	 */
	baseW?: number
	/** Run (m) of the lower nose plate between the tracks; long on the pointed Soviet noses. */
	lowerNose?: number
	/** External fuel drums per side on the rear hull. */
	drums?: number
	/**
	 * The upper hull narrowing in plan toward its nose (Ferdinand: the bevelled front corners): the sides run straight
	 * forward to `z` (fraction of hullL from the rear) and close in from there to `w` of the width at the front-most point.
	 */
	plan?: readonly [z: number, w: number]
	/**
	 * A hull six-sided seen from the front (Panzerwerfer 42): the lower side plates leaning out from the fender line to
	 * `w` of hullW at `y` of the side height, the upper ones leaning in from there to the roof (`roofW`).
	 */
	waist?: { y: number; w: number }
	/** Height of the hull's belly over the ground, m (0.36 of trackH by default; higher on a half-track's chassis). */
	clearance?: number
	/**
	 * The lower rear plate between the tracks, from the upper hull's tail at the fender line down to the belly: it meets
	 * the belly `run` m forward of that tail, bending on the way at `knee` (m behind the tail, negative forward of it;
	 * m over the ground): the T-34's beak, the KV's rounded tail. Default: straight down, `run` 0.25.
	 */
	lowerTail?: { run: number; knee?: readonly [back: number, y: number] }
	/**
	 * Vision ports of a raised driver's cab (Panzerwerfer 42): two visors in the plate rising to the front of the roof
	 * and one in each side under the roof.
	 */
	visors?: boolean
	/** Spare track links hung on the nose. */
	spareTracks?: boolean
	/**
	 * Spare track links in two rows on the left side plate, `sideLinks` m forward from its rear end (Panther).
	 */
	sideLinks?: number
	/**
	 * Two upright exhaust pipes on the rear plate with a silencer at the foot of each, rising past the deck (Panther);
	 * `covered`: each in a tall armoured cover, only its mouth showing over the top (Tiger).
	 */
	exhaustPipes?: boolean | 'covered'
	/** Thin fenders raised to this height (m) over the tracks, the hull side showing under them, sloping down at both ends (Luchs). */
	raisedFenders?: number
	/**
	 * Walkways with handrails along both fenders (Karl): posts about every metre from the fender's outer edge up to `h`
	 * m over it, a rail along their tops and one halfway up, a ladder at each end.
	 */
	railings?: { h: number }
	/** Spare road wheels lying in stacks of two on the left fender, at these z (m). */
	spareWheels?: number[]
	/** Stowage bins with pressed X's on the fender along the left side of the superstructure (Luchs). */
	fenderBoxes?: number
	/**
	 * Schürzen side plates over the upper track run; `tall`: from just over the road wheels up past the hull roof,
	 * nearly nose to tail, their ends cut along the track (Pz. IV H); `low`: the suspension's armour screens from the
	 * road wheels' tops up to under the return rollers, the upper run in view (T-28).
	 */
	skirts?: boolean | 'tall' | 'low'
	/** The driver's and co-driver's hatches in the roof just behind the glacis, beside the turret (Sherman 47°), none in the glacis. */
	roofHatches?: boolean
	/** The driver's visor in the middle of the front plate (IS-2: no bow machine gun beside it). */
	visorMiddle?: boolean
	/**
	 * A pair of machine-gun turrets on the front deck either side of the driver (T-28): at ±`x` across and `z` along
	 * the hull (m from its centre), `r` in radius and `h` high. They turn after the main turret's aim within their
	 * own arcs, for the look only: they do not fire.
	 */
	mgTurrets?: { x: number; z: number; r: number; h: number }
	/**
	 * Where the engine deck lies (fractions of hullL from the rear) when it is lower than the roof ahead of it and so
	 * not found from the outline (T-28): the radiator grille at its rear, the engine hatch and the intakes ahead.
	 */
	engineDeck?: readonly [z0: number, z1: number]
	/** A rolled tarpaulin strapped on the right fender toward the rear (T-28). */
	tarp?: boolean
	/** Ball-mounted machine gun in the front plate. */
	bowMg?: boolean | 'left'
	/** The driver sits on the right, his visor there and the machine gun left of him (Pz. 38(t)). */
	driverRight?: boolean
	/** Two big round hatches over the transmission at the rear of the deck instead of louvres (KV). */
	rearHatches?: boolean
	/**
	 * The driver's cab standing out of a low glacis on the centre line (T-60): `w` of hullW wide, reaching `len` m
	 * forward of where the upper front plate meets the roof, as high as the roof, the vision port in its front plate.
	 */
	cab?: { w: number; len: number }
	/**
	 * A low glacis between the tracks ahead of the upper hull (T-60): reaching `run` m forward of its nose and falling
	 * `drop` m below the fender line to the tip, where the lower nose plate (`lowerNose`) turns back under the belly.
	 */
	glacis?: { run: number; drop: number }
	/**
	 * A half-track's lorry front and armoured body (the M3 under the T48): `len` m of bonnet ahead of the cab, `w` of
	 * hullW wide at the cab and narrowing to its radiator armour; mudguards over the front wheels, a jerrycan on each,
	 * the open cab with its windscreen armour, an unditching roller on the nose. The open body behind the cab is the
	 * casemate, its lower part the hull; nothing of the tank hull is drawn.
	 */
	bonnet?: { len: number; w: number }
	/**
	 * A half-track's open armoured body round a turret standing in it (M17): from `z0` (its rear) to `z1` (the cab's
	 * rear), m from the origin, its floor `depth` m under the hull's top, the walls' upper edge; the turret stands on
	 * the walls' height and reaches down to the floor on a pedestal.
	 */
	openBody?: { z0: number; z1: number; depth: number }
	/**
	 * The engine beside the turret on `side` (+1 = left; T-60, T-70): its long hatch next to the turret (`louvres`: an
	 * air intake grille instead), the radiator at the rear of that side, along the deck even where it slopes down to
	 * the tail, round hatches across from it, and the muffler: on the rear plate (default) or on that side's fender.
	 */
	sideEngine?: { side: 1 | -1; louvres?: boolean; muffler?: 'rear' | 'fender' }
}

/**
 * Turret or casemate. `welded`: the side outline extruded across the width, narrowing to `roofW` at the roof.
 * `round`: a cast or faceted turret, a `facets`-sided cylinder in plan (6 = the T-34 "nut", 12 = cast).
 * `plated`: plates welded round a plan of any shape, the walls breaking outward or inward up their height
 * (`platedPlan`, `platedProfile`: the Wirbelwind's open turret).
 */
export interface TurretLook {
	kind: 'welded' | 'round' | 'plated'
	/**
	 * A plated turret's plan: one side's corners from the front to the rear, `x` across and `z` along as shares of tW
	 * and tL from the turret's middle (+z forward); the other side mirrors them.
	 */
	platedPlan?: readonly (readonly [x: number, z: number])[]
	/** …and its walls: at each share of tH up from the foot, the plan's scale there (the breaks between the plates). */
	platedProfile?: readonly (readonly [y: number, k: number])[]
	/** m from the turret's middle forward to the gun's trunnions (a plated turret; its front plate by default). */
	mountZ?: number
	/** Side outline normalised to tL × tH (welded turrets and every casemate). */
	outline?: OutlinePoint[]
	/** Roof width as a fraction of the base: sloped side plates. */
	roofW?: number
	/** Sides of a round turret in plan. */
	facets?: number
	/** Rear overhang of a round turret, m. */
	bustle?: number
	/** A round turret's pedestal down to the floor of the open body it stands in, m (the M45 mount). */
	pedestal?: number
	/**
	 * Turret ring offset sideways, m (+ = to the left; the T-60 and T-70 turrets sit left of the centre line); for a
	 * casemate, its gun mount's (ISU-152: to the right).
	 */
	x?: number
	/** Commander's cupola at (x, z) as fractions of tW and tL from the centre (+x = left); none = a plain hatch. */
	cupola?: readonly [number, number]
	/** The cupola stands out past the casemate's side on a cone-shaped sponson hanging from the roof edge (SU-100). */
	sponson?: boolean
	/** A plain round hatch at (x, z) as fractions of tW and tL from the centre: the only one, or the loader's beside a cupola. */
	hatch?: readonly [number, number]
	/** Ventilator domes in a row across the rear of the roof (T-34-85: two), in place of the one at the front. */
	vents?: number
	/** Two round roof hatches side by side ("Mickey Mouse", T-34 1942). */
	twinHatches?: boolean
	/** A big square door in the turret's rear plate with a machine gun beside it (KV-2; welded turrets). */
	rearDoor?: boolean
	/** The frame aerial round the turret: a rail over the roof on posts from its sides (T-28). */
	railAntenna?: boolean
	/** Stowage bin on the turret rear; a number gives its length, m (a tall bin, its lid flush with the roof: Pz. IV, Tiger). */
	stowage?: boolean | number
	/** A two-piece crew door in each sloped side plate (Pz. III; welded turrets). */
	sideDoors?: boolean
	/** Schürzen around the turret sides and rear (Pz. IV H). */
	skirts?: boolean
	/** Spare track links on the turret sides. */
	sideTracks?: boolean
	/** Three smoke dischargers on each front corner of the turret (Tiger). */
	smoke?: boolean
	/** Gun trunnion height as a fraction of tH. */
	mountY?: number
	/**
	 * A casemate or welded turret narrowing in plan toward its nose (SU-152, T-70): the sides run straight forward to
	 * `z` (fraction of tL from the rear) and close in from there to `w` of the width at the front plate. With `rear`,
	 * they also close in behind `z` to that share at the rear plate (the T-34 "nut": widest across the middle).
	 */
	plan?: readonly [z: number, w: number, rear?: number]
	/** A low open bay behind a casemate, `len` m long and `h` m high, its rear corners closing in; an open casemate runs on into it without rear plates (Marder III). */
	rearBay?: { len: number; h: number }
	/** A casemate's plates reach down past the hull roof to the fender line (ISU-152: wider than the upper hull). */
	toFenders?: boolean
	/** A raised armour frame round a casemate's gun mount on its sloped front plate (SU-85), `w` of tW wide, `h` m tall. */
	mountPlate?: { w: number; h: number }
	/** The rounded casting of the gun mount across the front plate behind the mantlet (T-34-76, KV-2, SU-122), `cheeks` of tW wide. */
	cheeks?: number
	/**
	 * A fixed armoured housing over the gun's recoil gear standing out of the casemate's front plate (SU-152): reaching
	 * `len` m forward of the trunnions, `w` of tW wide, from the hull roof to the casemate roof, rounded over the top.
	 */
	housing?: { len: number; w: number }
}

export type Mantlet = 'box' | 'round' | 'ball' | 'saukopf' | 'shield' | 'none'
export type MuzzleBrake = 'none' | 'single' | 'double' | 'multi'

export interface GunLook {
	/** Box plate (Pz. III/IV, Tiger), round casting (Panther, IS-2), ball mount, Saukopf cone, open gun shield. */
	mantlet: Mantlet
	/** Mantlet width as a fraction of the turret width (box, round, shield). */
	mantletW?: number
	brake: MuzzleBrake
	/**
	 * A gun shield's wings (T48): from the edges of its front plate (`mantletW` of tW) back and out to the full tW
	 * width over `len` m, rising to `h` m over the trunnions at the rear.
	 */
	wings?: { len: number; h: number }
	/** Height of a box mantlet, m (by default from the turret height and the calibre). */
	mantletH?: number
	/**
	 * Depth of a box mantlet, m (0.3 by default; the T-34-76's stands well out in front of its mount); on a round one,
	 * the length of a bell tapering forward from it to the barrel (Panther D); on a Saukopf, the cone's length (0.5).
	 */
	mantletD?: number
	/** Thick recoil sleeve in front of the mantlet, m (howitzers, ML-20S). */
	sleeve?: number
	/**
	 * Recoil cylinders along the barrel (Wespe: one over it, one under it): each `y` m above the bore axis (below if
	 * negative), `r` m in radius, reaching `len` m forward of the trunnions.
	 */
	tubes?: readonly { y: number; len: number; r: number }[]
	/** An open gun's armoured housing reaching forward from its shield over the barrel, m long (SU-76M). */
	hood?: number
	/** Radius of a ball mount, m (default from the barrel radius). */
	ballR?: number
	/** A wide open tube (rocket mortar): a straight barrel with a dark bore and a thick muzzle ring. */
	bore?: boolean
	/**
	 * Four barrels in a square on one cradle (Flakvierling): `dx` m apart across, `dy` m apart up and down; `chests`:
	 * the belts' ammunition chests outboard of each pair and the gunner's shield between them (the M45 mount).
	 */
	quad?: { dx: number; dy: number; chests?: boolean }
}

export interface RunningGear {
	kind: 'tracks' | 'halftrack' | 'truck'
	/** Road wheels per side; a lorry has one wheel per entry of `axles`. */
	wheels: number
	wheelR: number
	/** Spread of the road wheels from first to last centre, as a fraction of hullL. */
	span?: number
	/** Shift of the road wheel group forward, fraction of hullL. */
	shift?: number
	/**
	 * Even spacing, pairs on bogies (Pz. IV, Ferdinand), overlapping rows (Tiger, Panther, Luchs) or a bogie of three at
	 * each end, a big wheel outermost and two small inside it (`triples`: six wheels, Valentine; `wheelR` the small ones).
	 */
	layout?: 'even' | 'paired' | 'interleaved' | 'triples'
	/** Paired layout: the distance between the two wheels of a bogie, in wheel radii (2.1 by default: almost touching). */
	pairGap?: number
	/** Track width, m (0.55 by default; narrow on the light tanks). */
	trackW?: number
	/** Return rollers moved along the hull from over the bogies, m (+ = forward; the late Sherman's trail its bogies). */
	rollerShift?: number
	/** A quarter-elliptic leaf spring over each road wheel, rising toward the rear, an arm down to the hub (Pz. II). */
	leafSprings?: boolean
	/** Return rollers per side under the top run. */
	rollers?: number
	/** Drive sprocket: front (German, T-60/70, SU-76) or rear (T-34, KV, IS, Ferdinand). */
	sprocket?: 'front' | 'rear'
	/** Lorry axles (z as a fraction of hullL); every axle behind the first carries twin wheels. */
	axles?: number[]
	/** Half-track: z of the steered front axle; the track runs under the rear half. */
	frontAxle?: number
	/** Half-track: radius of the steered front wheels, m (1.5 road wheels by default). */
	frontWheelR?: number
	/** Half-track: the track band's front and rear ends as fractions of hullL from the centre (+ = forward). */
	trackZ?: readonly [front: number, rear: number]
	/** Height of the track band, m, when it differs from the hit box's `trackH` (the M3's tall track under its body). */
	bandH?: number
}

/**
 * The vehicle's size and silhouette. The top-level numbers are also the hit boxes and the collision footprint;
 * the `*Look` parts only shape the model. Model frame: +z forward, +y up, +x the left side.
 */
export interface ShapeDef {
	hullL: number
	hullW: number
	/**
	 * Ends of the hull's hit box, m from the origin [rear, front], for a vehicle that does not lie evenly about it (a
	 * lorry, a half-track's long bonnet). By default ∓hullL / 2, and out to the ends of the tracks where they reach past.
	 */
	hullZ?: readonly [rear: number, front: number]
	hullH: number // upper hull above the fender line
	trackH: number // height of the running gear
	turret: boolean // false = casemate (fixed superstructure; only the gun traverses)
	tW: number
	tL: number
	tH: number
	tZ: number // turret / casemate size and fore-aft offset
	gunLen: number
	gunR: number
	openTop: boolean // fighting compartment without a roof
	launcher?: 'rails' | 'tubes' // rocket launcher instead of a gun: Katyusha rails or Nebelwerfer tubes
	hullLook: HullLook
	turretLook?: TurretLook // not used by rocket launchers
	gunLook?: GunLook
	running: RunningGear
}

export interface TankDef {
	id: string
	nation: Nation
	paint?: PaintId // a paint of its own instead of its nation's (`PAINTS`): the Lend-Lease vehicles
	role: Role
	engine: EngineId // the engine and running gear it sounds like (`ENGINES`)
	hp: number
	rating: number // battle rating for team balancing (≈ 2 light 1941 … 7 heavy 1944)
	speed: number // m/s forward
	crew?: 2 | 3 // people aboard when fewer than four: 3 = the commander is also the gunner, 2 = and the loader
	aimSpread?: number // bloom of the dispersion circle at top speed (default DRIVE.aimSpread of the role)
	reverse: number // m/s
	accel: number // m/s²
	hullTurn: number // rad/s
	turretTurn: number // rad/s
	gun: GunDef
	armor: ArmorDef
	viewRange: number // m
	/** Full angle of the view sector, degrees; the class value (`SPOTTING.sector`) when not set. */
	viewSector?: number
	/**
	 * Magnification of the gun sight, × (`SIGHT`): the picture through it and, for a tank destroyer, the first of its
	 * steps. Every vehicle laid through a sight has its own; one with an artillery view (a howitzer, a rocket
	 * launcher) has none.
	 */
	sight?: number
	/** The marks on its glass, for the look only; the nation's and the class's usual ones when not set (`client/src/hud/sightMarks.ts`). */
	marks?: SightMarks
	camo: number // 0..1 base concealment
	/**
	 * Set by a build only (`tuned`): × the chances that its shells damage a module of the vehicle they go through
	 * (a track, the engine, the turret ring, the gun, the ammo rack), and × the time its gearbox takes to shift.
	 */
	crit?: number
	shift?: number
	/** The build laid on it (`tuned`); none: the vehicle as built. */
	build?: Build
	/**
	 * Offered to nobody: not in the garage, never in a bot's hands, refused by the ranked server (an experiment kept
	 * in the code: the Karl). The dev server's `?tank=` still opens it.
	 */
	hidden?: true
	// [no-air] begin
	/** Anti-aircraft mount with ground burst fire. */
	// [no-air] end
	// [air] /**
	// [air]  * An anti-aircraft vehicle: in a battle with aircraft (`AIR.modes`) each side has one in a slot of its own, and
	// [air]  * it is kept out of the other slots of its class.
	// [air]  */
	aa?: true
	// [air] /** An aircraft: flies instead of driving (`game/air/`); taken only on coming back into a battle, never in the garage. */
	// [air] air?: AirDef
	shape: ShapeDef
	// [air] }
	// [air]
	// [air] /**
	// [air]  * An aircraft's flight and weapons. The numbers are the game's, not the real machine's: the speeds are scaled down to
	// [air]  * the 900 m map, so a pass over a target lasts a few seconds and a turn stays inside the field.
	// [air]  */
	// [air] export interface AirDef {
	// [air] 	/** Cruising speed at full throttle in level flight, and the slowest it flies (no stall: it only turns wider), m/s. */
	// [air] 	cruise: number
	// [air] 	min: number
	// [air] 	/** The fastest it goes in a dive, m/s. */
	// [air] 	dive: number
	// [air] 	/** m/s² it gains or loses toward the throttle's speed. */
	// [air] 	accel: number
	// [air] 	/** Turn rate at cruising speed, rad/s (a full circle in 2π / turn s). */
	// [air] 	turn: number
	// [air] 	/** How fast the nose comes up or down, rad/s. */
	// [air] 	pitchRate: number
	// [air] 	/** Bank in a full-rate turn, rad. */
	// [air] 	bank: number
	// [air] 	/** Wingspan and length, m (the hit box and the model). */
	// [air] 	span: number
	// [air] 	length: number
	// [air] 	/** The bomb it carries (one), dropped from under the fuselage. */
	// [air] 	bomb: { caliber: number; pen: number; dmg: number; splash: number }
	// [air] 	/** Seconds over its own base, low, to get the bomb and the rounds back. */
	// [air] 	rearm: number
}

// Shells: multipliers on the gun's stock values. Howitzers treat HE as stock and AP as the alternative.
export interface AmmoDef {
	id: AmmoId
	key: string
	penMult: number
	dmgMult: number
	speedMult: number
	normalization: number
	ricochet: number
	he: boolean
	count: number
}
