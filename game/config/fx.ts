// Effects and vehicle visuals: sound, particles, precipitation, ground decals, the artillery view, the tank model.
// Units: metres, seconds, radians; colours are hex strings.

import type { Nation } from './types'
import type { SeasonId } from './world'

/** Procedural sound: stereo placement and envelopes. */
export const AUDIO_FX = {
	panWidth: 0.8, // a sound straight to the side is not fully in one ear
	panNear: 12, // m: closer sounds are pulled toward the centre (they come from all around the hull)
	// The battle's own sounds past `from` m fall further, to `to` × at `full` m and beyond: the fight far off is a
	// background, and the war beyond the map, the birds and the wind are heard over it (they are not dimmed)
	far: { from: 150, full: 420, to: 0.4 },
	/**
	 * At most this many one-shot sounds (shots, bursts, hits, ricochets, the world's) at once: a big fight or a salvo
	 * would pile up dozens. A new one past it pushes out the quietest playing if it is louder, else it is not heard;
	 * the one pushed out fades over `cut` s.
	 */
	voices: { max: 24, cut: 0.03 },
	airFar: 0.08, // air absorption: lowpass at the edge of a sound's reach, as a fraction of the near cutoff
	silent: 0.0001, // floor for exponential envelopes (they cannot reach zero)
	floor: 38, // Hz: everything below is cut from the mix (unheard, it only takes headroom)
	// Thick armour is no bell (the user's ear, 2026-12-08: hits rang like targets on a range): every ring of steel
	// is this much quieter and shorter than it was written, and the blow itself is a thud and a burst of noise
	ring: { level: 0.4, length: 0.45 },
	plate: [1, 2.32, 4.25, 6.63], // inharmonic partials of a struck steel plate: armour clangs, breech, debris
	/**
	 * Every sound of the world goes through one soft clipper: a quiet (far) sound passes clean, a loud (near) one is
	 * squeezed and gains overtones, which is what makes a blast dense and lets its bass be heard on small speakers.
	 */
	drive: { pre: 0.5, amount: 1.5, post: 1.15 }, // input scale (sums up to 1 / pre fit), curvature, level after it
	/** A big sound of the player's own (the gun, a blast right beside) pushes the engines and the weather down. */
	duck: { to: 0.4, hold: 0.14, back: 0.22 }, // level, s held, s time constant of the way back
	/**
	 * A gun's report coming back off the woods and the hills: a few later, darker copies from other sides. Each is a
	 * sound of its own at `dist` m in some direction, heard after the way there and back.
	 */
	echo: { count: 3, dist: [70, 260] as const, reach: 620, gain: 0.5, from: 0.6 }, // `from`: only sounds nearer than this share of their reach
	/**
	 * Bursts close together (a rocket salvo landing): of those within `window` s, only the first `echoes` get their
	 * echoes, and past `max` a burst is not heard at all (it would be lost in the others, and cost a phone's sound
	 * hundreds of nodes).
	 */
	bursts: { window: 0.35, echoes: 2, max: 6 },
}

/** CPU-simulated point particles. */
export const PARTICLES = {
	max: 6000, // particles alive at once
	/**
	 * Particles further than `from` m from the camera, the furthest band first: `room` is the share of `max` they may
	 * fill (the rest is kept for close effects), `keep` the share of them still emitted at the lowest render detail
	 * (`RENDER_DETAIL.min`; at full detail all are). Glowing ones are never dropped.
	 */
	far: [
		{ from: 180, room: 0.65, keep: 0.13 },
		{ from: 65, room: 0.85, keep: 0.28 },
	],
	maxScreenShare: 0.45, // largest sprite on screen, as a share of the drawing buffer's height
	/** Field values of a fresh particle; `emit` overrides what it is given. */
	defaults: {
		vx: 0,
		vy: 0,
		vz: 0,
		life: 1,
		size: 1,
		grow: 0,
		r: 1,
		g: 1,
		b: 1,
		gravity: 0,
		drag: 0,
		alpha: 1,
		hot: 0,
		glow: 0,
		seed: 0,
	},
}

