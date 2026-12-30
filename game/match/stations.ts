import { STATION } from '../config'
import type { Tank } from '../tank/tank'
import type { Terrain } from '../world/terrain'
import { depotSites, type Depot } from '../world/terrain/bases'
import type { CaptureZone } from './capture'

interface Pt {
	x: number
	z: number
}

/** One supply station (`STATION`). */
export interface Station {
	x: number
	z: number
	/** The circle it stands by; null for a breakthrough's attackers' start, which is always `team`'s. */
	zone: CaptureZone | null
	team: 0 | 1 | -1
	/** s until it stands again (0: it stands). */
	rebuild: number
	/** It has been put up: a base's from the start, a point's once the point is first taken. */
	up: boolean
}

/**
 * The supply stations of a battle: where they stand, whom they serve, their rebuilding, and how long
 * each tank has gone without damage (for the repair).
 */
export class Stations {
	readonly list: Station[] = []
	/** Per tank: the damage it had taken when last seen, and s it has stood still since that changed. */
	private readonly calm = new Map<Tank, { taken: number; s: number }>()
	/** An online battle: a snapshot has been laid on them already. */
	private synced = false
	/** A station was destroyed (the game shows it). */
	onDestroyed?: (s: Station) => void

	/**
	 * `front`: a breakthrough's attackers' start (no circle of the battle; the defenders' base as made is one of its
	 * sector points), else null. An assault's attack has one at its base. Each station stands on its circle's place, fixed with the map (`depotSites`, from the
	 * bases as made and the points, which nothing moves); a place holds one station at most, whatever asks.
	 */
	constructor(
		terrain: Terrain,
		zones: readonly CaptureZone[],
		front: { readonly start: Pt; readonly attacker: 0 | 1 } | null,
	) {
		const sites = depotSites(terrain.homes, terrain.neutrals, terrain.axis, terrain.mode)
		const used = new Set<Depot>()
		const put = (c: Pt, zone: CaptureZone | null, team: 0 | 1 | -1) => {
			const d = sites.find((p) => !used.has(p) && Math.hypot(p.at.x - c.x, p.at.z - c.z) < 1)
			if (!d) return
			used.add(d)
			this.list.push({ x: d.x, z: d.z, zone, team, rebuild: 0, up: zone ? zone.owner !== -1 : true })
		}
		for (const z of zones) put(z, z, z.home ?? -1)
		if (front) put(front.start, null, front.attacker)
		// An assault: the attack's base (no circle, no flag) has one too
		if (terrain.mode === 'assault') {
			const attacker = (1 - terrain.defender) as 0 | 1
			put(terrain.homes[attacker], null, attacker)
		}
	}

	/** The side a station works for now (−1: nobody's yet). */
	owner(s: Station): 0 | 1 | -1 {
		return s.zone ? s.zone.owner : s.team
	}

	/** Standing and working for somebody. */
	working(s: Station): boolean {
		return s.up && s.rebuild <= 0 && this.owner(s) !== -1
	}

	/** Put up the stations of points just taken, count down the rebuilding, and keep each tank's calm. */
	update(dt: number, tanks: readonly Tank[]) {
		for (const s of this.list) {
			if (!s.up && this.owner(s) !== -1) s.up = true
			if (s.rebuild <= 0) continue
			s.rebuild = Math.max(0, s.rebuild - dt)
		}
		// Calm: standing still (`STATION.repairSpeed`) without taking damage
		for (const t of tanks) {
			let c = this.calm.get(t)
			if (!c) this.calm.set(t, (c = { taken: t.damageTaken, s: 0 }))
			const still = t.alive && c.taken === t.damageTaken && Math.abs(t.speed) <= STATION.repairSpeed
			c.taken = t.damageTaken
			c.s = still ? c.s + dt : 0
		}
	}

	/** s `t` has stood still without taking damage. */
	calmOf(t: Tank): number {
		return this.calm.get(t)?.s ?? 0
	}

