import { TANKS } from '@game/config'
import type { CareerTotals } from '@game/match/medals'

// The player's battle history as the game keeps and shows it: per vehicle, the totals of its battles (the API's
// `records`, `BattleModel::records`). Plain data: the garage, the statistics page and the API's calls read it;
// `app/records.ts` keeps it up to date.

/** The player's career totals on one vehicle. */
export interface TankRecord {
	battles: number
	wins: number
	draws: number
	kills: number
	damage: number
	/** Damage taken. */
	taken: number
	/** Damage allies did to enemies this vehicle was spotting. */
	assist: number
	/** Shell damage the armour stopped. */
	blocked: number
	spots: number
	shots: number
	hits: number
	pens: number
	/** Battle scores («Очки») and their support part («Помощь»), summed. */
	score: number
	support: number
	/** The best single battle. */
	bestDamage: number
	bestKills: number
	bestScore: number
	/** Medal id (`MedalId`; a record kept before the ids: its Russian name) → times awarded. */
	medals: Record<string, number>
	/** `Date.now()` of the last battle. */
	lastPlayed: number
}

/** Vehicle id → its record; a vehicle that has not fought has no entry. */
export type Records = Record<string, TankRecord>

/** The totals the medals of a career count (`careerMedals`), over these records. */
export function careerTotals(list: readonly TankRecord[]): CareerTotals {
	const sum = (key: keyof CareerTotals) => list.reduce((s, r) => s + r[key], 0)
	return {
		battles: sum('battles'),
		wins: sum('wins'),
		kills: sum('kills'),
		damage: sum('damage'),
		blocked: sum('blocked'),
		pens: sum('pens'),
	}
}

function fresh(): TankRecord {
	return {
		battles: 0,
		wins: 0,
		draws: 0,
		kills: 0,
		damage: 0,
		taken: 0,
		assist: 0,
		blocked: 0,
		spots: 0,
		shots: 0,
		hits: 0,
		pens: 0,
		score: 0,
		support: 0,
		bestDamage: 0,
		bestKills: 0,
		bestScore: 0,
		medals: {},
		lastPlayed: 0,
	}
}

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

/** A stored record made safe to use: every number present and sane (hand-edited or older data). */
function restore(raw: unknown): TankRecord | null {
	if (typeof raw !== 'object' || raw === null) return null
	const src = raw as Record<string, unknown>
	const rec = fresh()
	for (const key of Object.keys(rec) as (keyof TankRecord)[]) {
		if (key !== 'medals') rec[key] = count(src[key])
	}
	if (typeof src.medals === 'object' && src.medals !== null) {
		for (const [name, n] of Object.entries(src.medals)) if (count(n)) rec.medals[name] = count(n)
	}
	return rec.battles ? rec : null
}

/** Records as the API sent them, made safe to show. */
export function restoreAll(raw: Records): Records {
	const out: Records = {}
	for (const [id, r] of Object.entries(raw)) {
		const rec = id in TANKS ? restore(r) : null // a vehicle since removed from the game is dropped
		if (rec) out[id] = rec
	}
	return out
}