/** Burning fragments thrown out of a blast: each flies on its own and leaves a trail of puffs. */
export const FRAGMENTS = {
	max: 40, // in flight at once
	gravity: 15, // m/s²
	puffStep: 0.028, // s between the puffs of a trail
}

/** The one light that blasts and muzzle flashes cast on the ground and the vehicles around. */
export const FLASH_LIGHT = {
	color: '#ffb766',
	reach: 70, // m
	height: 2.5, // m above the blast
	peak: 520, // cd at power 1
	fade: 0.4, // s at power 1 (a weaker flash is shorter)
}

/** Rain and snow around the camera. */
export const PRECIPITATION = {
	/** Drops live in a box that travels with the camera; the shader wraps them around it, so the CPU never moves one. */
	box: [70, 34, 70] as const, // m: x, y, z
	style: {
		rain: { count: 2600, fall: 16, sway: 0, size: 0.7, color: '#c7d3dc', alpha: 0.42, streak: 1 },
		snow: { count: 2200, fall: 1.6, sway: 0.9, size: 0.12, color: '#f6f8fb', alpha: 0.9, streak: 0 },
	},
	maxPointPx: 48, // px: the largest drop sprite
}

/** Decals on the ground: expanding HE splash rings. */
export const GROUND_MARKS = {
	maxRings: 32,
	ringLife: 0.9, // s
}

/**
 * The marks a vehicle's tracks leave on the ground (`client/src/fx/trackMarks.ts`): two ribbons behind it, all of them
 * one mesh, fading out by themselves. Looks only, and only with `GraphicsDef.trackMarks`.
 */
export const TRACK_MARKS = {
	segments: 6000, // pieces of ribbon kept at once, for all vehicles; the oldest gives way to a new one
	step: 1.1, // m a track runs before its ribbon gets the next piece
	jump: 6, // m: a track found further than this from its last piece starts a new ribbon (a respawn)
	life: 45, // s a piece stays…
	fade: 15, // …the last of them fading out
	lift: 0.05, // m over the ground
	widen: 1.15, // × the track's width
	pitch: 0.4, // m from one tread bar's print to the next
	bars: 0.4, // how much lighter the mark is between the bars' prints (0: an even stripe)
	far: [180, 320] as const, // m from the camera: the marks thin out from the first, none past the second
	/** How deep the ground takes a mark (0–1): soft earth and sand, less on grass, none on stone, roads and water. */
	biome: {
		field: 1,
		sand: 1,
		mud: 1,
		meadow: 0.7,
		base: 0.7,
		village: 0.6,
		forest: 0.55,
		mountain: 0.25,
		road: 0,
		rail: 0,
		town: 0,
		water: 0,
	} as Record<string, number>,
	/** The mark's colour and its strength at the deepest: torn dark earth, a shadowed furrow in the snow. */
	season: {
		spring: { color: '#2e2418', opacity: 0.5 },
		summer: { color: '#3a2c1c', opacity: 0.42 },
		autumn: { color: '#33261a', opacity: 0.46 },
		winter: { color: '#5d6a80', opacity: 0.5 },
	} as Record<string, { color: string; opacity: number }>,
	snow: 0.9, // on a winter map every ground that takes a mark takes it at least this deep
}

/** Artillery (satellite) view overlay. */
export const ARTY_VIEW = {
	ringSegments: 64, // line segments of the reticle
	arcSegments: 48, // …of the planned trajectory
	gunSegments: 32, // …of the gun marker ring
	markers: 16, // the player's shells in flight that carry a marker
	traceTime: 15, // s of flight the gun marker's arc is traced over (the siege mortar's longest)
	/** m: the planned arc counts as blocked when it comes down further than this (or the splash) from the aim point. */
	blockSlack: 5,
	colors: {
		white: '#f4f1e8',
		green: '#7fe07f',
		yellow: '#f2d65a',
		orange: '#f0b040',
		red: '#ff5a5a',
	},
	arcColor: '#ffd080',
	gunColor: '#ffdc96',
	outlineColor: '#101418',
	/**
	 * Lines on the ground: width in CSS pixels (steady on any screen) and opacity. The reticle has a dark outline under
	 * it so it reads on snow and on grass alike.
	 */
	lines: {
		ring: { width: 2.5, opacity: 1 },
		outline: { width: 5.5, opacity: 0.5 },
		cross: { width: 2, opacity: 0.9 },
		arc: { width: 1.5, opacity: 0.65 },
		gun: { width: 2, opacity: 0.95 },
	},
	arcBlockedOpacity: 0.9,
	/** The ring where the barrel would drop the shell right now: this share of the reticle's radius, at least `min` m. */
	gunRing: { share: 0.4, min: 4 },
}

