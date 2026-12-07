// Effects and vehicle visuals: sound, particles, precipitation, ground decals, the artillery view, the tank model.
// Units: metres, seconds, radians; colours are hex strings.

import type { SeasonId } from './world'

/** Procedural sound: stereo placement and envelopes. */
export const AUDIO_FX = {
	panWidth: 0.8, // a sound straight to the side is not fully in one ear
	panNear: 12, // m: closer sounds are pulled toward the centre (they come from all around the hull)
	airFar: 0.08, // air absorption: lowpass at the edge of a sound's reach, as a fraction of the near cutoff
	silent: 0.0001, // floor for exponential envelopes (they cannot reach zero)
	plate: [1, 2.32, 4.25, 6.63], // inharmonic partials of a struck steel plate: armour clangs, breech, debris
}

/** CPU-simulated point particles. */
export const PARTICLES = {
	max: 6000, // particles alive at once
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

/** Artillery (satellite) view overlay. */
export const ARTY_VIEW = {
	ringSegments: 64, // line segments of the reticle
	arcSegments: 48, // …of the planned trajectory
	gunSegments: 32, // …of the gun marker ring
	markers: 16, // the player's shells in flight that carry a marker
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
	wreckColor: '#2e2a26',
	blownUp: [9, 13] as const, // m/s: launch speed of a turret thrown by its ammunition
	blownOut: [1.5, 4] as const, // m/s sideways
	wheelSegments: 12,
	/** The barrel slides back by caliber × this (within the limits, m) on a shot and runs out again in `recoilTime` s. */
	recoilPerMm: 1 / 260,
	recoilLimits: [0.12, 0.5] as const,
	recoilTime: 0.45,
	wheelOutset: 0.03, // m: wheels stand proud of the track side so their faces show
	trackPitch: 0.15, // m: length of one track link
	trackArc: 5, // segments of the track band round the sprocket and the idler
}

/** A camouflage colour sprayed over the base coat. */
export interface PaintSpots {
	color: string
	cover: number // share of the surface, 0..1
}

/** One paint job: the base coat, sprayed camouflage and winter whitewash. */
export interface PaintScheme {
	base: string
	spots?: PaintSpots[]
	/** Share of the surface under worn whitewash. */
	whitewash?: number
}

export type PaintSeason = SeasonId

const USSR_4BO = '#5f6b3c'
const DUNKELGELB = '#b3a06a'
const GERMAN_SPOTS: PaintSpots[] = [
	{ color: '#56633a', cover: 0.26 }, // Olivgrün
	{ color: '#6d4a35', cover: 0.13 }, // Rotbraun
]

/**
 * Vehicle paint: one tiling texture per nation and season (base coat, camouflage, chips, streaks), a shared
 * surface-relief texture, and the dust the running gear throws on the lower plates (a tint by height).
 */
export const TANK_PAINT = {
	textureSize: 512, // px
	tile: 4, // m of plate one paint tile covers
	surfaceSize: 256, // px: relief and roughness texture
	surfaceTile: 1.5, // m
	bumpScale: 0.6,
	whitewashColor: '#d6d8d0',
	chipColor: '#3d3a33',
	schemes: {
		ussr: {
			spring: { base: USSR_4BO },
			summer: { base: USSR_4BO },
			autumn: { base: USSR_4BO },
			winter: { base: USSR_4BO, whitewash: 0.62 },
		},
		germany: {
			spring: { base: DUNKELGELB, spots: GERMAN_SPOTS },
			summer: { base: DUNKELGELB, spots: GERMAN_SPOTS },
			autumn: { base: DUNKELGELB, spots: GERMAN_SPOTS },
			winter: { base: DUNKELGELB, spots: GERMAN_SPOTS, whitewash: 0.62 },
		},
	} satisfies Record<string, Record<PaintSeason, PaintScheme>>,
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
	accel: 0.0055, // rad per m/s²: squat pulling away, dip under braking
	maxAccel: 9, // m/s²: a wall or a ram does not throw the hull further than this
	accelSmoothing: 9, // 1/s
	turn: 0.0035, // rad per m/s² of a turn: lean outward
	maxLean: 0.03, // rad
	max: 0.13, // rad: the most the springs give either way
	rest: 2e-4, // rad: below this the hull is still and costs nothing
}
