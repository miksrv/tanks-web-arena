import type { Weather } from './weather'
import type { SeasonId } from './world'

export const RENDER = {
	maxFps: 60, // frame-rate cap on any refresh rate (high-refresh displays would otherwise multiply the GPU load and heat)
	garageFps: 10, // the garage loop: sound and HUD only, the battle scene is not drawn behind it (the garage's own scene runs at maxFps)
	earlySlack: 2, // ms: a frame may come this early and still count as on time (rAF stamps jitter)
	nearRate: 0.1, // a panel at most this much faster than the target renders every refresh (60.5 Hz: no skipped frame)
	maxStep: 0.05, // s: longer frames are simulated slower rather than in one big step
	maxRawFrame: 0.25, // s: a longer gap between frames (hidden tab, hitch) is counted as this much
}

/** How the picture is drawn: the player's choice in the garage. Only the looks differ, never what is on the map or how far one sees. */
export type GraphicsId = 'standard' | 'light'

export interface GraphicsDef {
	maxScale: number // render scale ceiling (× devicePixelRatio capped here); the adaptive scaler works below it
	minScale: number
	antialias: boolean
	shadows: boolean
	thinFoliage: boolean // grass and undergrowth start at `FoliageDef.lowTufts` (touch devices always do)
	detail: number // decorative work at the full resolution, 1 = all of it (`RENDER_DETAIL`)
	garageScale: number // device pixels per CSS pixel of the main screen's scene at most: it is drawn all the time the screen is open
	garageGrass: number // share of that scene's grass
	trackMarks: boolean // the vehicles leave track marks on the ground (`TRACK_MARKS`)
}

export const GRAPHICS: Record<GraphicsId, GraphicsDef> = {
	standard: {
		maxScale: 1.25,
		minScale: 0.75,
		antialias: true,
		shadows: true,
		thinFoliage: false,
		detail: 1,
		garageScale: 1.5,
		garageGrass: 1,
		trackMarks: true,
	},
	light: {
		maxScale: 0.85,
		minScale: 0.5,
		antialias: false,
		shadows: false,
		thinFoliage: true,
		detail: 0.7,
		garageScale: 0.85,
		garageGrass: 0.4,
		trackMarks: false,
	},
}

/** Dynamic resolution: the render scale follows the average frame time of fixed windows of frames. */
export const ADAPTIVE_RESOLUTION = {
	windowFrames: 60, // frames per measuring window
	step: 0.125, // render scale change per notch
	slowRatio: 1.3, // frames this much longer than the target on average (≈ 30 % missed vsyncs at 60 Hz) lower the scale
	cleanRatio: 1.05, // within 5 % of the target on average: room to raise the scale again
	cooldownAfterDrop: 1.5, // s without another change after the scale was lowered
	maxRetry: 90, // s: ceiling of the back-off before the scale is raised again
}

/** Sky, haze and light of one season. */
export interface SkyDef {
	bg: string
	fog: string
	fogNear: number
	fogFar: number
	sky: string
	ground: string
	sun: string
	sunI: number
	hemiI: number // sky light: what the shadows are lit by
}

/** Sky, haze and light per season. */
export const SKY: Record<SeasonId, SkyDef> = {
	spring: {
		bg: '#a8d2f2',
		fog: '#b8d8ee',
		fogNear: 105,
		fogFar: 820,
		sky: '#b8d8ff',
		ground: '#9ea870',
		sun: '#ffeac4',
		sunI: 1.6,
		hemiI: 1.02,
	},
	summer: {
		bg: '#a6cdf0',
		fog: '#b2d2ee',
		fogNear: 100,
		fogFar: 840,
		sky: '#b4d4ff',
		ground: '#a39a6c',
		sun: '#ffe6bb',
		sunI: 1.7,
		hemiI: 1.0,
	},
	autumn: {
		bg: '#a9c9ea',
		fog: '#bcd2e6',
		fogNear: 115,
		fogFar: 780,
		sky: '#bcd4f6',
		ground: '#96784a',
		sun: '#ffd898',
		sunI: 1.72,
		hemiI: 0.93,
	},
	winter: {
		bg: '#b2d0ee',
		fog: '#c6daee',
		fogNear: 130,
		fogFar: 720,
		sky: '#bcd6fa',
		ground: '#b4bccb',
		sun: '#fff0d8',
		sunI: 1.45,
		hemiI: 0.9,
	},
}