/** The tank model: hit flash, wreck, thrown turret, wheels and gun recoil. */
export const TANK_VIEW = {
	hitFlash: 0.12, // s
	/** How far a hull machine-gun turret (T-28) turns from straight ahead, rad: out to its own side, and across the nose. */
	mgArc: { out: 2.6, across: 0.5 },
	/**
	 * The `triples` layout (Valentine): the big end wheel × the radius of the small ones, and the small wheels' centres
	 * from it, in their radii.
	 */
	tripleBogie: { big: 1.3, gaps: [2.7, 5] as const },
	wreckColor: '#2e2a26',
	blownUp: [9, 13] as const, // m/s: launch speed of a turret thrown by its ammunition
	blownOut: [1.5, 4] as const, // m/s sideways
	/**
	 * The other way a rack goes up: the turret stays on, and the charges burn out through the roof hatch in a jet of
	 * flame. `toss`: the share of detonations that throw the turret instead (a casemate has none to throw: always the
	 * jet). The jet lasts `time` s, at its fiercest for the first `peak` of them, `rate` puffs a second rising at `up`
	 * m/s; the muzzle smokes for `smoke` s.
	 */
	torch: { toss: 0.5, time: 2.6, peak: 0.9, rate: 110, up: [13, 22] as const, smoke: 9, smokeRate: 9 },
	wheelSegments: 12,
	/** The barrel slides back by caliber × this (within the limits, m) on a shot and runs out again in `recoilTime` s. */
	recoilPerMm: 1 / 260,
	recoilLimits: [0.12, 0.5] as const,
	recoilTime: 0.45,
	endClear: 0.9, // × (road wheel + sprocket radius): how far apart the end road wheels and the sprocket or idler stand
	wheelGap: 0.22, // share of a road wheel's width: the gap between its two tyres (the guide horns run in it)
	wheelOutset: 0.03, // m: wheels stand proud of the track side so their faces show
	trackPitch: 0.15, // m: length of one track link
	trackThickness: 0.07, // m: how thick the band is (its outer face is only this edge: the wheels show inside the loop)
	trackArc: 5, // segments of the track band round the sprocket and the idler
	/** The star or cross on a side plate: its radius (the arm of a cross) as a share of the plate's height, within limits, m. */
	marking: { share: 0.3, min: 0.12, max: 0.24 },
}

/**
 * The Balkenkreuz as on a wing's upper side: three plus-shaped crosses laid one on another, every one with the same
 * square-ended arms, a thin black edge, a white band, a black core. Each one's half-width as a share of an arm (from
 * the centre); the arms reach the same length, so the ends show all three stripes.
 */
export const BALKENKREUZ = { edge: 0.417, rim: 0.35, core: 0.25 }

/** The Soviet star: red, outlined in yellow. The red star's size as a share of the whole marking, and the outline's colour. */
export const RED_STAR = { core: 0.78, edge: '#e8c04a' }

/** A camouflage colour sprayed over the base coat. */
export interface PaintSpots {
	color: string
	cover: number // share of the surface, 0..1
	cells?: number // patches across one tile of the texture (default 3): fewer = larger
	soft?: number // width of a patch's edge (default 0.015): larger = a sprayed, blurred edge
}

/** One paint job: the base coat and the camouflage over it. */
export interface PaintScheme {
	base: string
	spots?: PaintSpots[]
	/** What shows where the paint is chipped or scratched through (default `TANK_PAINT.chipColor`). */
	bare?: string
}

