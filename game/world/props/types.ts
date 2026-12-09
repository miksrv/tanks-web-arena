import type { TreeSpecies } from '../../config'

export interface Tree {
	/** Its place in the map's trees (an online battle names a felled tree by it). */
	i: number
	x: number
	z: number
	/** Ground height at the trunk. */
	h: number
	/** Scale. */
	s: number
	species: TreeSpecies
	fallen: boolean
	/** 0..1 progress of the fall. */
	fallT: number
	dirX: number
	dirZ: number
	/** The `blocksSight` call that last weighed it (each tree counts once per line). */
	seen: number
	/**
	 * A telegraph pole, not a tree: the heading of its line (rad), across which its crossarm lies. It has no crown
	 * (its `species` is never looked at) and hides nothing; everything else is a tree's (`PROPS.poles`).
	 */
	pole?: number
}
/** A span of telegraph wire between two poles, named by their places in the map's trees. */
export type Wire = [from: number, to: number]
export interface Bush {
	x: number
	z: number
	r: number
}
export interface Rock {
	x: number
	z: number
	r: number
	kind: 'rock' | 'hedgehog' | 'tooth'
	/** Which of the map's stones a rock is (index into the game's stone kinds). */
	variant: number
}
export interface Hay {
	x: number
	z: number
	crushed: boolean
}
export interface Fence {
	x: number
	z: number
	rot: number
	down: boolean
}

/** Everything scattered over one map. */
export interface PropSet {
	trees: Tree[]
	bushes: Bush[]
	rocks: Rock[]
	hay: Hay[]
	fences: Fence[]
	wires: Wire[]
}
