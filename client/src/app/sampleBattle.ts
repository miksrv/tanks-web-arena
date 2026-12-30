import { BOT_NAMES, NAME_YOU } from '@game/config'
import type { Medal } from '@game/match/medals'
import { biomeName, hitPartName, seasonName, weatherName } from '../i18n/names'
import type { ExchangeRow } from './battleReport'
import type { BattleSummary, TankerRow } from './battleSummary'
import { outcomeOf } from './messages'

/** The made-up battles `?debrief=` shows: a win with medals and new bests, a loss without medals, a draw. */
export type SampleBattle = 'win' | 'loss' | 'draw'

const RU = BOT_NAMES.ussr
const DE = BOT_NAMES.germany

/** A tanker of the sample: name, vehicle, side, score, kills, damage, alive. */
function tanker(
	name: string,
	vehicle: string,
	team: 0 | 1,
	score: number,
	kills: number,
	damage: number,
	alive = true,
): TankerRow {
	return {
		name,
		vehicle,
		team,
		score,
		kills,
		damage,
		alive,
		me: name === NAME_YOU,
		human: name === NAME_YOU,
		level: name === NAME_YOU ? 6 : 0,
		vehicleLevel: name === NAME_YOU ? 5 : 3 + (name.length % 5),
	}
}

function hits(
	name: string,
	vehicle: string,
	damage: number,
	hits: number,
	pens: number,
	kills = 0,
	crits = 0,
): ExchangeRow {
	return {
		name,
		vehicle,
		hits,
		pens,
		ricochets: hits - pens > 1 ? 1 : 0,
		blocked: Math.max(0, hits - pens - 1),
		damage,
		crits,
		kills,
		places: [
			[hitPartName('hull'), Math.max(1, pens - 1)],
			[hitPartName('turret'), pens > 1 ? 1 : 0],
		].filter(([, n]) => n) as [string, number][],
	}
}

/**
 * A battle that was never fought, to look at the summary's screen without playing one (`?debrief`, test hooks): all
 * its numbers are made up, nothing of it is kept.
 */
export function sampleBattle(kind: SampleBattle): BattleSummary {
	const win = kind === 'win'
	const { result, reason } = outcomeOf(kind === 'draw' ? -1 : win ? 0 : 1, kind === 'draw' ? 'time' : 'destroyed', 0)
	const medals: Medal[] = win
		? [
				{ id: 'warrior', count: 4 },
				{ id: 'mainCaliber', count: null },
				{ id: 'sniper', count: 2 },
			]
		: []
	const me = win ? tanker(NAME_YOU, 't34_85', 0, 1840, 4, 2650) : tanker(NAME_YOU, 't34_85', 0, 610, 1, 870, false)
	return {
		result,
		reason,
		mode: 'standard',
		map: `${biomeName('steppe')} · ${seasonName('autumn')} · ${weatherName('overcast')}`,
		vehicle: 't34_85',
		team: 0,
		online: false,
		left: false,
		score: win ? Math.round(me.score * 1.2) : me.score,
		parts: win
			? [
					{ key: 'damage', count: 2650, points: 795 },
					{ key: 'assist', count: 540, points: 81 },
					{ key: 'pens', count: 11, points: 220 },
					{ key: 'kills', count: 4, points: 600 },
					{ key: 'support', count: 3, points: 144 },
					{ key: 'win', count: 20, points: Math.round(me.score * 0.2) },
				]
			: [
					{ key: 'damage', count: 870, points: 261 },
					{ key: 'assist', count: 0, points: 0 },
					{ key: 'pens', count: 4, points: 80 },
					{ key: 'kills', count: 1, points: 150 },
					{ key: 'support', count: 2, points: 119 },
				],
		damage: me.damage,
		kills: me.kills,
		spots: win ? 5 : 2,
		assist: win ? 540 : 0,
		blocked: win ? 720 : 180,
		taken: win ? 640 : 1150,
		shots: win ? 16 : 9,
		hits: win ? 13 : 6,
		medals,
		career: win ? [{ id: 'hunter', count: 100 }] : [],
		before: {
			battles: 12,
			wins: 7,
			draws: 1,
			kills: 20,
			damage: 18000,
			taken: 9000,
			assist: 3000,
			blocked: 4000,
			spots: 30,
			shots: 150,
			hits: 110,
			pens: 90,
			score: 11000,
			support: 900,
			bestDamage: 2100,
			bestKills: 3,
			bestScore: 1500,
			medals: {},
			lastPlayed: 0,
		},
		xpBefore: 59200,
		tankers: [
			me,
			tanker(RU[0], 'kv1', 0, 1320, 2, 1900, win),
			tanker(RU[1], 'su85', 0, 980, 1, 1450),
			tanker(RU[2], 't34_76', 0, 720, 1, 1020, false),
			tanker(RU[3], 'su76', 0, 410, 0, 640, win),
			tanker(RU[4], 't70', 0, 260, 0, 210, false),
			tanker(RU[5], 'su122', 0, 190, 0, 350, false),
			tanker(DE[0], 'tiger', 1, win ? 1100 : 2010, win ? 1 : 3, win ? 1700 : 2900, !win),
			tanker(DE[1], 'panther', 1, win ? 860 : 1560, win ? 1 : 2, win ? 1320 : 2200, false),
			tanker(DE[2], 'pz4h', 1, 640, 1, 950, false),
			tanker(DE[3], 'stug3', 1, 420, 0, 600, !win),
			tanker(DE[4], 'marder3', 1, 300, 0, 420, false),
			tanker(DE[5], 'pz2f', 1, 120, 0, 90, false),
			tanker(DE[6], 'wespe', 1, 80, 0, 160, false),
		].sort((a, b) => b.score - a.score),
		dealt: win
			? [
					hits(DE[0], 'tiger', 980, 5, 3, 1, 2),
					hits(DE[2], 'pz4h', 760, 4, 4, 1, 1),
					hits(DE[4], 'marder3', 520, 2, 2, 1),
					hits(DE[5], 'pz2f', 390, 2, 2, 1),
				]
			: [hits(DE[2], 'pz4h', 600, 4, 3, 1, 1), hits(DE[3], 'stug3', 270, 2, 1)],
		received: win
			? [hits(DE[1], 'panther', 410, 3, 2), hits(DE[3], 'stug3', 230, 2, 1)]
			: [hits(DE[0], 'tiger', 780, 4, 3, 1, 1), hits(DE[1], 'panther', 370, 2, 2)],
	}
}