export type PaintSeason = SeasonId

const USSR_4BO = '#5f6b3c'
const USSR_6K = '#4a3a2b' // dark brown
const USSR_7K = '#a08a5c' // yellow earth
const DUNKELGELB = '#b3a06a'
const OLIVGRUEN = '#56633a'
const ROTBRAUN = '#6d4a35'
const RED_PRIMER = '#70402f' // the German red oxide primer under the paint

/**
 * The paint jobs of the game, by id. The id is what names a paint everywhere: in a vehicle's definition, in the
 * rules below and, once players choose their paint, between the browser and the ranked server. An id is never
 * renamed or reused; a new paint is a new line here, shipped in a release of both the game and the server.
 */
export const PAINTS = {
	/** Plain protective green 4BO: the factory coat. */
	ussr_green: { base: USSR_4BO },
	/**
	 * 4BO with patches of dark brown 6K, about a metre across: larger ones (2 m) covered a whole turret, and the same
	 * one on every vehicle, as the pattern lies on all of them alike.
	 */
	ussr_two_tone: { base: USSR_4BO, spots: [{ color: USSR_6K, cover: 0.3, cells: 4, soft: 0.02 }] },
	/** 4BO with dark brown 6K and yellow earth 7K. */
	ussr_three_tone: {
		base: USSR_4BO,
		spots: [
			{ color: USSR_6K, cover: 0.24, cells: 2, soft: 0.02 },
			{ color: USSR_7K, cover: 0.15, cells: 2, soft: 0.02 },
		],
	},
	/** Olive drab of the vehicles sent under Lend-Lease, left as they came. */
	allied_olive: { base: '#55512f' },
	/** Dunkelgrau, the dark grey of 1941. */
	german_grey: { base: '#5d6266', bare: RED_PRIMER },
	/** Plain Dunkelgelb, the dark yellow of 1943. */
	german_yellow: { base: DUNKELGELB, bare: RED_PRIMER },
	/** Dunkelgelb with sprayed Olivgrün. */
	german_two_tone: { base: DUNKELGELB, spots: [{ color: OLIVGRUEN, cover: 0.32 }], bare: RED_PRIMER },
	/** Dunkelgelb with sprayed Olivgrün and Rotbraun. */
	german_three_tone: {
		base: DUNKELGELB,
		spots: [
			{ color: OLIVGRUEN, cover: 0.26 },
			{ color: ROTBRAUN, cover: 0.13 },
		],
		bare: RED_PRIMER,
	},
} satisfies Record<string, PaintScheme>

export type PaintId = keyof typeof PAINTS

/** A nation's paint, and the ones it changes to on the maps of some seasons. */
const PAINT_RULES: Record<Nation, { default: PaintId } & Partial<Record<PaintSeason, PaintId>>> = {
	ussr: { default: 'ussr_two_tone' },
	germany: { default: 'german_grey', autumn: 'german_three_tone' },
}

/**
 * Vehicle paint: one tiling texture per paint job, with and without the winter's whitewash (base coat, camouflage,
 * wear), a shared surface-relief texture, and the dust the running gear throws on the lower plates (a tint by height).
 */
