import { AXIS_IDS, TUNING, UNLOCKS, type Build, type Unlock } from '../config/progress'

/** Where a vehicle stands in its own career. */
export interface VehicleStanding {
	/** 1 … `TUNING.levels`. */
	level: number
	/** Experience earned within this level, and what the level takes (0: the top). */
	into: number
	need: number
	/** Points of tuning it has (`level − 1`). */
	points: number
}

const needAt = (level: number) => TUNING.first + TUNING.grow * (level - 1)

/** The standing `xp` of experience (the vehicle's summed battle scores) gives it. */
export function vehicleStanding(xp: number): VehicleStanding {
	let level = 1
	let into = Math.max(0, Math.floor(xp))
	while (level < TUNING.levels && into >= needAt(level)) into -= needAt(level++)
	const top = level === TUNING.levels
	return { level, into: top ? 0 : into, need: top ? 0 : needAt(level), points: level - 1 }
}

/** The experience a vehicle has at the very start of `level`. */
export function xpAtLevel(level: number): number {
	let xp = 0
	for (let l = 1; l < Math.min(TUNING.levels, Math.floor(level)); l++) xp += needAt(l)
	return xp
}

/** Points a build has spent: a step either way costs one. */
export const spent = (b: Build) => AXIS_IDS.reduce((s, a) => s + Math.abs(b[a] ?? 0), 0)

/**
 * A build made safe to use with `points` to spend: whole steps within the axes' range, and no more of them than the
 * points allow (the axes are cut back in their order). Anything else stored (hand-edited, or from a vehicle that
 * had more points) is dropped.
 */
export function cleanBuild(raw: unknown, points: number): Build {
	const out: Build = {}
	let left = Math.max(0, points)
	const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
	for (const a of AXIS_IDS) {
		const v = from[a]
		if (typeof v !== 'number' || !Number.isFinite(v)) continue
		const step = Math.sign(v) * Math.min(TUNING.steps, left, Math.floor(Math.abs(v)))
		if (!step) continue
		out[a] = step
		left -= Math.abs(step)
	}
	return out
}

/** A level made safe to use: a whole one within the ladder (anything else: 1). */
export const cleanLevel = (raw: unknown): number =>
	typeof raw === 'number' && Number.isFinite(raw) ? Math.min(TUNING.levels, Math.max(1, Math.floor(raw))) : 1

/** A bot's vehicle beside a player's of `level`: a level within `TUNING.botSpread` of it, either way. */
export function botLevel(level: number): number {
	const spread = TUNING.botSpread
	return cleanLevel(cleanLevel(level) + Math.floor(Math.random() * (2 * spread + 1)) - spread)
}

/** A bot's build at `level`: every point it has, each a step on an axis picked at random (an axis keeps its side). */
export function botBuild(level: number): Build {
	const build: Build = {}
	for (let left = cleanLevel(level) - 1; left > 0; left--) {
		const open = AXIS_IDS.filter((a) => Math.abs(build[a] ?? 0) < TUNING.steps)
		const axis = open[Math.floor(Math.random() * open.length)]
		const at = build[axis] ?? 0
		build[axis] = at + (Math.sign(at) || (Math.random() < 0.5 ? 1 : -1))
	}
	return build
}

/** How a vehicle is opened; null for a base vehicle. */
export const unlockOf = (id: string): Unlock | null => UNLOCKS.of[id] ?? null

/**
 * Is the vehicle open to a player whose vehicles have `xpOf(id)` experience each and whose rank stands at
 * `rankLevel`? The vehicle before it in the line must be open itself and have its level, so a line never has a
 * closed vehicle between two open ones. Battles fought on the vehicle before the lines were drawn do not open it:
 * their experience waits on it until it is opened.
 */
export function isOpen(id: string, xpOf: (id: string) => number, rankLevel: number): boolean {
	const u = unlockOf(id)
	if (!u) return true
	if ('rank' in u) return rankLevel >= u.rank
	return isOpen(u.after, xpOf, rankLevel) && vehicleStanding(xpOf(u.after)).level >= UNLOCKS.lineLevel
}