	/** The working station of `t`'s side within reach of it, or null. */
	serving(t: Tank): Station | null {
		for (const s of this.list) {
			if (!this.working(s) || this.owner(s) !== t.team) continue
			if (Math.hypot(t.pos.x - s.x, t.pos.z - s.z) < STATION.radius) return s
		}
		return null
	}

	/**
	 * The working station of `team` nearest to `at`, or null.
	 */
	nearest(team: 0 | 1, at: Pt): Station | null {
		let best: Station | null = null
		let bd = Infinity
		for (const s of this.list) {
			if (!this.working(s) || this.owner(s) !== team) continue
			const d = Math.hypot(at.x - s.x, at.z - s.z)
			if (d < bd) {
				bd = d
				best = s
			}
		}
		return best
	}

	/**
	 * A shell of `by`'s side struck it or burst beside it: it has no armour, so it is destroyed at once. Only the side
	 * it does not work for can destroy it.
	 */
	destroy(s: Station, by: Tank) {
		if (!this.working(s) || this.owner(s) === by.team) return
		s.rebuild = STATION.rebuild
		this.onDestroyed?.(s)
	}

	/**
	 * The first standing station on the segment a → b (its small box, `STATION.hitSize`): the parameter 0..1 along it and the
	 * station, or null. `ground` gives the height under a station. A shell of `team` passes its own side's stations
	 * (the depot is low and its gunners do not fire into it).
	 */
	raySegment(
		ax: number,
		ay: number,
		az: number,
		bx: number,
		by: number,
		bz: number,
		ground: (x: number, z: number) => number,
		team: 0 | 1,
	): { t: number; s: Station } | null {
		let best: { t: number; s: Station } | null = null
		const [w, h, d] = STATION.hitSize
		for (const s of this.list) {
			if (!this.working(s) || this.owner(s) === team) continue
			const y = ground(s.x, s.z)
			const t = slab(ax, ay, az, bx, by, bz, [s.x - w / 2, y, s.z - d / 2], [s.x + w / 2, y + h, s.z + d / 2])
			if (t >= 0 && (!best || t < best.t)) best = { t, s }
		}
		return best
	}

	/**
	 * An HE burst at (x, z): an artillery shell's (`STATION.spgReach`) destroys every station within its `splash`;
	 * any other's does nothing to them (only a direct hit, `raySegment`).
	 */
	blast(x: number, z: number, splash: number, by: Tank) {
		if (by.def.role !== 'spg') return
		for (const s of this.list) if (Math.hypot(s.x - x, s.z - z) < splash + STATION.spgReach) this.destroy(s, by)
	}

	/**
	 * An online battle: the server's numbers of every station (s of rebuilding left, put up). The first snapshot only
	 * sets them: a station already being rebuilt when the player joins was not destroyed just now.
	 */
	sync(snaps: readonly (readonly [number, boolean])[]) {
		snaps.forEach(([rebuild, up], i) => {
			const s = this.list.at(i)
			if (!s) return
			if (this.synced && s.rebuild <= 0 && rebuild > 0 && s.up) this.onDestroyed?.(s)
			s.rebuild = rebuild
			s.up = up
		})
		this.synced = true
	}
}

/** Where the segment a → b enters the box lo..hi (0..1), or −1. */
function slab(
	ax: number,
	ay: number,
	az: number,
	bx: number,
	by: number,
	bz: number,
	lo: readonly number[],
	hi: readonly number[],
): number {
	const a = [ax, ay, az]
	const dir = [bx - ax, by - ay, bz - az]
	let t0 = 0
	let t1 = 1
	for (let i = 0; i < 3; i++) {
		if (Math.abs(dir[i]) < 1e-9) {
			if (a[i] < lo[i] || a[i] > hi[i]) return -1
			continue
		}
		let ta = (lo[i] - a[i]) / dir[i]
		let tb = (hi[i] - a[i]) / dir[i]
		if (ta > tb) [ta, tb] = [tb, ta]
		t0 = Math.max(t0, ta)
		t1 = Math.min(t1, tb)
		if (t0 > t1) return -1
	}
	return t0
}
