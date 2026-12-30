import type { Nation, Role } from './types'

/**
 * Every mode but the skirmish has reserves that run down and tanks that come back (`RESERVES`, `RETURNS`).
 * Skirmish: no bases, no returns, the last side standing wins; standard («Рубеж», Line): a base each that cannot be
 * taken; encounter: no bases, one point in the middle; assault: one side defends its base; frontline: five points to
 * hold (both bases and three in the middle); breakthrough: one side takes the sectors between the bases one after
 * another, the other holds them.
 */
export type BattleMode = 'skirmish' | 'standard' | 'encounter' | 'assault' | 'frontline' | 'breakthrough'
/** Modes whose circles lie in the open middle of the map: no river runs there. */
export const NO_RIVER_MODES: readonly BattleMode[] = ['encounter', 'assault', 'frontline', 'breakthrough']
/** Modes played only in the browser, never on the ranked server (a mode without returns: nobody waits out a battle there). */
export const OFFLINE_MODES: readonly BattleMode[] = ['skirmish']

export const MATCH = {
	teamSize: 7,
	roundTime: 360, // s
	countdown: 9, // s before tanks may move (the camera flies in over the field meanwhile: `CAMERA.intro`)
	resultTime: 8, // s showing the result over the field before the battle's summary
	resultCountdown: 5, // s of it counted down on screen, the last (after the outcome and why have come in)
	wreckView: 4, // s the camera stays on the player's own wreck before it goes to a teammate
	composition: { light: 1, medium: 2, heavy: 2, td: 1, spg: 1 } as Record<Role, number>,
	ratingSpread: 1.5, // bots' vehicles are rated within this of the player's (the nearest when none is)
	ratingTolerance: 0.5, // team rating sums may differ by this much
	// A breakthrough is a prototype and a skirmish has no returns: each is played only when picked in the garage
	// (or by `?mode=`)
	modeOdds: { skirmish: 0, standard: 0.3, encounter: 0.25, assault: 0.2, frontline: 0.25, breakthrough: 0 } as Record<
		BattleMode,
		number
	>,
	/** Spawn formation at a base: rows of `cols` tanks facing the map's corner farthest from the base, artillery in the back row. */
	spawn: { cols: 4, colGap: 11, rowGap: 12 }, // m
	departRow: 3.5, // s each row waits for the one ahead before leaving the base…
	departJitter: 2, // …plus up to this much, at random
	balancePasses: 20, // attempts at swapping vehicles to bring the team rating sums within the tolerance
	autostartDelayMs: 500, // ms before `?autostart` presses the battle button
	debugLogMs: 5000, // ms between two lines of the `?debug` log
}

/**
 * Names the client puts into words (an account's name never has a '#'): the player of an offline battle, an online
 * guest by number, a bot with no call sign left.
 */
export const NAME_YOU = '#you'
export const NAME_BOT = '#bot'
export const guestName = (n: number) => `#${n}`

/** Bot names per nation (the roster is shuffled every round): their own, not translated. */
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

/** Battle medals: what each asks (`game/match/medals.ts` gives them). */
export const MEDALS = {
	// What each medal asks of one battle (a mode with returns asks `returnsScale` times as much)
	kolobanov: 3, // enemies still standing when the player was the side's last vehicle, and won
	warrior: 3, // enemies knocked out
	mainCaliber: 1000, // damage, and the most in the battle
	sniper: 4, // penetrations from COMBAT.longShot metres or more
	scout: 4, // enemies spotted
	support: 800, // damage allies dealt to enemies the player was spotting
	steelWall: 1200, // damage the armour stopped…
	steelWallHits: 6, // …in this many hits at least
	invader: 50, // capture points in a battle won by the capture itself (an Assault's one point): half of it, so two may share it
	defender: 40, // capture points knocked off the enemy's capture
	critMaster: 4, // module and crew criticals
	shoulder: 3, // enemies this tank damaged that someone else knocked out
	returnsScale: 2, // × every count: kills, damage, spots, blocked… (tanks come back, and so do the targets)
	returnsCapture: 200, // capture points for «Захватчик» (Invader) in the other modes: two circles taken, alone or with others
}

