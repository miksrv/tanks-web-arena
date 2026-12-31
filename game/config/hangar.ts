import type { Nation } from './types'

/** Colours, light and props of one nation's hangar. */
export interface HangarLook {
	seed: number // where the crates and drums stand along the walls
	haze: string // the far end of the hall fades into this
	floor: string
	seam: string // joints of the floor slabs
	pad: string // the turntable
	wall: string
	dado: string // the painted lower band of the walls
	trim: string // the stripe over the dado
	steel: string // pillars, trusses, window bars
	roof: string
	gate: string
	glass: string // window panes: the dusk outside
	bulb: string
	lamp: string // colour of the lamps' light
	lampPower: number
	key: string // the lamp over the turntable
	keyPower: number
	sky: string // the fill light from above…
	ground: string // …and from the floor
	fill: number
	crates: string[]
	drums: string[]
	cloth: string // the banner
	emblem: string
	emblemRim: string | null
}

/** The tuning screen's hangar: a hall with a turntable in the middle, one for each nation (`client/src/hud/hangar.ts`). */
export const HANGAR = {
	half: 18, // m from the turntable to each wall
	height: 7.5, // m to the roof
	bay: 6, // m between the pillars, the trusses and the lamps
	dado: 1.7, // m
	pad: { radius: 5.6, height: 0.12, ring: [4.6, 4.95] as const, marks: 6.7 }, // m
	fogNear: 10, // m
	fogFar: 50,
	/** The lamp over the turntable, the one bright spot of the hall: where it hangs (m), its cone (rad) and how soft its edge is. */
	key: { x: -2.5, y: 6.9, z: 4, angle: 0.82, soft: 0.75 },
	shadowMap: 2048, // px
	maxScale: 1.5, // device pixels per CSS pixel at most: the hall is drawn all the time the garage is open
	camera: {
		fov: 48, // deg
		yaw: 0.72, // rad: a three-quarter view of the front, the gun toward the left of the screen
		pitch: 0.2, // rad down
		pitchRange: [0.05, 0.62] as const,
		targetY: 1.25, // m: the height the camera turns about
		span: 15, // m of the hall across the picture at the turntable, at least
		fitReach: 6.3, // m: the area beside the panels holds the whole turntable (one scale for every vehicle)
		fitHalfHeight: 2.3, // m
		maxDistance: 14.5, // m: the camera stays inside the hall
		zoom: [0.6, 1.15] as const, // × the fitted distance (the wheel)
		wheel: 0.0012, // zoom per wheel pixel
		drag: 0.006, // rad per mouse pixel
	},
	spinSpeed: 0.14, // rad/s: the turntable while the mouse is idle
	spinPause: 2.5, // s the turntable waits after a drag
	/** The small portraits of the vehicle row: lit as in battle, on a clear background. */
	portrait: { fov: 30, yaw: 0.75, pitch: 0.3, margin: 1.04, tall: 0.95 }, // tall: how much of the height counts in the fit
	looks: {
		ussr: {
			seed: 43,
			haze: '#0d0b09',
			floor: '#74726c',
			seam: '#4d4942',
			pad: '#55534f',
			wall: '#b9a98a',
			dado: '#7c3f30',
			trim: '#3a2a22',
			steel: '#4a3a2a',
			roof: '#2e261e',
			gate: '#4f5a3c',
			glass: '#27324a',
			bulb: '#ffd9a0',
			lamp: '#ffdcb4',
			lampPower: 130,
			key: '#fff0d6',
			keyPower: 3,
			sky: '#d8c8aa',
			ground: '#4a4036',
			fill: 0.22,
			crates: ['#5d6b3c', '#6f7a48', '#8a6f45', '#4c5a34'],
			drums: ['#3f5236', '#6b3a2c', '#4a4a44'],
			cloth: '#b3261e',
			emblem: '#e8c04a',
			emblemRim: null,
		},
		germany: {
			seed: 87,
			haze: '#090b0e',
			floor: '#666a70',
			seam: '#4c5056',
			pad: '#585c62',
			wall: '#9aa0a4',
			dado: '#5a6268',
			trim: '#2c3136',
			steel: '#363c44',
			roof: '#24282e',
			gate: '#4b5258',
			glass: '#22304a',
			bulb: '#e8f2ff',
			lamp: '#cfe2ff',
			lampPower: 120,
			key: '#f2f6ff',
			keyPower: 3,
			sky: '#c2d0de',
			ground: '#3c4248',
			fill: 0.22,
			crates: ['#59626a', '#6a7078', '#8a7c50', '#4a5258'],
			drums: ['#8a7c50', '#4a5258', '#3a4046'],
			cloth: '#4a5056',
			emblem: '#101214',
			emblemRim: '#e6e6e6',
		},
	} satisfies Record<Nation, HangarLook>,
}