export const TANK_PAINT = {
	textureSize: 512, // px
	tile: 4, // m of plate one paint tile covers
	surfaceSize: 256, // px: relief and roughness texture
	surfaceTile: 1.5, // m
	bumpScale: 0.6,
	whitewashColor: '#d6d8d0',
	whitewash: 0.62, // share of the surface under worn whitewash on a winter map, over any paint
	chipColor: '#3d3a33',
	/**
	 * The paint a vehicle wears until players choose their own: its nation's, in a battle the one of the map's season
	 * if there is one. A vehicle with a paint of its own (`TankDef.paint`: the Lend-Lease ones) keeps it everywhere.
	 */
	byNation: PAINT_RULES,
	/** Wear drawn into the paint texture. */
	wear: {
		chips: 0.012, // share of the surface chipped through
		thin: 0.1, // share rubbed thin: lighter and greyer
		thinTone: 0.3, // how far those patches go
		rust: 0.03, // share stained by rust
		rustColor: '#5f3b28',
		rustTone: 0.3,
		scratches: 70, // per tile
		scratchLength: [0.04, 0.22] as const, // × the tile
		scratchTone: 0.45,
	},
	/** Dust and mud: colour multipliers the paint takes at the ground, fading out by `dirtTop` metres up. */
	dirt: {
		spring: [0.8, 0.7, 0.55], // the thaw's mud
		summer: [1.3, 1.2, 1.02],
		autumn: [0.74, 0.64, 0.5],
		winter: [0.72, 0.68, 0.62],
	} satisfies Record<PaintSeason, [number, number, number]>,
	trackTone: 1.5, // × the brightness of the track belt's link texture
	trackSide: 35, // 0–255 before `trackTone`: the side of the track band, the face behind the wheels in a side view
	dirtTop: 1.7, // m
	dirtStrength: 0.75,
}

/**
 * Shading worked into a vehicle's model when it is built (`game/tank/model/shading.ts`) and what its material adds
 * to the paint: nothing here costs a pass or a draw call of its own but the patch of shade under the belly.
 */
export const TANK_LOOK = {
	/** False where nothing is drawn (the ranked server): the models are built without any of it. */
	bake: true,
	/** The shade of the vehicle's own recesses, in the vertex colours. */
	occlusion: {
		reach: 0.6, // m: shapes farther than this shade nothing
		rays: 12, // per vertex
		strength: 0.8, // × the share of the sky closed off
		floor: 0.42, // the darkest a vertex gets, × its colour
		lift: 0.02, // m off the surface the rays start from
	},
	/** Paint worn light along the outward corners of the plates. */
	edges: {
		width: 0.014, // m
		angle: 28, // °: plates meeting flatter than this have no worn edge between them
		smallest: 3.5, // × the width: faces narrower than this carry no worn edge
		beyond: 0.015, // m past a side, in the face's plane: a face found there carries the surface on, no edge
		near: 0.012, // m off that face's plane at most
		light: 0.3, // how far the paint goes toward the worn tone
		tone: [0.62, 0.6, 0.52] as const, // bare, dusty metal (linear RGB), mixed with the paint
		gloss: 0.3, // share of the roughness the worn metal loses
	},
	soot: { reach: 0.42, tone: 0.42 }, // m back from the muzzle; × the colour
	roughness: 0.9, // × the relief texture's own (0.62 to 1)
	/** The soft shade on the ground under the hull. */
	contact: { margin: 0.3, core: 0.45, opacity: 0.55, y: 0.06 }, // m round the hull; share of it fully dark; m over the ground
}

/** How the hull rides on its two tracks. */
export const SUSPENSION = {
	maxRoll: 0.6, // rad
	trackSamples: 5, // points sampled along each track
	trackInset: 0.42, // track centre-line, fraction of the hull width from the axis
	sink: 0.15, // m: the hull may settle this far below the ground under its centre
}

/** The hull rocking on its springs from shots, hits, blasts and its own driving (looks only). */
export const HULL_ROCK = {
	frequency: 8.5, // rad/s: how fast the sprung hull swings
	damping: 0.3, // damping ratio: it swings past level and back a couple of times
	shot: 0.03, // rad: the kick of a 75 mm gun on a vehicle of `refHp` hit points…
	caliberPower: 1.5, // …growing with (calibre / 75) to this power…
	refHp: 700, // …and falling with the square root of the vehicle's hit points (its weight, near enough)
	mortarShot: 0.35, // × for a rocket mortar round (it leaves the barrel on its own motor)
	hit: 0.85, // × the kick of the gun that fired: what its shell gives the vehicle it strikes
	bounce: 0.6, // × that for a shell that did not go in
	blast: 0.07, // rad: a full-power blast right beside a `refHp` vehicle
	blastReach: 1.8, // × the blast radius: tanks this far out still rock
	wreckReach: 14, // m: a vehicle going up rocks its neighbours this far out
	death: 0.06, // rad: the lurch of the vehicle that is destroyed
	accel: 0.008, // rad per m/s²: squat pulling away, dip under braking
	shift: 0.012, // rad: the nod as the gearbox shifts up and the drive lets go
	maxAccel: 9, // m/s²: a wall or a ram does not throw the hull further than this
	accelSmoothing: 9, // 1/s
	turn: 0.0035, // rad per m/s² of a turn: lean outward
	maxLean: 0.03, // rad
	max: 0.13, // rad: the most the springs give either way
	rest: 2e-4, // rad: below this the hull is still and costs nothing
}