/**
 * The medals of a career («Охотник» (Hunter) and the rest, `careerMedals` in `game/match/medals.ts`): each is given
 * again every time the total of all the player's battles grows by this much.
 */
export const CAREER_MEDALS = {
	hunter: 100, // enemies knocked out
	victor: 20, // battles won
	veteran: 50, // battles fought
	devastator: 100_000, // damage dealt
	ironclad: 20_000, // damage the armour stopped
	marksman: 500, // penetrations
}

/** Team signals: the Q ring menu of the players, and the bots' own calls (`game/ai/comms.ts`). */
export const SIGNALS = {
	cooldown: 2, // s between two signals of one sender
	focusTime: 25, // s the team prefers the called-out target
	artyCalls: 3, // calls to the artillery a side keeps at once (beyond that the oldest goes)
	artyNear: 40, // m: a mark on the ground draws the artillery onto the enemy nearest it within this
	orderHold: 40, // s bots sent by a signal stay where they were sent
	replyWindow: 10, // s: «Так точно!» (Affirmative) this soon after a teammate's request answers it
	/** s a mark stays over a tank or on the ground, by signal. */
	markTime: { attack: 8, arty: 25, help: 10, defend: 10, yes: 5, no: 5 },
	/** The bots' own calls. */
	bots: {
		cooldown: 25, // s between two calls of one bot
		helpCooldown: 40, // s after a bot's call for help before it calls again
		gap: 6, // s between two calls of the side's bots
		artyTracked: 10, // s: an enemy that will sit on a broken track this long (no repair kit left) is called to the artillery
		helpHp: 0.35, // share of hit points below which a bot under fire asks for help
		helpNear: 160, // m: the visible enemy must be this close for that
		helpCapture: 0.25, // share of the capture done before a lone capturer asks for help
		helpRange: 300, // m: only bots this close answer a bot's call for help
	},
}

/** The battle modes, in the order of the garage's cards. */
export const BATTLE_MODES: readonly BattleMode[] = [
	'skirmish',
	'standard',
	'encounter',
	'assault',
	'frontline',
	'breakthrough',
]

/** The modes with reserves of their own (a breakthrough has its own count, `BREAKTHROUGH`; a skirmish has none). */
export type ReservesMode = 'standard' | 'encounter' | 'assault' | 'frontline'

/**
 * Reserves: the bars by the clock. Each side starts with `reserves` (an assault's defence has none: it comes back to the end); a lost tank
 * costs its side `lossCost` × its rating / the battle's average rating (a heavy more than a light one), and the side holding fewer circles that change hands loses `bleed` a second for every
 * one of the difference. Reserves at zero loses the battle; on time, the side with more left wins (an assault's
 * defence wins on time anyway).
 */
export const RESERVES: Record<
	ReservesMode,
	{
		reserves: number
		lossCost: number
		bleed: number
		wave?: { attack: number; defence: number }
	}
> = {
	// No circle changes hands: only the losses count, so there are fewer
	standard: { reserves: 100, lossCost: 6, bleed: 0 },
	// The one point in the middle: holding it bleeds the enemy
	encounter: { reserves: 150, lossCost: 6, bleed: 0.4 },
	// Only the attack has reserves; the defence has the point (`ASSAULT`) and the clock. The attack's waves
	// come sooner (s between them, in place of `RETURNS.wave`), so a won fight leaves it a window on the point. The
	// attack starts and comes back at its base, at its end of the map
	assault: { reserves: 160, lossCost: 6, bleed: 0, wave: { attack: 20, defence: 50 } },
	frontline: { reserves: 300, lossCost: 6, bleed: 0.3 },
}

/**
 * Coming back, the same in every mode with returns. A side comes back at its base, at its start (in a mode where it
 * has no base: the far end of the map, which nothing blocks), and on the points it holds (`pointSpawn` modes). A base
 * or a point is closed while an enemy is inside its circle, and while the enemy's capture of it is past half (its flag
 * is down and the taker's is going up); an enemy close by but outside the circle closes nothing. A side with no
 * place open waits; a side with no tank in the battle and no place of its own at all has lost.
 */
