/**
 * A vehicle's own career. Its experience is the battle score («Очки») of every battle fought on it; the experience
 * gives it levels, and every level after the first a point of tuning. A point moves one axis a step toward one of
 * its two ends, and every step is a trade: what one end gains the other pays for. Nothing here touches the damage,
 * the penetration, the armour or the hit points, and no axis shares a number with another, so no build is simply
 * the stronger one.
 */
export const AXIS_IDS = ['aiming', 'stability', 'loading', 'running', 'watch'] as const
export type AxisId = (typeof AXIS_IDS)[number]

/** A vehicle's tuning: steps along each axis, −`steps` … `steps` (0: as built). An axis left out is at 0. */
export type Build = Partial<Record<AxisId, number>>

/** The numbers of a vehicle an axis moves (`tuned`, `game/tank/tuning.ts`). */
export type TunedStat =
	| 'aimTime'
	| 'dispersion'
	| 'aimSpread'
	| 'turretTurn'
	| 'reload'
	| 'crit'
	| 'speed'
	| 'accel'
	| 'hullTurn'
	| 'shift'
	| 'viewRange'
	| 'camo'

export const TUNING = {
	/** Levels of a vehicle; a level after the first gives a point (`levels − 1` points at the top). */
	levels: 10,
	/** Experience from level 1 to level 2 (a battle or two: a battle brings about 6000)… */
	first: 8000,
	/** …and each next level takes this much more than the one before it (216 000 to the top, about 36 battles). */
	grow: 4000,
	/** Steps an axis has toward either end: with five axes there are more steps than points. */
	steps: 3,
	/**
	 * What a step toward an axis' first end does, as a share of the number (0.04: +4 % a step); a step toward the
	 * other end does the opposite. The first end, by axis: lays quickly (the other: lays finely); steady on the move
	 * (a quick turret); loads fast (shells that damage more modules); a high top speed in long gears (a nimble
	 * vehicle with smooth short gears); sees far (hard to see).
	 *
	 * Two sizes of step. What wins a battle by itself (the reload, the view range, the top speed) moves by some 10 %
	 * at the axis' end, so no build carries a battle. How the vehicle handles (laying, steadiness on the move, the
	 * turns, the pull, concealment) moves by some 20 %, felt from the first step; the damage to modules, a matter of
	 * luck, by more, to stand against a quicker reload.
	 */
	axes: {
		aiming: { aimTime: -0.07, dispersion: 0.05 },
		stability: { aimSpread: -0.07, turretTurn: -0.07 },
		loading: { reload: -0.03, crit: -0.12 },
		running: { speed: 0.035, accel: -0.07, hullTurn: -0.07, shift: 0.25 },
		watch: { viewRange: 0.03, camo: -0.07 },
	} satisfies Record<AxisId, Partial<Record<TunedStat, number>>>,
}

/**
 * How a vehicle is opened. A line follows the vehicles' own descent where there is one (the T-70 from the T-60, the
 * Luchs from the Pz. II, the KV-2 and the KV-1S both from the KV-1, the IS-2 from the KV-1S). A base vehicle (not listed here) is open to everyone. One of a line opens when the
 * vehicle before it reaches `lineLevel`; a vehicle outside the lines opens with the player's rank, at that level of
 * the ladder (`RANKS`). Bots drive everything.
 */
export type Unlock = { after: string } | { rank: number }

export const UNLOCKS: { lineLevel: number; of: Record<string, Unlock> } = {
	/** Nine battles or so on the vehicle before (56 000). */
	lineLevel: 5,
	of: {
		// USSR
		t70: { after: 't60' },
		bt7: { after: 't70' },
		t34_85: { after: 't34_76' },
		kv2: { after: 'kv1' },
		kv1s: { after: 'kv1' },
		is2: { after: 'kv1s' },
		su85: { after: 'su57' },
		su100: { after: 'su85' },
		su152: { after: 'su85' },
		isu152: { after: 'su152' },
		su122: { after: 'su76' },
		valentine: { rank: 2 },
		t28: { rank: 3 },
		m17: { rank: 5 },
		sherman: { rank: 6 },
		bm13: { rank: 8 },
		// Germany (no heavy tank is a base vehicle: the Tiger is where the Pz. IV line forks)
		luchs: { after: 'pz2f' },
		pz38t: { after: 'luchs' },
		pz4g: { after: 'pz3j' },
		pz4h: { after: 'pz4g' },
		panther: { after: 'pz4h' },
		tiger: { after: 'pz4h' },
		stug3f: { after: 'marder3' },
		stug3: { after: 'stug3f' },
		nashorn: { after: 'stug3' },
		ferdinand: { after: 'nashorn' },
		hummel: { after: 'wespe' },
		stuh42: { rank: 3 },
		pz4j: { rank: 4 },
		wirbelwind: { rank: 5 },
		pzwerfer: { rank: 8 },
		kv1r: { rank: 10 },
		sturmtiger: { rank: 12 },
	},
}