/** What a running tank throws up: dust from under its tracks and smoke from its exhaust (`client/src/fx/tankFx.ts`). */
export const TANK_FX = {
	dust: {
		minSpeed: 2, // m/s: slower raises none
		rate: 1.2, // puffs per second per m/s of speed, × the ground's dust below
		/** How dusty the ground under the tank is (0–1): dry earth and roads, hardly any on grass, none on water. */
		biome: {
			field: 1,
			road: 0.9,
			sand: 1,
			rail: 0.6,
			town: 0.7,
			village: 0.45,
			mountain: 0.5,
			mud: 0.25,
			base: 0.15,
			meadow: 0.08,
			forest: 0.05,
			water: 0,
		} as Record<string, number>,
		/** × by season: the ground is damp in spring, under snow in winter. */
		season: { spring: 0.6, summer: 1, autumn: 0.85, winter: 0 } as Record<string, number>,
		/** × by weather: wet in the rain, damp in the fog. */
		weather: { clear: 1, overcast: 0.9, dawn: 0.8, dusk: 0.9, fog: 0.5, rain: 0, snow: 0 } as Record<
			string,
			number
		>,
	},
	exhaust: {
		idleRate: 1.5, // thin grey puffs per second from the pipes at idle…
		loadRate: 7, // …and more, darker, under load (throttle while far from top speed)
		/**
		 * A cloud of black smoke from the pipes: the driver puts his foot down from a standstill or low speed, or the
		 * gearbox shifts up (the revs climb through `ENGINES[…].gears` on the way to top speed, as the engine's sound
		 * does). Its length in s, and its puffs per second.
		 */
		soot: { kick: 0.9, shift: 0.55, rate: 26 },
		/** × the soot of a diesel (by `ENGINES[…].diesel`, 0–1): a petrol engine smokes less. */
		petrol: 0.45,
	},
}

/**
 * Birds: a flock rises from a wood or a bush when a gun goes off near it or a vehicle drives close by. A look and a
 * sound of the browser's own: nothing in the battle knows of them (online each player sees flocks of their own).
 */
export const BIRDS = {
	max: 64, // birds in the air at once (one mesh)
	flock: [2, 16] as const, // birds in a flock: small ones far more often than big ones (the roll is squared)
	flocks: 4, // flocks in the air at once
	shotReach: 45, // m from a gun going off: a wood or a bush this near loses its birds
	passReach: 13, // m from a moving vehicle
	passSpeed: 2.5, // m/s: slower vehicles disturb nobody
	shotChance: 0.7, // of a flock when a gun goes off near cover
	passChance: 0.25, // of a flock at each look of a vehicle that passes cover (the rest of the cover is empty)
	look: 0.6, // s between the looks around one vehicle
	seen: 320, // m from the camera: nothing rises farther off
	quiet: 75, // s a place has no birds after a flock left it…
	quietCell: 60, // …the place being a square this wide, m
	life: [9, 13] as const, // s a bird is in the air before it is gone into the sky
	climb: [3.5, 6.5] as const, // m/s up at the start, easing off
	speed: [9, 14] as const, // m/s across
	spread: 0.9, // rad: how far apart the birds of a flock head
	flap: [9, 13] as const, // wing beats a second
	span: 0.55, // m, half a wing span
	weather: { rain: 0.4, snow: 0.4, fog: 0.6 } as Partial<Record<string, number>>, // × the chances
	winter: 0.5, // × the flock in winter
	color: '#17171a',
}