export const RETURNS = {
	/**
	 * s between a side's waves: its knocked-out tanks come back together (`game/match/waves.ts`). The side's clock
	 * starts at its first loss and runs to the end of the battle. An assault has its own (`RESERVES.assault.wave`).
	 */
	wave: 40,
	shield: 4, // s a returned tank cannot be hurt (ends with its first shot)
	// Coming back on a point: the player picks one on the enlarged map while waiting, a bot picks for itself.
	// false: every tank comes back at its base
	respawnChoice: true,
	/**
	 * Modes where a side comes back on the points it holds, not only at its base. Not an encounter: the side holding
	 * its one point would come back on it while the other drives in from the far end, and the point could not be won back.
	 */
	pointSpawn: ['frontline'] as readonly BattleMode[],
	spawnRadius: 24, // m around the point's centre a tank comes back within
	// A bot: heavies and mediums come back on a place of ours the enemy is heading for (its tanks seen within
	// `threatRange` of it, or its capture begun) before anything else
	threatRange: 180, // m
	botSpawnForward: 0.75, // otherwise, chance a bot comes back on the open point nearest the fight (artillery and scouts: always the base)
	botSpawnGain: 0.8, // …when that point is at least this much nearer the fight than the base (× the base's distance)
}

/**
 * A supply station: a field depot by the flag of every circle that can be taken, a base's too (a breakthrough's
 * start bases also have one; a skirmish has none). The only place to restock shells and consumables and to be
 * repaired, for the side holding its circle. A base's works from the start, a point's from when it is first taken; it
 * stays standing when the circle changes hands and serves the new holder at once. The enemy can destroy it: it is
 * rebuilt on its own clock, whoever holds the circle, and gives nothing meanwhile.
 */
export const STATION = {
	rebuild: 120, // s from its destruction (any shell that strikes it or bursts beside it) until it stands again
	radius: 15, // m from it a tank of its side restocks and is repaired (unseen)
	maxSpeed: 2, // m/s: a tank no faster than this restocks
	repair: 0.012, // of a tank's full hit points a second…
	repairCalm: 5, // …once it has stood still this long without taking damage
	repairSpeed: 0.5, // m/s: «standing still» for the repair
	offset: { point: 6, base: 24 }, // m from the circle's centre: on a point's pad, at a base beside its formation
	size: [4.4, 2.2, 3.4] as const, // m: across, high, deep (as drawn)
	/**
	 * m: across, high, deep of what a shell must strike to destroy it (its fuel and shells in the middle): far smaller
	 * than the depot, so a shot past it or across it at a tank beyond rarely takes it down, only one aimed at it.
	 */
	hitSize: [1.2, 1.1, 1.2] as const,
	/**
	 * m: an artillery shell's burst (`role` 'spg') destroys it within its `splash` and this much more; the blast of any
	 * other HE shell does not (only a direct hit on `hitSize` does).
	 */
	spgReach: 2,
}

/**
 * «Линия фронта» (Frontline): both bases and three points across the middle are held or taken, any number of times.
 * A knocked-out tank comes back at its base or on a point its side holds.
 */
export const FRONTLINE = {
	spread: 270, // m from the middle point to each flank one, across the line between the bases
	spreadTight: 200, // …on a coast map (the beach begins further out) and on a pass (its saddles are there)
	captureRate: 4, // capture points per second per tank of superiority (see `CAPTURE`) at a middle point: alone, 25 s
	baseCaptureRate: 2.5, // …and at a base: alone, 40 s
}

/**
 * «Штурм» (Assault): the one point the defenders hold lies between the bases, `shift` m from the middle toward the
 * defenders' end of the map. The defenders start on it and come back `rear` m behind it, the attack from further
 * off. Nothing closes either side's place to come back at: an attacker in the circle does not stop the defence
 * coming back. Only the attack has reserves: the defence comes back to the end of the battle.
 */
export const ASSAULT = {
	radius: 65, // m, the point's circle: wide enough to hold the houses round it (`POINTS.ring`), to fight from behind them
	shift: 0, // m
	rear: 220, // m behind the point (toward their end of the map) the defenders come back at
	captureRate: 1.5, // points per second per tank of superiority (`CAPTURE.rate` for a base): alone 67 s, three or more 22 s
}

