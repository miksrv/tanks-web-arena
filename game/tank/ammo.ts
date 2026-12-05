import * as THREE from 'three'
import { AMMO, AMMO_IDS, AMMO_LOAD, RETURNS, type AmmoId, type TankDef } from '../config'
import { inZone, restocksAt, type CaptureZone } from '../match/capture'
import type { Tank } from './tank'

const { clamp } = THREE.MathUtils

/**
 * Rounds of each shell carried: the whole load from the reload (or the vehicle's own number), a share of APCR and of
 * the other common shell, the stock shell for the rest. Howitzers carry no APCR, rocket launchers and the rocket mortar HE only.
 */
export function ammoLoad(def: TankDef): Record<AmmoId, number> {
	const g = def.gun
	const total = g.rounds ?? Math.round(clamp(AMMO_LOAD.fireTime / g.reload, AMMO_LOAD.min, AMMO_LOAD.max))
	if (g.salvo || g.mortar) return { ap: 0, apcr: 0, he: total }
	const alt = Math.round(total * AMMO_LOAD.altShare)
	if (g.howitzer || g.derp) return { ap: alt, apcr: 0, he: total - alt }
	const apcr = Math.min(AMMO.apcr.count, Math.round(total * AMMO_LOAD.apcrShare))
	return { ap: total - apcr - alt, apcr, he: alt }
}

/** The vehicle's ammunition: the full load of each shell, what is left, and topping up at the base. */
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

	/** How far the next top-up is, 0..1 (0 when not at a base or full). */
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

	/** While `at` the base, every shell type gains a little each `resupplyStep`. Returns true while it adds rounds. */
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

/** Used consumables (repair kit, medkit, extinguisher) come back together after `kitTime` at the base. */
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

/** Where a tank is taking on shells: at its own base, or on a circle its side holds. */
export type Resupply = 'base' | 'point' | null

/** A circle `t` stands in that its side holds, with nobody taking it (a point, or the enemy base it took). */
function onHeldPoint(t: Tank, zones: readonly CaptureZone[]): boolean {
	return zones.some((z) => restocksAt(z, t.team) && inZone(z, t.pos.x, t.pos.z))
}

/**
 * Standing (or crawling) inside the own base circle tops up shells and consumables; a circle the side holds does
 * too, at `pointResupply` of the rate. `base` is null for a side with no base of its own (`restockBase`).
 * Returns where it is being topped up, null when it is not.
 */
export function resupply(
	t: Tank,
	dt: number,
	base: { x: number; z: number } | null,
	zones: readonly CaptureZone[],
): Resupply {
	const slow = t.alive && Math.abs(t.speed) <= AMMO_LOAD.resupplyMaxSpeed
	const atBase = slow && !!base && Math.hypot(t.pos.x - base.x, t.pos.z - base.z) < AMMO_LOAD.resupplyRadius
	const atPoint = slow && !atBase && onHeldPoint(t, zones)
	const shells = t.rack.topUp(dt * (atBase ? 1 : RETURNS.pointResupply), atBase || atPoint)
	const kits = restockKits(t, dt * (atBase ? 1 : RETURNS.pointResupply), atBase || atPoint)
	return kits || shells ? (atBase ? 'base' : 'point') : null
}

/** Every tank at its own base (or on a held circle) takes on shells; returns what the first one (the player) is doing. */
export function resupplyAll(
	tanks: Tank[],
	bases: readonly ({ x: number; z: number } | null)[],
	zones: readonly CaptureZone[],
	dt: number,
): Resupply {
	let first: Resupply = null
	for (let i = 0; i < tanks.length; i++) {
		const at = resupply(tanks[i], dt, bases[tanks[i].team], zones)
		if (i === 0) first = at
	}
	return first
}
