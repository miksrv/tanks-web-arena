// Destructible buildings and bridges (game/world/buildings/structures.ts). Every building and bridge has four
// states: 4 whole, 3 hit (the roof gone), 2 broken (the walls down to half), 1 destroyed (only the footing). Rules in
// docs/mechanics/world.md, "Destruction".

/** What a building is made of: it sets how much it takes to bring it down. */
export type Material = 'wood' | 'brick' | 'stone' | 'concrete'

export const DESTRUCTION = {
	/**
	 * Hit points of a building: k × (its volume, m³)^power by material, within min…max. A log house has about 400
	 * (three HE shells of a medium tank), a town house of four floors about 1600 (ten), a factory hall the most.
	 */
	hp: {
		power: 0.6,
		min: 200,
		max: 2500,
		k: { wood: 17, brick: 21, stone: 27, concrete: 72 } satisfies Record<Material, number>,
	},
	/** Hit points of a bridge by its style. */
	bridge: { wood: 1000, stone: 1600 },
	/**
	 * The share of a shell's damage a building takes from a direct hit, by the shell: armour-piercing goes through
	 * the walls, high explosive brings them down.
	 */
	ammo: { ap: 0.5, apcr: 0.35, he: 1 },
	/** Artillery (howitzers, rockets, a rocket mortar): × this on what its shells do to a building. */
	artillery: 1.5,
	/** HE splash: the share of the shell's damage the buildings within its blast take at its centre (none at its edge). */
	splash: 0.6,
	/**
	 * Where each state cuts the building, by its height above the ground (`share` of it, at least `min` m): what
	 * stands above the cut is gone, a wall across it is broken off in uneven steps up to `jag` of the rest above.
	 * State 1 keeps only what is lower than `footing` m (the footing, the bottom logs).
	 */
	cut: {
		3: { share: 0.62, min: 1.6 },
		2: { share: 0.38, min: 1.1 },
		footing: 0.6,
		jag: 0.35,
		over: 1.25, // the height is at most this × the mean height of its parts by volume (a stack is no part of it)
	},
	/** A solid box at least this wide and tall breaks as a hollow shell of walls this thick, not as a block. */
	shell: { width: 2.4, height: 1.2, wall: 0.45 },
	/**
	 * A town building (the town, the factory district) leaves a heap of rubble this high: it still stops shells and
	 * hides what is behind it, and nothing more brings it down.
	 */
	heap: 2.6,
	/** The share of the footprint the heap's collider covers, so its corners stay inside the mound drawn. */
	heapCore: 0.7,
	/** s the new look waits after the state changes: the dust cloud covers the moment the model changes. */
	swapDelay: 0.25,
}

/** The four states of a destructible structure. */
export type StructureState = 1 | 2 | 3 | 4
