// The look of the scenery: road ribbons, stones and tree crowns (the layout numbers are in worldgen.ts).

/** The roads as drawn: ribbons laid over the ground (`game/world/terrain/roadMesh.ts`). */
export const ROAD_LOOK = {
	half: 2.9, // m, half width of the roadway
	verge: 4.3, // m, half width with the verges
	step: 3, // m between the rows of a ribbon along the road
	across: 4, // quads across a ribbon: it bends with the ground under it
	taper: [0.15, 0.6, 0.85], // × the width over the last rows of a road that ends inside the map
	lift: 0.07, // m the verge lies above the ground; the roadway as much again above the verge
	colors: {
		spring: { road: '#b08e62', verge: '#8e7650' },
		summer: { road: '#c2a070', verge: '#9c8256' },
		autumn: { road: '#b89868', verge: '#94784e' },
		winter: { road: '#c9c2b6', verge: '#dcdad6' },
	},
}

/** The outline of a wood and of a settlement's ground (`game/world/terrain/patch.ts`): a lobed blot inside its circle. */
export const PATCH_SHAPE = {
	waves: [
		[2, 0.5],
		[3, 0.7],
		[5, 0.45],
		[8, 0.25],
	] as const, // [lobes round the patch, weight]
	gain: 1, // how far the waves' sum is stretched: more is deeper bays and longer capes
	squeeze: 0.7, // × the pull: how much narrower than long a patch may be
	wood: 0.46, // share of the radius the outline is pulled in by at most
	place: 0.3,
	yard: 0.26, // the ground of a base and of a neutral point
}

/** Stones (`game/world/props/rocks.ts`): the game has ten kinds, a map takes a few and one colour of stone. */
export const ROCKS = {
	kinds: 10, // stone kinds in the game (the shapes are in rocks.ts)
	perMap: [3, 4] as const, // of them on one map
	tones: ['#8c8b86', '#a0937c', '#74726f', '#a8a094', '#8a7f72'], // granite, sandstone, basalt, limestone, brown
	winterTone: 0.9, // × the stone's colour under a winter sky
	sunk: 0.3, // radii a stone goes into the ground
	faceTone: 0.09, // ± share: one face lighter or darker than the next
	tint: 0.07, // ± lightness: one stone against the next
	snowFacing: 0.45, // faces looking up more than this (the normal's y) carry snow in winter
	radius: [1.2, 3.4] as const, // m, a lone stone
	// Outcrops: a big stone with smaller ones against it
	outcropShare: 0.3, // of the stones placed away from the mountains
	outcropRadius: [3.4, 4.8] as const, // m, the big stone
	outcropStones: [3, 6] as const, // the smaller ones around it
	outcropStone: [1.1, 2.6] as const, // m, their radius
	outcropApart: 70, // m between two outcrops
	// Winter: ice floes on the river, the lakes and the sea
	floes: { count: 160, tries: 6000, radius: [1.4, 4.2] as const, depth: 0.5, above: 0.06, thick: 0.3 },
}

/** The look of the crowns (`game/world/props/species.ts`). */
export const CROWNS = {
	jitter: 0.16, // ± share: how far a corner of a lump of leaves is pulled in or out
	shade: 0.74, // tone of the darkest face of a crown (low and looking down); the top faces are 1
	snow: '#f2f5f9',
	snowCap: 0.66, // × a tier of needles: the cap of snow over its top in winter
	snowFacing: 0.55, // an untiered evergreen (cypress, stone pine): its faces looking up more than this carry the snow
	blossomShare: 0.1, // of the leafy trees of a spring map stand in blossom
	blossom: '#ffc4da',
	autumnMix: 0.4, // share of an autumn map's leafy trees coloured from the common reds and golds, not their species' own
	stretch: 0.14, // ± share: how much taller or squatter than its scale one tree is
}

/** How a ford is marked (`fords` in game/world/buildings/landmarks.ts). */
export const FORD = {
	edge: 10, // m from the ford's middle line along the river: the shallow way is this wide either side…
	fade: 6, // …its last m fading into the deep water
	shallowWater: 0.4, // share of the beach's sand colour in the light water over the ford…
	lighter: 0.08, // …lightened by this much…
	shallowOpacity: 0.55, // …and how much of it lies over the river's own water, in the middle of the way
	shallow: 1.1, // m: water shallower than this shows its light bed (`shallowBed`)
	shallowBed: 0.55, // share of the beach's sand colour in the bed of the shallowest water
}
