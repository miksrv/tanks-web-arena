import type { Nation, Role } from './types'

/**
 * Standard: both bases can be captured; encounter: one neutral base in the middle; assault: one side defends;
 * frontline: five points to hold (both bases and three in the middle), reserves that run down, tanks come back;
 * breakthrough: one side takes the sectors between the bases one after another, the other holds them.
 */
export type BattleMode = 'standard' | 'encounter' | 'assault' | 'frontline' | 'breakthrough'
/** Modes whose circles lie in the open middle of the map: no river runs there. */
export const NO_RIVER_MODES: readonly BattleMode[] = ['encounter', 'frontline', 'breakthrough']

export const MATCH = {
	teamSize: 7,
	roundTime: 360, // s
	countdown: 4, // s before tanks may move
	resultTime: 11, // s showing the result before the next round
	wreckView: 4, // s the camera stays on the player's own wreck before it goes to a teammate
	composition: { light: 1, medium: 2, heavy: 2, td: 1, spg: 1 } as Record<Role, number>,
	ratingSpread: 1.5, // bots' vehicles are rated within this of the player's (the nearest when none is)
	ratingTolerance: 0.5, // team rating sums may differ by this much
	// A breakthrough is a prototype: it is played only when picked in the garage (or by `?mode=breakthrough`)
	modeOdds: { standard: 0.45, encounter: 0.2, assault: 0.15, frontline: 0.2, breakthrough: 0 } as Record<
		BattleMode,
		number
	>,
	/** Spawn formation at a base: rows of `cols` tanks facing the enemy, artillery in the back row. */
	spawn: { cols: 4, colGap: 11, rowGap: 12 }, // m
	departRow: 3.5, // s each row waits for the one ahead before leaving the base…
	departJitter: 2, // …plus up to this much, at random
	balancePasses: 20, // attempts at swapping vehicles to bring the team rating sums within the tolerance
	autostartDelayMs: 500, // ms before `?autostart` presses the battle button
	debugLogMs: 5000, // ms between two lines of the `?debug` log
}

/** Bot names per nation (the roster is shuffled every round). */
export const BOT_NAMES: Record<Nation, string[]> = {
	ussr: [
		'Лавриненко',
		'Колобанов',
		'Бурда',
		'Самохин',
		'Оськин',
		'Любушкин',
		'Фадин',
		'Коновалов',
		'Архипов',
		'Катуков',
		'Бочковский',
		'Зиновий',
	],
	germany: [
		'Wittmann',
		'Carius',
		'Knispel',
		'Bölter',
		'Kerscher',
		'Barkmann',
		'Staudegger',
		'Rondorf',
		'Bix',
		'Strippel',
		'Fehrmann',
		'Loewe',
	],
}

/** Battle medals in a frontline (the other thresholds are in `medals.ts`, scaled to a 7 × 7 battle without returns). */
export const MEDALS = {
	frontlineScale: 2, // × every count: kills, damage, spots, blocked… (tanks come back, and so do the targets)
	frontlineCapture: 150, // capture points for «Захватчик» (Invader): a point and a half taken alone
}

/** Team signals (T / G / B and the Q wheel). */
export const SIGNALS = {
	cooldown: 2, // s between two signals
	focusTime: 25, // s the team prefers the called-out target
	orderHold: 40, // s bots sent by a signal stay where they were sent
}

export const MODE_LABEL: Record<BattleMode, string> = {
	standard: 'стандартный бой',
	encounter: 'встречный бой',
	assault: 'штурм',
	frontline: 'линия фронта',
	breakthrough: 'прорыв',
}

/**
 * «Линия фронта» (Frontline): both bases and three points across the middle are held or taken, any number of times.
 * Each side has reserves: a lost tank costs some, and the side holding fewer points keeps losing them. A knocked-out
 * tank comes back at its base. Reserves at zero lose the battle; on time, the side with more left wins.
 */
export const FRONTLINE = {
	reserves: 300, // points each side starts with
	lossCost: 6, // reserves a knocked-out tank costs its side
	bleed: 0.3, // reserves per second, per point the enemy holds more than we do
	respawn: 15, // s from a tank's loss to its return at the base
	shield: 4, // s a returned tank cannot be hurt (ends with its first shot)
	// Coming back on a point: the player picks one on the enlarged map while waiting, a bot picks for itself.
	// false: every tank comes back at its base
	respawnChoice: true,
	spawnClear: 120, // m: a point is open to come back on while its side holds it, nobody is taking it and no enemy is this close
	spawnRadius: 24, // m around the point's centre a tank comes back within
	botSpawnForward: 0.75, // chance a bot comes back on the open point nearest the fight (artillery and scouts: always the base)
	botSpawnGain: 0.8, // …when that point is at least this much nearer the fight than the base (× the base's distance)
	spread: 270, // m from the middle point to each flank one, across the line between the bases
	spreadTight: 200, // …on a coast map (the beach begins further out) and on a pass (its saddles are there)
	captureRate: 4, // capture points per second per tank at a middle point: alone, 25 s
	baseCaptureRate: 2.5, // …and at a base: alone, 40 s
	pointResupply: 0.5, // × the base's rate: shells come on any circle a side holds and nobody is taking (no consumables)
}

/**
 * «Прорыв» (Breakthrough), a prototype: the sectors lie one behind another between the bases, each with a point in
 * its middle. The attackers take the point of the active sector; the front then moves on: the point becomes their
 * base, the defenders fall back to the next one, and the battle's square (the ground tanks may drive on, and what
 * the minimap shows) moves with it. Knocked-out tanks of both sides come back at their side's base of the sector;
 * every one the attackers lose costs them reserves. The attackers win by taking the last sector, the defenders when
 * the attackers' reserves or the time run out.
 */
export const BREAKTHROUGH = {
	sectors: 3, // points between the bases, evenly spaced on the line from one to the other
	worldHalf: 560, // m, half the side of the map: larger than in the other modes (1120 × 1120 m)
	cornerInset: 150, // m from the map's edges to a base (the bases stand in opposite corners)
	baseShift: 80, // m a base may lie off the diagonal, at most half of it to either side
	roundTime: 480, // s
	reserves: 150, // points the attackers start with
	lossCost: 6, // reserves a knocked-out attacker costs
	sectorBonus: 40, // reserves the attackers get back for a sector taken
	respawn: 12, // s from a tank's loss to its return
	captureRate: 3.5, // capture points per second per tank of superiority: alone, 29 s
	margin: 90, // m of ground the battle's square keeps beyond the farther base of the sector
	finalPush: 60, // s before the end the bots stop fighting on the way and drive into the circle
	border: { color: '#e8d48a', opacity: 0.5, width: 1.2, step: 5, lift: 0.2 }, // the square's edge on the ground, m
}

/** Base capture. Units: metres, capture points (100 = captured), seconds. */
export const CAPTURE = {
	radius: 30,
	points: 100,
	letters: 'ABCDE', // the circles of a battle, from the USSR's base to Germany's
	rate: 1.25, // points per second per tank in the circle: alone, a base takes 80 s
	maxTanks: 3, // more than this many capturers do not speed it up
	/** Neutral base: flat ground and the base biome around it. */
	flatRadius: 60,
	biomeRadius: 36,
	teamFlag: ['#d02a20', '#2a6fc4'] as const, // flag and ring colour of a circle by its holder: USSR, Germany
	neutralFlag: '#e8e2cc',
	poleHeight: 9, // m
	flag: [2.6, 1.6] as const, // m: width, height; the taker's colour rises up it with the capture
	stakes: 28, // stakes around a base circle
}
