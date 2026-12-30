/**
 * A vehicle's own career. Its experience is the battle score («Очки») of every battle fought on it; the experience
 * gives it levels, and every level after the first a point of tuning. A point moves one axis a step toward one of
 * its two ends: the end gains more than the other pays, so a tuned vehicle is the better one, and what it is better
 * at is the player's choice. Nothing here touches the damage, the penetration, the armour or the hit points, and no
 * axis shares a number with another.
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

/** What a step toward one end of an axis does: a share of each number it moves (0.08: +8 % a step). */
export type AxisEnd = Partial<Record<TunedStat, number>>

export const TUNING = {
	/** Levels of a vehicle; a level after the first gives a point (`levels − 1` points at the top). */
	levels: 10,
	/** Experience from level 1 to level 2 (a battle or two)… */
	first: 6000,
	/** …and each next level takes this much more than the one before it (99 000 to the top, some 20 battles). */
	grow: 1250,
	/** Steps an axis has toward either end: with five axes there are more steps than points. */
	steps: 3,
	/**
	 * The axes. A step toward an end gains what the end is named for and pays for it with the other end's number,
	 * but the gain is about twice the price: every step makes the vehicle better, and the choice is of what to make
	 * better. `plus` is the first end (lays quickly; steady on the move; loads fast; a high top speed; sees far),
	 * `minus` the other (lays finely; a quick turret; shells that damage more modules; a nimble vehicle with quick
	 * gears; hard to see).
	 *
	 * Two sizes of gain. How the vehicle handles (laying, steadiness on the move, the turns, the pull, the gears,
	 * concealment) gains 8 % a step, 24 % at the axis' end, and costs 4 % a step on the other end's number. What wins
	 * a battle by itself (the reload, the view range, the top speed) gains 6 % a step, 18 % at the end, and is paid
	 * for with 3 % a step where it is the price. The damage to modules, a matter of luck, moves by more.
	 */
	axes: {
		aiming: {
			plus: { aimTime: -0.08, dispersion: 0.04 },
			minus: { dispersion: -0.08, aimTime: 0.04 },
		},
		stability: {
			plus: { aimSpread: -0.08, turretTurn: -0.04 },
			minus: { turretTurn: 0.08, aimSpread: 0.04 },
		},
		loading: {
			plus: { reload: -0.06, crit: -0.05 },
			minus: { crit: 0.12, reload: 0.03 },
		},
		running: {
			plus: { speed: 0.06, accel: -0.04, hullTurn: -0.04, shift: 0.05 },
			minus: { accel: 0.08, hullTurn: 0.08, shift: -0.08, speed: -0.03 },
		},
		watch: {
			plus: { viewRange: 0.06, camo: -0.04 },
			minus: { camo: 0.08, viewRange: -0.03 },
		},
	} satisfies Record<AxisId, { plus: AxisEnd; minus: AxisEnd }>,
	/**
	 * The bots' vehicles are levelled around the player's own: each is within `botSpread` levels of it either way
	 * (never under 1 nor over `levels`), with its points laid on the axes at random (`botBuild`).
	 */
	botSpread: 2,
	/**
	 * A vehicle as built, before any tuning: × the numbers its config gives (`TANKS`). Its turret is a little slow,
	 * so the first steps of tuning are felt; the gears' own slowness is `DRIVE.gearbox.shift`.
	 */
	stock: { turretTurn: 0.9 },
}

/**
 * How a vehicle is opened. A line follows the vehicles' own descent where there is one (the T-70 from the T-60, the
 * Luchs from the Pz. II, the KV-2 and the KV-1S both from the KV-1, the IS-2 from the KV-1S). A base vehicle (not listed here) is open to everyone. One of a line opens when the
 * vehicle before it reaches `lineLevel`; a vehicle outside the lines opens with the player's rank, at that level of
 * the ladder (`RANKS`). Bots drive everything.
 */
export type Unlock = { after: string } | { rank: number }

export const UNLOCKS: { lineLevel: number; of: Record<string, Unlock> } = {
	/** Five to nine battles on the vehicle before (31 500). */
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
