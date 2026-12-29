/**
 * The main screen's scene (`client/src/hud/titleScene.ts`, built in `titleSceneBuild.ts`): an autumn evening after a
 * battle. The selected vehicle stands in the grass on a high hilltop by a supply depot and its nation's flag, seen
 * from the front and a little from above; behind it the hill falls to a valley with a river and a stone bridge, a
 * large village with a church, tall smoke over its burnt houses and over burnt-out enemy vehicles, woods, and
 * mountains far off under the sunset.
 * The camera does not move round it; only the fires, the smoke and the light live. The garage's hangar (`HANGAR`)
 * waits for the garage of a later release. Metres, radians, seconds.
 */
export const TITLE_SCENE = {
	seed: 1943, // the same field every time
	camera: {
		fov: 40, // deg
		/** The vehicle's heading off the camera: a three-quarter view of its front, the gun toward the left. */
		heading: -0.45,
		lift: 5.5, // m over the vehicle's foot: from above, over the edge of the hill to the valley
		targetY: 3, // m over its foot: what the camera looks at (over the vehicle: more of the valley and the sky)
		fitReach: 5.2, // m: the free area beside the panels holds this much round the vehicle
		fitHalfHeight: 2.4,
		span: 19, // m across the picture at the vehicle, at least
		maxDistance: 24,
		/** The camera breathes a little, as if held by hand: m and s. */
		sway: { amp: 0.05, period: 9 },
		far: 4000,
	},
	/**
	 * What the camera can see, so nothing is built out of it: it looks along −z from z ≤ `camera.maxDistance`. `near`:
	 * m of z the ground and the grass reach (a little behind the camera); `spread`: the grass's half-width per metre
	 * from the camera (a wide window with the vehicle off-centre included); `angle`: the mountains' half-arc, rad.
	 */
	seen: { near: 40, spread: 2, angle: 1.3 },
	/** The ground: a grid denser near the hill, `size` m across. */
	ground: {
		size: 1600,
		cells: 260,
		/**
		 * The hill the vehicle stands on: a flat top (an ellipse round x = 0, z = `z`, `rx` by `rz` m) `height` m over
		 * the valley, its edge just behind the vehicle, then a slope `slope` m long down to the valley.
		 */
		hill: { height: 22, z: 10, rx: 50, rz: 16, slope: 70, swell: 0.35, pad: 7 }, // pad: m round the vehicle kept level
		valley: 2.5, // m: the valley floor over the river's water
		rolling: { height: 1.2, scale: 90 }, // the valley's swell: m and m per wave
		/** The river across the valley: its line z = z + bend · sin(x / wave), half its width, its banks, depth. */
		river: { z: -168, bend: 8, wave: 130, half: 16, banks: 10, depth: 4.5 },
		water: { deep: '#4c4a6a', shore: '#7c6a82', glint: '#f4b488', path: 90 }, // the evening sky in the water, the sunset's path across it (m wide)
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
		[30, -128, 3],
		[-70, -122, 2.6],
		[84, -132, 3.2],
	] as const,
	/** Burnt-out enemy vehicles in the valley, on this side of the river: x, z, heading, burning, turret knocked off. */
	wrecks: [
		{ x: 36, z: -118, heading: 2.2, fire: true, blown: false },
		{ x: -34, z: -124, heading: -0.6, fire: true, blown: true },
	],
	/** The village beyond the river, in rows along its streets: its houses, x, z, heading, burnt down. */
	village: [
		[-128, -223, 0.1, false],
		[-96, -228, -0.15, false],
		[-40, -224, 0.3, true],
		[46, -229, 0.05, false],
		[80, -225, -0.2, false],
		[114, -226, 0.25, false],
		[148, -223, 0.2, false],
		[-142, -254, 0.1, false],
		[-110, -250, -0.15, false],
		[-82, -255, 0.3, false],
		[-42, -251, 0.05, false],
		[-22, -254, -0.2, false],
		[44, -252, 0.25, false],
		[68, -254, 0.2, false],
		[100, -250, 0.1, true],
		[132, -255, -0.15, false],
		[-124, -279, 0.3, false],
		[-90, -280, 0.05, false],
		[-40, -277, -0.2, false],
		[-6, -282, 0.25, false],
		[28, -278, 0.2, false],
		[62, -283, 0.1, false],
		[96, -279, -0.15, false],
		[130, -280, 0.3, false],
		[-100, -305, 0.05, false],
		[-44, -310, -0.2, false],
		[-10, -306, 0.25, false],
		[30, -311, 0.2, false],
		[70, -307, 0.1, false],
		[110, -308, -0.15, false],
	] as [number, number, number, boolean][],
	/** The izbas' colours, and the share of their windows lit from inside. */
	villageLook: {
		scale: 1.5, // the houses are drawn larger than life: a village to be seen from the hill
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
		/** The church: the game's wooden tent church (`woodChurch`), drawn larger like the houses. */
		church: {
			x: 10,
			z: -236,
			heading: 1.72, // side on to the hill, the porch to the west (left)
			scale: 1.7,
			trim: 'trimBlue' as const, // its window frames: one of `BUILDING_KIT.trims`
		},
	},
	/** Trees among the houses: how many, where. */
	villageTrees: { n: 170, x: [-175, 175] as const, z: [-212, -335] as const },
	/** A few trees on the far bank, between the water and the village: how many, where, how far (m) past the water's edge, the gap (m) left
	 *  in front of the church. */
	bankTrees: { n: 16, x: [-170, 170] as const, off: [5, 12] as const, church: 28 },
	/** The stone bridge over the river, on the street into the village: its width, its hump over the banks, its arches' half-widths. */
	bridge: {
		x: -62,
		width: 7,
		rise: 5.2,
		arches: [4.5, 5.5, 4.5] as const,
		pier: 2,
		stone: '#6a6258',
		parapet: '#7c7468',
	},
	/** The valley seen from above: fields in a patchwork (m a side, tints over the grass), a road to the village. */
	fields: { size: 70, tints: ['#6e5236', '#a08a4c', '#7c7a3c', '#8a6a3e', '#b09a5a'], share: 0.65, road: '#7a6448' },
	/** Groves on the valley floor: how many, where, how wide (m), trees a square metre. */
	groves: { n: 30, x: [-650, 650] as const, z: [-340, -800] as const, radius: [22, 70] as const, density: 0.007 },
	/** The supply station by the vehicle (the battle's depot) and the flag of the player's nation over it. */
	depot: { x: -6.5, z: -5.5, heading: 0.3 },
	flag: { x: -8, z: -9, heading: 0.3, pole: 9, cloth: [3.4, 2.2] as const, shine: 0.3 }, // heading: the cloth flies off the camera, toward the village; shine: the low sun through the cloth
	/** Woods: belts of trees between two corners, how many (the far edge of the valley). */
	woods: [{ x: [-700, 700], z: [-780, -900], n: 500 }],
	trees: { scale: [1, 1.7], deadShare: 0.12 },
	/** Tufts of dry grass round the vehicle: how many, how far, their height (m) and colours from root to tip. */
	grass: {
		tufts: 16000,
		radius: 75,
		height: [0.35, 0.8] as const,
		root: '#4a4426',
		tips: ['#c8a458', '#b8944a', '#d4b466', '#9a924c'],
		/**
		 * Broad patches over the field, as the battle's ground has (`GROUND_SHADE.hue`): `size` m across, the tips ×
		 * `dry` (paler, yellower) in some and × `lush` (thicker, olive) in others.
		 */
		patch: { size: 14, dry: [1.14, 1.05, 0.8] as const, lush: [0.8, 0.94, 0.84] as const },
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
		cover: 0.6, // how much of the sky the clouds take, 0 to 1
		clouds: '#55374a', // the undersides of the clouds; their sunlit edges take the glow
	},
	fog: { near: 120, far: 1700 },
	light: {
		sun: '#ffa765',
		sunPower: 3,
		sky: '#7d86b8',
		ground: '#5c4030',
		fill: 2,
		/** A soft light from the camera's side, so the vehicle's front is not lost in its own shadow. */
		front: '#c9b8c8',
		frontPower: 1.7,
		fire: '#ff7a2a',
		firePower: 60, // a burning wreck's light
		fireReach: 40,
		shadowMap: 2048,
		shadowHalf: 30, // m of the shadow round the vehicle
	},
	/** Fire and smoke: particles per second of each fire, and how the smoke goes up. */
	fire: {
		rate: 22,
		smokeRate: 4,
		smokeLife: 11,
		smokeRise: 2.6,
		smokeSize: 4,
		smokeAlpha: 0.6,
		wreckSmoke: 0.9, // a wreck's column against a house's: they burn close to the hill

		wind: [0.9, -0.3] as const,
	},
	embers: { rate: 10 },
}