/** «Встречный бой» (Encounter): the point in the middle, taken and lost any number of times. */
export const ENCOUNTER = {
	radius: 65, // m, the point's circle: it holds the houses round it, as an assault's
	captureRate: 3, // capture points per second per tank of superiority (see `CAPTURE`): alone, 33 s
	/**
	 * A wood across the straight way from each start to the point, the two mirrored: the point is not in sight from
	 * afar, and the attackers come in round the wood. The centre lane bends round it.
	 */
	screen: {
		gap: 12, // m between the wood and the town's clearance (the town's radius + 20 m)
		r: [36, 46] as const, // m, the wood's radius
		detour: 26, // m beyond the wood's radius the lane passes it
	},
}

/**
 * «Прорыв» (Breakthrough), a prototype: the attackers' start in a corner of the map, and the three sector points: the
 * middle, a corner next to the start and the corner opposite it. The front runs into the middle, out to the corner
 * and along an edge of the map (the fourth corner is a place of the map with no circle). The attackers take the point of the active
 * sector; the front then moves on: the point becomes their base. The defenders start and come back behind the
 * sector's point (`rear`), which nothing closes; the attackers at their base of the sector, while no enemy stands
 * in its circle. Every tank the attackers lose costs them reserves. The
 * attackers win by taking the last sector, the defenders when the attackers' reserves or the time run out; a side
 * with no tank in the battle and its base closed has lost.
 */
export const BREAKTHROUGH = {
	radius: 65, // m, a sector point's circle: it holds the houses round it, as an assault's
	corner: 260, // m from the map's centre to a corner's base or point, along each axis
	cornerShift: 50, // m a base or a corner point may lie off its corner, at most half of it along each axis
	middleShift: 40, // m the middle point may lie off the map's centre, at most half of it along each axis
	noArchetypes: ['coast', 'pass'] as readonly string[], // a sea or a ridge would take a corner or the middle
	sectors: 3, // sector points to take: the middle, a corner next to the start, the defenders' corner
	roundTime: 360, // s on the clock at the start, and the most it ever shows
	sectorTime: 240, // s added to the clock for every sector taken, up to `roundTime` (the last one ends the battle)
	reserves: 220, // points the attackers start with
	lossCost: 6, // reserves a knocked-out attacker of the battle's average rating costs (× its rating / the average)
	sectorBonus: 40, // reserves the attackers get back for a sector taken
	// s between a side's waves (see `RETURNS.wave`): the attack's sooner, so a won fight leaves it a window to take the circle
	wave: { attack: 10, defence: 60 },
	captureRate: 3, // capture points per second per tank of superiority (see `CAPTURE`): alone 33 s, three or more 11 s
	finalPush: 60, // s before the end the bots stop fighting on the way and drive into the circle
	/**
	 * m behind the sector's point (toward the next one, or the defenders' rear in the last sector) the defenders come
	 * back at (they start on the first point itself): they drive to the point from there, and nothing closes the place (an attacker in the circle
	 * does not stop them coming back).
	 */
	rear: 200,
	overtimeGrace: 5, // s the overtime goes on with no attacker in the last circle (their capture standing) before it ends
}

/**
 * Base capture. Units: metres, capture points (100 = captured), seconds. A side's weight in a circle is the sum of its
 * tanks' ratings (`TankDef.rating`), so one heavy outweighs two light tanks; the heavier side's capture goes on. The
 * speed counts the difference in tanks of the battle's average rating: a lone tank rated as the battle's average
 * takes a circle at `rate`, a heavier one faster, a lighter one slower.
 */
export const CAPTURE = {
	radius: 30, // m, a base's circle (a point's is larger, `POINTS.radius`)
	points: 100,
	letters: 'ABCDE', // the circles of a battle, from the USSR's base to Germany's
	rate: 1.25, // points per second per tank of superiority: alone, a base takes 80 s
	maxTanks: 3, // a superiority above this many average tanks does not speed it up
	teamFlag: ['#d02a20', '#2a6fc4'] as const, // flag and ring colour of a circle by its holder: USSR, Germany
	neutralFlag: '#e8e2cc',
	poleHeight: 9, // m
	flag: [2.6, 1.6] as const, // m: width, height; the taker's flag rises up the pole with the capture
	stakes: 28, // stakes around a base circle
}