/**
 * How the weather and the hour change the season's sky: a tint mixed into the sky colours (`k` = share), light
 * multipliers and, for dawn and dusk, a low sun on its own bearing.
 */
export interface WeatherLook {
	tint?: string
	k?: number
	sun?: string
	sunI: number
	hemiI: number
	sunOffset?: { x: number; y: number; z: number }
	/** Fog colour pulled toward the background (fog banks look solid). */
	fogToBg?: boolean
}
export const WEATHER_LOOK: Record<Weather, WeatherLook> = {
	clear: { sunI: 1, hemiI: 1 },
	overcast: { tint: '#9aa3aa', k: 0.55, sunI: 0.45, hemiI: 1.25 },
	dawn: { tint: '#e9b79a', k: 0.4, sun: '#ffc49a', sunI: 1, hemiI: 1.05, sunOffset: { x: 170, y: 62, z: 50 } },
	dusk: { tint: '#c98663', k: 0.45, sun: '#ff9a5a', sunI: 1, hemiI: 1, sunOffset: { x: -165, y: 52, z: -60 } },
	fog: { tint: '#b9c0c5', k: 0.75, sunI: 0.5, hemiI: 1.2, fogToBg: true },
	rain: { tint: '#7f8a92', k: 0.7, sunI: 0.3, hemiI: 1.05 },
	snow: { tint: '#c4cbd2', k: 0.6, sunI: 0.4, hemiI: 1.2, fogToBg: true },
}

/** The cloud layer of a weather: how much of the sky it covers and how it is lit. */
export interface CloudLook {
	cover: number // 0..1: share of the noise that becomes cloud (≈ share of the sky)
	soft: number // width of the cloud's edge in noise units: small = crisp heaps, large = a blurred sheet
	light: string // the side lit by the sun
	shade: string // the thick middle and the side away from the sun
	speed: number // m/s of drift
	/** Cartoon clouds instead of the noise layer: how many heaps drift over the map (`client/src/render/puffs.ts`). */
	puffs?: number
}
/** Weathers with clouds; fog and snowfall hide the sky behind a solid haze and have none. */
export const CLOUD_LOOK: Partial<Record<Weather, CloudLook>> = {
	clear: { cover: 0.42, soft: 0.1, light: '#ffffff', shade: '#a9c0e0', speed: 6, puffs: 22 },
	overcast: { cover: 0.8, soft: 0.3, light: '#c9ced3', shade: '#7f878e', speed: 14 },
	dawn: { cover: 0.48, soft: 0.14, light: '#ffe2c0', shade: '#b895a4', speed: 5, puffs: 26 },
	dusk: { cover: 0.52, soft: 0.14, light: '#ffb878', shade: '#8a6a80', speed: 5, puffs: 26 },
	rain: { cover: 0.9, soft: 0.32, light: '#8d969d', shade: '#565e66', speed: 20 },
}
/** The cloud layer as a whole (`client/src/render/clouds.ts`). */
export const CLOUDS = {
	noiseSize: 256, // px: side of the noise texture drawn at start
	octaves: 5,
	height: 900, // m above the camera: how fast the layer slides back as the tank drives under it
	scale: 0.11, // noise repeats per layer height: smaller = bigger clouds
	horizon: 0.16, // the clouds fade out below this sine of the elevation (≈ 9°), into the haze
	skyShare: 0.18, // how much of the sky's own colour is mixed into the cloud colours
	windBearing: 0.6, // rad
	// The cartoon heaps of a fair sky: faceted, flat underneath, a handful of shapes instanced
	puffs: {
		seed: 77,
		shapes: 5,
		max: 30,
		span: 1500, // m either way from the map's middle: they drift across this square and come back in at its edge
		height: [240, 420] as const, // m, the flat bottom
		size: [110, 260] as const, // m long
		tall: 0.75, // × the length
		deep: 0.8,
	},
}

/** The picture's colour grade, applied with the tone mapping (no extra pass). */
export const GRADE = {
	exposure: 1.55,
	saturation: 0.92, // × after the filmic curve, which washes colours out: 1 = as the curve leaves them
	contrast: 0.2, // share of an S-curve mixed in: deeper shade, brighter light
	shade: [0.95, 0.99, 1.06] as const, // × the colour of the darkest pixels: cool shade
	light: [1.04, 1.0, 0.94] as const, // × the colour of the brightest: warm light
}

