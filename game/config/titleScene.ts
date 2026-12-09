/**
 * The main screen's scene (`client/src/hud/titleScene.ts`, built in `titleSceneBuild.ts`): an autumn evening after a
 * battle. The selected vehicle stands in the grass on a high hilltop by a supply depot and its nation's flag, seen
 * from the front and a little from above; behind it the hill falls to a valley with a river, a burning village,
 * burnt-out enemy vehicles, woods, and mountains far off under the sunset.
 * The camera does not move round it; only the fires, the smoke and the light live. The garage's hangar (`HANGAR`)
 * waits for the garage of a later release. Metres, radians, seconds.
 */
export const TITLE_SCENE = {
	seed: 1943, // the same field every time
	maxScale: 1.5, // device pixels per CSS pixel at most: the scene is drawn all the time the main screen is open
	camera: {
		fov: 40, // deg
		/** The vehicle's heading off the camera: a three-quarter view of its front, the gun toward the left. */
		heading: -0.45,
		lift: 4.5, // m over the vehicle's foot: from above, over the edge of the hill to the valley
		targetY: 2, // m over its foot: what the camera looks at (over the vehicle: more of the valley and the sky)
		fitReach: 5.2, // m: the free area beside the panels holds this much round the vehicle
		fitHalfHeight: 2.4,
		span: 15, // m across the picture at the vehicle, at least
		maxDistance: 18,
		/** The camera breathes a little, as if held by hand: m and s. */
		sway: { amp: 0.05, period: 9 },
		far: 4000,
	},
	/** The ground: a grid denser near the hill, `size` m across. */
	ground: {
		size: 1600,
		cells: 260,
		/**
		 * The hill the vehicle stands on: a flat top (an ellipse round x = 0, z = `z`, `rx` by `rz` m) `height` m over
		 * the valley, its edge just behind the vehicle, then a slope `slope` m long down to the valley.
		 */
		hill: { height: 40, z: 10, rx: 50, rz: 16, slope: 90, swell: 0.35, pad: 7 }, // pad: m round the vehicle kept level
		valley: 2.5, // m: the valley floor over the river's water
		rolling: { height: 1.2, scale: 90 }, // the valley's swell: m and m per wave
		/** The river across the valley: its line z = z + bend · sin(x / wave), half its width, its banks, depth. */
		river: { z: -222, bend: 22, wave: 130, half: 13, banks: 10, depth: 4.5 },
		water: { deep: '#2c3a52', shore: '#4a5468', glint: '#e8a070' }, // dark water, the sunset's path across it
		/** Hills behind the valley, rising toward the mountains. */
		rise: { from: 600, to: 900, height: 10 },
		grass: ['#8a7240', '#7a6337', '#94793f', '#6c6a37', '#5f5530'], // dry autumn grass, olive in the hollows
		mud: '#3e3224',
		scorch: '#24201b',
		/** The tracks the vehicle left coming across the hilltop: half the gauge and each track's width. */
		tracks: { gauge: 1.4, width: 0.55 },
	},
	/** Shell craters: x, z, radius. */
	craters: [
		[-14, 4, 1.8],
		[22, -4, 2.4],
		[-26, 6, 2.2],
		[30, -14, 2.6],
		[-34, -12, 2.4],
		[30, -246, 3],
		[-60, -240, 2.6],
		[80, -256, 3.2],
	] as const,
	/** Burnt-out enemy vehicles in the valley, on this side of the river: x, z, heading, burning, turret knocked off. */
	wrecks: [
		{ x: 40, z: -186, heading: 2.2, fire: true, blown: false },
		{ x: -30, z: -194, heading: -0.6, fire: true, blown: true },
	],
	/** The village beyond the river: its houses, x, z, heading, burnt down. */
	village: [
		[22, -292, 0.2, false],
		[4, -308, 0.1, true],
		[44, -306, -0.15, false],
		[22, -330, 0.3, false],
		[68, -294, 0.05, true],
		[-16, -326, -0.2, false],
		[54, -336, 0.25, false],
		[-38, -310, 0.1, false],
		[-8, -352, 0.15, false],
		[86, -320, -0.1, false],
	] as [number, number, number, boolean][],
	/** The izbas' colours, and the share of their windows lit from inside. */
	villageLook: {
		logs: ['#6b4a30', '#5e4229', '#76523a'],
		logEnds: '#8a6a48',
		roofs: ['#5a4a3c', '#7a6a48', '#4f4a44'], // boards, old thatch, shingle
		brick: ['#7a3e2c', '#6a3426'],
		stove: '#8f8270',
		frame: '#d8cdb4', // carved window frames
		light: '#ffc070',
		dark: '#1c1a1a',
		litShare: 0.55,
		charred: '#2a2420',
		fence: '#7a6a52',
		hay: '#a88a4a',
		/** The church: white walls, an onion dome on a drum, a bell tower with a tent roof. */
		church: { x: 6, z: -340, heading: 0.15, walls: '#d6cdbb', roof: '#4e5a52', dome: '#3f6a56', cross: '#d8b24a' },
	},
	/** The valley seen from above: fields in a patchwork (m a side, tints over the grass), a road to the village. */
	fields: { size: 70, tints: ['#6e5236', '#a08a4c', '#7c7a3c', '#8a6a3e', '#b09a5a'], share: 0.65, road: '#7a6448' },
	/** Groves on the valley floor: how many, where, how wide (m), trees a square metre. */
	groves: { n: 28, x: [-650, 650] as const, z: [-240, -800] as const, radius: [22, 70] as const, density: 0.007 },
	/** The supply station by the vehicle (the battle's depot) and the flag of the player's nation over it. */
	depot: { x: -6.5, z: -5.5, heading: 0.3 },
	flag: { x: -8, z: -9, heading: 0.3, pole: 8, cloth: [2.6, 1.7] as const }, // heading: the cloth flies off the camera, toward the village,
	/** Woods: belts of trees between two corners, how many (the far edge of the valley). */
	woods: [{ x: [-700, 700], z: [-780, -900], n: 500 }],
	trees: { scale: [1, 1.7], deadShare: 0.12 },
	/** Tufts of dry grass round the vehicle: how many, how far, their height (m) and colours from root to tip. */
	grass: {
		tufts: 16000,
		radius: 75,
		height: [0.35, 0.8] as const,
		root: '#4a4426',
		tips: ['#b89a58', '#a88a4a', '#c2a868', '#8e8a4c'],
		sway: 0.12, // m the tips move in the wind
	},
	/** The mountains: ridges at these distances, their highest peaks, and colours at the top (the foot is the haze). */
	mountains: [
		{ distance: 1700, height: 55, color: '#4a3446', seed: 3 },
		{ distance: 2400, height: 100, color: '#6e4a5c', seed: 7 },
		{ distance: 3200, height: 160, color: '#9a6e74', seed: 11 },
	],
	/** The sunset. */
	sky: {
		zenith: '#27305a',
		middle: '#8a5d76',
		horizon: '#f0a06a',
		haze: '#c98466', // the fog over the far field, and the mountains' feet
		sun: '#fff0c4',
		glow: '#ffb46a',
		/** Where the sun stands: its bearing off the camera's view (+ right) and its height over the horizon. */
		bearing: 0.42,
		elevation: 0.07,
		clouds: '#55374a', // the undersides of the clouds; their sunlit edges take the glow
	},
	fog: { near: 120, far: 1700 },
	light: {
		sun: '#ffa765',
		sunPower: 2.6,
		sky: '#7d86b8',
		ground: '#5c4030',
		fill: 1.7,
		/** A soft light from the camera's side, so the vehicle's front is not lost in its own shadow. */
		front: '#c9b8c8',
		frontPower: 1.3,
		fire: '#ff7a2a',
		firePower: 60, // a burning wreck's light
		fireReach: 40,
		shadowMap: 2048,
		shadowHalf: 30, // m of the shadow round the vehicle
	},
	/** Fire and smoke: particles per second of each fire, and how the smoke goes up. */
	fire: { rate: 22, smokeRate: 3, smokeLife: 12, smokeRise: 2.2, smokeSize: 3, wind: [1.6, -0.4] as const },
	embers: { rate: 10 },
}
