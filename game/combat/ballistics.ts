import { GRAVITY, HOWITZER, SIEGE, type GunDef } from '../config'

// The howitzer arc law lives in config; re-exported for the modules that import it with the solver.
export { HOWITZER }

/**
 * Elevation (rad) to hit a point `dist` metres away and `dy` metres higher with muzzle speed v.
 * Returns the low arc (direct fire) or the high arc (howitzers); null when out of reach.
 */
export function solveElevation(dist: number, dy: number, v: number, high = false): number | null {
	const g = GRAVITY
	const v2 = v * v
	const disc = v2 * v2 - g * (g * dist * dist + 2 * dy * v2)
	if (disc < 0) return null
	const root = Math.sqrt(disc)
	return Math.atan((v2 + (high ? root : -root)) / (g * dist))
}

export function flightTime(dist: number, elev: number, v: number): number {
	return dist / (v * Math.cos(elev))
}

/** Max horizontal reach on flat ground. */
export function maxRange(v: number): number {
	return (v * v) / GRAVITY
}

/**
 * Muzzle-speed factor that carries a shell fired at elevation `elev` to `to` metres instead of `from` (the same
 * height `dy` above the muzzle): v² = g·R² / (2·cos²e·(R·tan e − dy)). 1 when either range is out of reach.
 */
function rangeSpeedScale(elev: number, dy: number, from: number, to: number): number {
	const t = Math.tan(elev)
	const a = from * t - dy
	const b = to * t - dy
	if (a <= 0 || b <= 0 || to <= 0) return 1
	return (to / from) * Math.sqrt(a / b)
}
/**
 * Muzzle speed that carries a howitzer shell fired at elevation `elev` to `range` metres, `dy` above the muzzle:
 * v² = g·R² / (2·cos²e·(R·tan e − dy)). Null when no speed does (the barrel points below the target).
 */
export function speedForRange(elev: number, dy: number, range: number): number | null {
	const c = Math.cos(elev)
	const rise = range * Math.tan(elev) - dy
	if (rise <= 0 || c <= 1e-3) return null
	return Math.sqrt((HOWITZER.gravity * range * range) / (2 * c * c * rise))
}

/**
 * Muzzle speed of a howitzer shell fired at elevation `elev` (`dy` below the aim point) that is meant for `range` m
 * and sent to `to` m (the scatter along it). As a rule the charge of the solved arc, scaled to the range; but with
 * the barrel held at its stop below a steeper solution (`atStop`, short range) the speed is worked out for the
 * elevation it really has, or the shell would carry long. The artillery view draws its marks with the same speed.
 */
export function howitzerSpeed(
	atStop: boolean,
	elev: number,
	dy: number,
	range: number,
	gun: ArcGun,
	to = range,
): number {
	const solved = (howitzerSolve(range, dy, gun)?.speed ?? 100) * rangeSpeedScale(elev, dy, range, to)
	return atStop ? (speedForRange(elev, dy, to) ?? solved) : solved
}

export interface HowitzerSolution {
	elev: number
	speed: number
	time: number
	vx: number
	vy: number
}
/** What of a gun its arc depends on: how high it rises, and a siege mortar's slower shell. */
export type ArcGun = Pick<GunDef, 'elevMax' | 'siege'>

/**
 * The arc a howitzer shell flies to a point `dist` m away and `dy` above the muzzle: the time of flight by the law of
 * the distance (`HOWITZER`, longer for a siege mortar: `SIEGE.flight`); when that arc is steeper than the gun can rise
 * (`elevMax`), the flatter arc of a shell fired at its stop. Null beyond reach.
 */
export function howitzerSolve(dist: number, dy: number, gun: ArcGun): HowitzerSolution | null {
	if (dist > HOWITZER.maxRange) return null
	const elevMax = gun.elevMax
	const d = Math.max(5, dist)
	const T = (HOWITZER.minTime + d * HOWITZER.timePerMetre) * (gun.siege ? SIEGE.flight : 1)
	const vx = d / T
	const vy = (dy + 0.5 * HOWITZER.gravity * T * T) / T
	const elev = Math.atan2(vy, vx)
	const v = elev > elevMax ? speedForRange(elevMax, dy, d) : null
	if (v) {
		const fx = v * Math.cos(elevMax)
		return { elev: elevMax, speed: v, time: d / fx, vx: fx, vy: v * Math.sin(elevMax) }
	}
	return { elev, speed: Math.hypot(vx, vy), time: T, vx, vy }
}