/** Scene light and fog that do not depend on the season. */
export const ENVIRONMENT = {
	/**
	 * The haze gathers sooner than a straight line from `fogNear` to `fogFar` (0: that line; 1: most of it already there
	 * half way): the middle distance pales into the sky, and where the haze turns solid stays where it was.
	 */
	hazeCurve: 0.5,
	/** The satellite view looks down from a few hundred metres: haze that suits the ground view would wash it out. */
	artyFog: { near: 900, far: 2400 }, // m
	/** Sun offset from the camera target; the shadow box travels with it. */
	sunOffset: { x: 90, y: 180, z: 60 }, // m
	shadowHalfSize: 110, // m: half the side of the sun's shadow box
	/**
	 * The scenery (trees, bushes, rocks, buildings) is cut into n × n sectors of the map, a mesh each, so the camera
	 * and the shadow box draw only the sectors they see.
	 */
	sceneSectors: 4,
	sectorPad: 12, // m added to a sector mesh's bounding sphere: a falling tree leans out of it
}

/** Decorative work (grass, far particles) at a lowered resolution, 1 = all of it (`AdaptiveResolution.detail`). */
export const RENDER_DETAIL = {
	min: 0.4, // never below this
	step: 0.18, // less for each step the resolution goes down
	floor: 0.25, // less again at the lowest resolution on a weak device
}

