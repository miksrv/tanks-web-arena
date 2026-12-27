import * as THREE from 'three'
import { AMMO, AMMO_IDS, AMMO_LOAD, STATION, type AmmoId, type TankDef } from '../config'
import type { Stations } from '../match/stations'
import type { Tank } from './tank'

const { clamp } = THREE.MathUtils

/**
 * Rounds of each shell carried: the whole load from the reload (or the vehicle's own number), a share of APCR and of
 * the other common shell, the stock shell for the rest. Howitzers carry no APCR, rocket launchers and the rocket and
 * siege mortars HE only, a magazine gun only the stock shell its magazines are filled with.
 */
function ammoLoad(def: TankDef): Record<AmmoId, number> {
	const g = def.gun
	const total = g.rounds ?? Math.round(clamp(AMMO_LOAD.fireTime / g.reload, AMMO_LOAD.min, AMMO_LOAD.max))
	if (g.salvo || g.mortar || g.siege) return { ap: 0, apcr: 0, he: total }
	if (g.magazine) return { ap: total, apcr: 0, he: 0 }
	const alt = Math.round(total * AMMO_LOAD.altShare)
	if (g.howitzer || g.derp) return { ap: alt, apcr: 0, he: total - alt }
	const apcr = Math.min(AMMO.apcr.count, Math.round(total * AMMO_LOAD.apcrShare))
	return { ap: total - apcr - alt, apcr, he: alt }
}

/** The vehicle's ammunition: the full load of each shell, what is left, and topping up at a station. */
export class AmmoRack {
	readonly full: Record<AmmoId, number>
	count: Record<AmmoId, number>
	private timer = 0

	constructor(def: TankDef) {
		this.full = ammoLoad(def)
		this.count = { ...this.full }
	}

	/** Shells left of the whole load, 0..1. */
	get share() {
		let left = 0
		let full = 0
		for (const id of AMMO_IDS) {
			left += this.count[id]
			full += this.full[id]
		}
		return full ? left / full : 0
	}

	/** How far the next top-up is, 0..1 (0 when not at a station or full). */
	get progress() {
		return this.timer / AMMO_LOAD.resupplyStep
	}

	refill() {
		this.count = { ...this.full }
		this.timer = 0
	}

	/** `stock` if any are left, otherwise whichever type has the most rounds. */
	fallback(stock: AmmoId): AmmoId {
		if (this.count[stock] > 0) return stock
		return AMMO_IDS.reduce((a, b) => (this.count[b] > this.count[a] ? b : a))
	}

	/** While `at` a station, every shell type gains a little each `resupplyStep`. Returns true while it adds rounds. */
	topUp(dt: number, at: boolean): boolean {
		if (!at || this.share >= 1) {
			this.timer = 0
			return false
		}
		this.timer += dt
		if (this.timer < AMMO_LOAD.resupplyStep) return true
		this.timer -= AMMO_LOAD.resupplyStep
		for (const id of AMMO_IDS) {
			const full = this.full[id]
			this.count[id] = Math.min(full, this.count[id] + Math.max(1, Math.round(full * AMMO_LOAD.resupplyShare)))
		}
		return true
	}
}

/** Used consumables (repair kit, medkit, extinguisher) come back together after `kitTime` at a station. */
function restockKits(t: Tank, dt: number, at: boolean): boolean {
	const used = !t.repairKit || !t.extinguisher || !t.crew.medkit
	if (!at || !used) {
		t.kitTimer = 0
		return false
	}
	t.kitTimer += dt
	if (t.kitTimer < AMMO_LOAD.kitTime) return true
	t.repairKit = t.extinguisher = t.crew.medkit = true
	t.kitTimer = 0
	return false
}

/** What a tank is getting at a supply station: shells and consumables, and the repair as well; null: nothing. */
export type Resupply = 'supply' | 'repair' | null

/**
 * At a working supply station of its side (`STATION`), a tank no faster than `maxSpeed` tops up shells and
 * consumables; standing still without taking damage for `repairCalm` s it is also repaired, `repair` of its hit points
 * a second. Returns what it is getting, null when nothing (no station in reach, or nothing to give).
 */
export function resupply(t: Tank, dt: number, stations: Stations | null): Resupply {
	const at = !!stations && t.alive && Math.abs(t.speed) <= STATION.maxSpeed && !!stations.serving(t)
	const shells = t.rack.topUp(dt, at)
	const kits = restockKits(t, dt, at)
	const fix = at && t.hp < t.def.hp && Math.abs(t.speed) <= STATION.repairSpeed
	const repair = fix && stations.calmOf(t) >= STATION.repairCalm
	if (repair) t.hp = Math.min(t.def.hp, t.hp + t.def.hp * STATION.repair * dt)
	return repair ? 'repair' : shells || kits ? 'supply' : null
}

/** Every tank at a station of its side; returns what the first one (the player) is getting. */
export function resupplyAll(tanks: Tank[], stations: Stations | null, dt: number): Resupply {
	let first: Resupply = null
	for (let i = 0; i < tanks.length; i++) {
		const at = resupply(tanks[i], dt, stations)
		if (i === 0) first = at
	}
	return first
}
