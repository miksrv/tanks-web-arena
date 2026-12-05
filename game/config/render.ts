import type { Weather } from './weather'
import type { SeasonId } from './world'

export const RENDER = {
	maxFps: 60, // frame-rate cap on any refresh rate (high-refresh displays would otherwise multiply the GPU load and heat)
	garageFps: 10, // the garage loop: sound and HUD only, the battle scene is not drawn behind it (the hangar runs at maxFps)
	maxScale: 1.25, // render scale ceiling (× devicePixelRatio capped here); the adaptive scaler works below it
	minScale: 0.75,
	earlySlack: 2, // ms: a frame may come this early and still count as on time (rAF stamps jitter)
	nearRate: 0.1, // a panel at most this much faster than the target renders every refresh (60.5 Hz: no skipped frame)
	maxStep: 0.05, // s: longer frames are simulated slower rather than in one big step
	maxRawFrame: 0.25, // s: a longer gap between frames (hidden tab, hitch) is counted as this much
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
		sky: '#c0dcfa',
		ground: '#8ea866',
		sun: '#fff0d2',
		sunI: 1.4,
		hemiI: 1.2,
	},
	summer: {
		bg: '#a6cdf0',
		fog: '#b2d2ee',
		fogNear: 100,
		fogFar: 840,
		sky: '#bcd8fa',
		ground: '#8c9c66',
		sun: '#ffeccb',
		sunI: 1.45,
		hemiI: 1.2,
	},
	autumn: {
		bg: '#a9c9ea',
		fog: '#bcd2e6',
		fogNear: 115,
		fogFar: 780,
		sky: '#c4d8f2',
		ground: '#8a743e',
		sun: '#ffdfa8',
		sunI: 1.5,
		hemiI: 1.1,
	},
	winter: {
		bg: '#b2d0ee',
		fog: '#c6daee',
		fogNear: 130,
		fogFar: 720,
		sky: '#c2d8f6',
		ground: '#aab4c4',
		sun: '#fff4e2',
		sunI: 1.3,
		hemiI: 1.0,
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
	/** Cartoon clouds instead of the noise layer: how many heaps drift over the map (`src/render/puffs.ts`). */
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
/** The cloud layer as a whole (`src/render/clouds.ts`). */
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
	exposure: 1.6,
	saturation: 1.0, // × after the filmic curve, which washes colours out: 1 = as the curve leaves them
}

/** Scene light and fog that do not depend on the season. */
export const ENVIRONMENT = {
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

export const CAMERA = {
	distance: 12, // m behind the tank
	minDistance: 6,
	maxDistance: 32,
	height: 2.4, // m: how far above the hull the chase camera rides (low: the view of a man standing behind the tank)
	pitch: 0.14, // rad down at the start of a battle
	sniperFov: [16, 8, 4], // deg zoom steps
	fov: 55,
	artyHeight: [90, 520, 260] as const, // satellite view height above the aim point: min, max, default (wheel zooms)
	artyFov: 45,
	sensitivity: 0.0022, // rad per mouse pixel
	sniperSensitivity: [0.35, 0.18, 0.09], // × per sniper zoom step
	aimRange: 900, // m the reticle ray reaches…
	sniperAimRange: 1500, // …and in the sniper view
	wheelNotch: 90, // wheel pixels per notch (a mouse click is ~100; see `Input`)
	wheelQuietMs: 120, // a burst of small wheel deltas ends after this long without wheel input
	wheelModeLockMs: 350, // after the wheel switched the camera mode, it does not switch again for this long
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
	stickDead: 0.3, // share of the travel before a direction counts as pressed
	tapTime: 0.25, // s: a touch shorter than this, that barely moved, is a tap
	tapMove: 12, // px
}