export const CAMERA = {
	distance: 12, // m behind the tank
	minDistance: 6,
	maxDistance: 32,
	height: 2.4, // m: how far above the hull the chase camera rides (low: the view of a man standing behind the tank)
	pitch: 0.14, // rad down at the start of a battle
	lookUp: [0.15, 0.3] as const, // rad the chase view and the gun sight may look above the horizon…
	skyUp: 1.2, // …and with a gun laid nearly straight up (anti-aircraft: `gun.elevMax` over 1 rad), at most this
	fov: 55,
	artyHeight: [90, 520, 260] as const, // artillery view: distance from the aim point, min, max, default (wheel zooms)
	/**
	 * The artillery view looks down the shell's way in: from the gun's side, at the angle the shell falls at the aim
	 * point, so what a house hides on screen is what it shields from the shell. Zoomed out past the default distance it
	 * rises toward `topElev` for the overview.
	 */
	artyTilt: {
		topElev: 75, // deg above the horizon at the farthest distance
		minElev: 25, // deg: never flatter than this
		nearGun: 25, // m: an aim point this close to the gun keeps the last heading
		turnRate: 5, // 1/s: how fast the heading and the angle follow the aim point
		/** A flatter view comes closer: the distance × sin(angle) / sin(fullElev), never under `nearShare`. */
		fullElev: 55, // deg: the angle of a full howitzer arc, seen from the whole distance
		nearShare: 0.5,
	},
	artyFov: 45,
	sensitivity: 0.0022, // rad per mouse pixel
	sniperSensitivity: 0.022, // × per degree of the gun sight's field of view (the picture moves alike at any zoom)
	aimRange: 900, // m the reticle ray reaches…
	sniperAimRange: 1500, // …and in the sniper view
	wheelNotch: 90, // wheel pixels per notch (a mouse click is ~100; see `Input`)
	wheelQuietMs: 120, // a burst of small wheel deltas ends after this long without wheel input
	wheelModeLockMs: 350, // after the wheel switched the camera mode, it does not switch again for this long
	/**
	 * The flight before a battle (the count): the camera starts high over the field ahead of the tank, looking the way
	 * the tanks face (toward the corner farthest from the team's base), and flies backwards and down: the field draws
	 * away, the team's line comes into the picture from below, and the camera settles in its place behind the tank.
	 */
	intro: {
		duration: 8, // s; the count is `MATCH.countdown` (9): the camera is behind the tank when the count shows 1
		height: 95, // m above the tank at the start
		ahead: 170, // m ahead of the tank at the start, the way it faces
		pitch: 0.36, // rad down at the start: the field below, the far rim at the top of the picture
	},
	/**
	 * The flight after a battle (the result): the camera leaves its place behind the tank, rising and drawing back
	 * with its look falling onto the field ahead, so the picture shows where the battle stopped; then it drifts on.
	 */
	outro: {
		duration: 5, // s to rise
		height: 30, // m up
		back: 28, // m further back
		lookAhead: 36, // m ahead of the tank the look comes down to
		drift: 0.7, // m/s up and back after that, while the result is on
		driftFor: 20, // s the drift lasts at most (a result left on screen must not carry the camera off the map)
	},
	/**
	 * The map of places to come back on (a mode with a choice of them): the camera rises from the wreck to high over
	 * the field and looks straight down, the map's sides along the screen's and the way to the enemy (to the nearest
	 * side) up; the picture never reaches past the map's edge, and the player moves it about (the cursor at the
	 * screen's edge, or a finger). It comes down again to the tank that came back, or to a teammate's.
	 * Every change of view glides (`glide`).
	 */
	overview: {
		pitch: 1.5, // rad down: straight but for a touch of relief
		viewHalf: 170, // m of ground from the middle to the picture's top edge, at most (less when the map is narrower)
		edge: 25, // m inside the map's edge the picture stops (past it there is only the sea)
		edgeScroll: 40, // px from the screen's edge the cursor starts moving the picture…
		pan: 300, // …at up to this many m/s at the very edge
		highFog: 45, // m over the ground: a glide down keeps the high view's far fog above this
	},
	/** Seconds a change of view takes: up to the map, down to a teammate, between teammates, down to the tank back. */
	glide: { map: 1.6, ally: 1.3, next: 0.9, back: 1.7, result: 1.2 },
	/** The glide rises over the way between two views by this share of its length (at most `arcMax` m). */
	glideArc: 0.2,
	glideArcMax: 120,
	/**
	 * Shake: every event adds "trauma" (0..1, it drains at `decay` per second) and the camera trembles by trauma²;
	 * events with a direction also knock it along that direction on a spring.
	 */
	shake: {
		strength: 1, // × everything below (0 switches the shake off)
		decay: 1.5, // trauma per second
		sway: 0.2, // m: tremble of the position at full trauma
		roll: 0.022, // rad: …of the horizon
		turn: 0.011, // rad: …of the heading and the pitch (× the zoom in the gun sight)
		sniperRoll: 0.4, // × the roll in the gun sight
		frequency: 34, // rad/s: base frequency of the tremble
		kickFrequency: 15, // rad/s: the knock's spring
		kickDamping: 0.55,
		push: 0.45, // m: a knock of strength 1 moves the chase camera this far (× `sniperPush` in the gun sight)
		sniperPush: 0.25,
		rise: 0.018, // rad: the player's own shot of strength 1 throws the view up (× the zoom in the gun sight)
		tilt: 0.03, // rad: a hit of strength 1 from the side tilts the horizon
		shot: [0.12, 1 / 200] as const, // own shot: trauma = [0] + calibre mm × [1] (an autocannon burst must not add up)
		rocket: 0.2, // one rocket of a salvo leaving the rails
		hit: [0.5, 0.45] as const, // hit taken: [0] + [1] × the damage as a share of `hitFull` of the hit points
		hitFull: 0.3,
		splash: 0.5, // fragments of a blast reached the player
		blastReach: [25, 70] as const, // m: a blast is felt this far: [0] + [1] × its power
		nearShot: 1 / 420, // another vehicle's shot nearby: blast power per mm of calibre…
		nearShotMax: 0.36, // …at most
	},
}

/** Player controls. */
export const CONTROLS = {
	shotBuffer: 0.3, // s: a click this close to the end of the reload fires the moment the gun is loaded
	reloadCueMin: 2, // s: guns that reload faster than this (autocannons) give no "loaded" cue
}

/** Touch controls of a tablet (`client/src/touch.ts`). */
export const TOUCH = {
	look: 1.6, // a finger's drag, px → the mouse's px (the camera's own sensitivity does the rest)
	stickArea: 0.4, // share of the screen's width from the left where a touch takes the drive stick
	stickRadius: 60, // px: the stick's travel
	stickDead: 0.3, // share of the travel before the stick counts as pushed (then one of eight 45° sectors)
	tapTime: 0.25, // s: a touch shorter than this, that barely moved, is a tap
	tapMove: 12, // px
}

/**
 * One layer of foliage around the camera (`GRASS.layers`): tufts of a few leaves, placed and swayed on the GPU. Purely
 * a look: nothing in the battle (movement, sight, shells) knows about it. Its tint comes from the ground under it.
 */