/**
 * Field works: trenches for the infantry with a parapet, sandbags, barbed wire, an abandoned gun, crates. Scenery
 * only: a vehicle drives through all of it (bags, wire, guns and crates are flattened under the hull), a shell flies
 * through, nothing hides behind it. Laid out from the map's seed in the browser.
 */
export const FIELDWORKS = {
	baseSites: 3, // sites in front of each base…
	baseReach: [70, 130] as const, // …this far from it, m
	baseFan: 0.75, // rad to either side of the way to the enemy
	laneSites: 2, // sites beside each lane
	laneSide: [22, 46] as const, // m off the lane
	tries: 6, // places tried for a site
	apart: 60, // m between sites
	slope: 2.2, // m of height difference across a site: steeper ground gets none
	roadClear: 14, // m from a road
	ground: ['meadow', 'field'] as readonly string[],
	trench: {
		legs: [4, 7] as const, // straight pieces of a trench
		leg: [6.5, 9] as const, // m each
		zig: 2.3, // m each corner is off the trench's line
		width: 1.5, // m
		part: 2.2, // m: a leg is drawn in pieces this long, each on the ground under it
		lift: 0.1, // m the floor lies over the ground
		parapet: [1.5, 0.5] as const, // the bank in front: width and height, m
		back: [1.0, 0.28] as const, // the lower bank behind
		floor: '#221a12',
		earth: '#5d4b35',
		snow: '#c9cbc8', // the banks in winter
	},
	bags: { color: '#a3946c', winter: '#b9b3a2', flat: 0.22 },
	wire: { ahead: 13, pieces: [5, 9] as const, piece: 3, color: '#3b3632', flat: 0.1 },
	gun: { share: 0.4, color: '#4b5140', flat: 0.3 }, // the share of the sites with an abandoned gun
	crates: { share: 0.6, color: '#6d5a3a', flat: 0.2 },
	crush: 0.4, // m: how far past its outline a hull flattens things
}

/** A shot's muzzle blast. */
export const FX_SHOT = {
	rapidSmoke: 0.12, // × the smoke of each round of a gun firing on from its magazines (Wirbelwind)
	/**
	 * How much smoke a gun makes, by its calibre: one shot of a big gun hides as much as a run of shots of a light
	 * tank. Up to `from` mm a shot has the plain cloud; over it the puffs grow in number (× calibre / `from`, at most
	 * `most`) and hang longer (`linger` more of their life for each time over, at most `lingerMost` ×).
	 */
	smoke: { from: 55, most: 3.2, linger: 0.75, lingerMost: 2.4 },
	/**
	 * The player's own smoke in the gun sight: the cloud at the muzzle lies under the sight's narrow field, so a part
	 * of it is laid across the field itself. From `from` mm (nothing) to `full` mm (`puffs` of them).
	 */
	sight: { from: 35, full: 130, puffs: 72, ahead: [9, 16] as const, alpha: 0.6, life: [1.4, 2.4] as const },
	/** Size of a solid shot's strike by calibre: × calibre / `caliber`, within `range`. */
	strike: { caliber: 75, range: [1, 2.2] as const },
	/** The flash where the player's own shell strikes is at least this share of the picture's height, at any distance. */
	glint: 0.02,
}

/**
 * Shells in flight (`client/src/fx/tracers.ts`): a glowing bolt for every shell, and behind the player's own a trail
 * that hangs along its whole way for a moment. Other vehicles' shells leave none: it would point at a hidden gun.
 * Widths in m, but never thinner or thicker on screen than the `px` pair (CSS pixels); all × `caliber` / 75, within `scale`.
 */
export const TRACER = {
	bolt: { length: 14, width: 0.3, px: [3, 9] as const },
	trail: { width: 0.2, px: [2, 6] as const, life: 1.1, rapidLife: 0.2, pieces: 2048, opacity: 0.9 },
	scale: [0.6, 1.6] as const,
	cool: 0.5, // share of the trail's life it still glows, before it is a thread of smoke
	colors: { hot: '#fff0c4', warm: '#ff8a2a', smoke: '#cfc8ba' },
}