export interface FoliageDef {
	radius: number // m: tufts grow this far from the camera and shrink away over the last `fade` of it
	fade: number
	tufts: number // in the square of side 2 × radius around the camera, before the ground thins them
	lowTufts: number // weak GPUs and touch devices
	blades: number // leaves per tuft
	height: [number, number] // m: a tuft's height, smallest to largest
	width: number // m: a leaf's width at its root
	spread: number // m: how far a tuft's leaves stand from its centre
	lean: [number, number] // m: how far a leaf's tip leans out (× its height share)
	sink: number // m: the roots start this far under the ground (the ground mesh and the GPU's height differ slightly)
	wind: number // m: how far a tip sways
	root: number // a leaf's colour at its root and at its tip, × the ground's colour under it
	tip: number
	tipTint: string // the tips lean toward this
	tipTintK: number
	vary: number // tufts differ this much in brightness, and lean as much toward yellow or toward blue-green
	/** How thick it grows per biome (0–1); none: the ground's own grass thickness (`GRASS.biome`, `plots`). */
	biome?: Record<string, number>
}

/** The grass and the undergrowth, and how thick the grass grows on each ground. */
export const GRASS = {
	maxView: 140, // m: a camera higher than this over the ground (the satellite view) draws none
	shoreClear: 0.25, // m above the water: none on a wet shore
	/** Grass thickness per biome (0–1). */
	biome: {
		field: 0.8,
		meadow: 1,
		forest: 0.7,
		mountain: 0.45,
		road: 0,
		water: 0,
		mud: 0.1,
		village: 0.6,
		town: 0.08,
		base: 0.55,
		sand: 0.05,
		rail: 0,
	},
	/** Grass thickness per field plot: tall grain, bare ploughed earth, something green. */
	plots: { grain: 0.9, ploughed: 0, green: 1 },
	layers: {
		grass: {
			radius: 62,
			fade: 0.35,
			tufts: 40000, // ≈ 2.6 per m²
			lowTufts: 12000,
			blades: 7,
			height: [0.3, 0.7],
			width: 0.12,
			spread: 0.32,
			lean: [0.08, 0.2],
			sink: 0.12,
			wind: 0.12,
			root: 0.55,
			tip: 1.25,
			tipTint: '#e8f0a0', // sun-bleached
			tipTintK: 0.18,
			vary: 0.22,
		},
		// Ferns and low shrubs on the forest floor, a few at the edges of the villages
		fern: {
			radius: 55,
			fade: 0.35,
			tufts: 7000,
			lowTufts: 2500,
			blades: 6,
			height: [0.45, 1.1],
			width: 0.34,
			spread: 0.2,
			lean: [0.35, 0.6],
			sink: 0.08,
			wind: 0.06,
			root: 0.45,
			tip: 1.05,
			tipTint: '#a8c860',
			tipTintK: 0.12,
			vary: 0.3,
			biome: { forest: 0.9, village: 0.12, meadow: 0.04, field: 0, mountain: 0.1, base: 0.03 },
		},
	} satisfies Record<string, FoliageDef>,
}

/**
 * Shade baked onto the ground once per map (the light a lightmap would hold): soft dark patches under the trees,
 * bushes and rocks and along the foot of the walls. The ground and the grass are multiplied by it.
 */
export const GROUND_SHADE = {
	size: 1024, // px across the map (≈ 0.9 m a pixel on a standard map)
	tree: { r: 4.2, k: 0.6 }, // m of radius at scale 1, darkness at the trunk (0–1)
	bush: { r: 1.7, k: 0.5 }, // r × the bush's own radius
	rock: { r: 1.8, k: 0.55 }, // r × the rock's own radius
	building: { pad: 4, k: 0.75, rings: 6 }, // m it reaches out from the walls, darkness at the wall, steps of its fade
	floor: 0.5, // nothing is darker than this
	macro: 0.16, // the ground (and the grass on it) lighter and darker in patches tens of metres wide, ± half of this
	micro: 0.1, // and a fine grain a metre or so across (the bare ground only: the grass has its own)
	/** The same patches differ in hue too, drier and yellower or deeper and bluer (± half of this); never the snow. */
	hue: { spring: 0.16, summer: 0.2, autumn: 0.22, winter: 0 } as Record<string, number>,
}
