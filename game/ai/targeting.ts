import { inZone } from '../match/capture'
import { AMMO, BOT_AI, BOTS, COMBAT } from '../config'
import { HOWITZER } from '../combat/ballistics'
import { hullForward, penChance } from '../combat/armor'
import { Spotting } from '../match/spotting'
import type { Station } from '../match/stations'
import type { Tank, WorldRefs } from '../tank/tank'
import { gunHasLos } from './lineOfFire'
import type { Pt } from './types'

const fwdTmp = { x: 0, z: 0 }

const distXZ = (a: Tank, b: Tank) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)

/** How far a bot looks for targets: nearly the whole map for artillery, farther than a tank for a tank destroyer. */
export function reachOf(me: Tank): number {
	if (me.def.gun.howitzer) return HOWITZER.maxRange * BOT_AI.gunner.artyMaxReach
	return BOTS.engageRange * (me.def.role === 'td' ? BOTS.td.reach : 1)
}

/** Within the distances `me` fires at: artillery also has a minimum range. */
export function inReach(me: Tank, d: number): boolean {
	return d <= reachOf(me) && (!me.def.gun.howitzer || d >= BOT_AI.gunner.artyMinRange)
}

/**
 * Effective armour `me` would meet on `t`, from the target's facing relative to us; with `turret`, on its turret
 * alone (the only part showing of a hull-down tank), which faces where its gun points.
 */
export function facingArmor(me: Tank, t: Tank, turret = false): number {
	const dx = me.pos.x - t.pos.x
	const dz = me.pos.z - t.pos.z
	const l = Math.hypot(dx, dz) || 1
	// A casemate's box turns with the hull, not with the gun's traverse
	const f = turret && t.def.shape.turret ? t.turretForward(fwdTmp) : hullForward(t)
	const c = (dx * f.x + dz * f.z) / l // +1 = we are in front of it
	const a = t.def.armor
	const frontOrRear = c > 0.5 || c < -0.5
	const front = turret ? a.tFront : (a.front + a.tFront) / 2
	const nominal = c > 0.5 ? front : c < -0.5 ? (turret ? a.tRear : a.rear) : turret ? a.tSide : a.side
	const angle = Math.acos(Math.min(1, Math.abs(frontOrRear ? c : Math.sqrt(1 - c * c))))
	return nominal / Math.max(COMBAT.guessSlopeCos, Math.cos(angle))
}

/** Which side of `t` faces `me` (+1 right, −1 left), or 0 when we see its front or rear. */
export function trackSide(me: Tank, t: Tank): number {
	const dx = me.pos.x - t.pos.x
	const dz = me.pos.z - t.pos.z
	const l = Math.hypot(dx, dz) || 1
	if (Math.abs((dx * t.fx + dz * t.fz) / l) > BOT_AI.gunner.sideOn) return 0
	return dx * t.fz - dz * t.fx > 0 ? 1 : -1
}

/** The nearest enemy the team can see, or null. */
function nearestEnemy(w: WorldRefs, me: Tank, time: number): Tank | null {
	let best: Tank | null = null
	let bd = Infinity
	for (const o of w.tanks) {
		if (o.team === me.team || !o.alive || !Spotting.visibleTo(me.team, o, time)) continue
		const d = distXZ(me, o)
		if (d < bd) {
			bd = d
			best = o
		}
	}
	return best
}

/** Distance to the nearest enemy the team can see (∞ when none). */
export function nearestEnemyDist(w: WorldRefs, me: Tank, time: number): number {
	const o = nearestEnemy(w, me, time)
	return o ? distXZ(me, o) : Infinity
}

/** A teammate of `me` is within `r` of `o` (the splash would hit them). */
export function friendNear(w: WorldRefs, me: Tank, o: Tank, r: number): boolean {
	return w.tanks.some((f) => f !== me && f.alive && f.team === me.team && distXZ(f, o) < r)
}

/** m from where `me`'s shell lands a teammate must be for it to fire: its splash and a margin (`stationSplash`, `stationClear`). */
export const splashClear = (me: Tank) => (me.def.gun.splash ?? BOT_AI.core.stationSplash) + BOT_AI.core.stationClear

/** `o` is the one that last hit one of our teammates. */
function shootsAtFriends(w: WorldRefs, me: Tank, o: Tank): boolean {
	return w.tanks.some((f) => f !== me && f.alive && f.team === me.team && f.lastHitBy === o)
}

/**
 * Artillery priorities: a target that has stood still a while (camping, sniping, tracked) is worth far more than a
 * runner — the shell is seconds in the air; thin roofs take the blast.
 */
function artilleryFactor(o: Tank): number {
	const speed = Math.abs(o.speed)
	let k = o.tracked > 0 || o.stillTime > 3 ? 0.25 : speed < 1 ? 0.5 : speed > 4 ? 3 : 1.5
	if (o.def.armor.top <= 15) k *= 0.75
	if (o.def.role === 'spg' || o.def.role === 'td') k *= 0.85
	return k
}

/** Shared between target selection and the final trigger check. */
export function artilleryHold(w: WorldRefs, me: Tank, t: Tank) {
	if (Math.abs(t.speed) > BOT_AI.gunner.artyMaxMovingSpeed && t.tracked <= 0) return 'moving'
	return friendNear(w, me, t, splashClear(me)) ? 'friend-near' : null
}

/** Other enemies our side sees within `r` of `o`: a scout keeps away from a group. */
function crowdAround(w: WorldRefs, me: Tank, o: Tank, r: number): number {
	let n = 0
	for (const f of w.tanks) {
		if (f === o || !f.alive || f.team === me.team || !f.spottedBy[me.team]) continue
		if (distXZ(f, o) < r) n++
	}
	return n
}

/** `o` is in a circle its side is taking. */
const capturing = (w: WorldRefs, o: Tank) => w.zones.some((z) => z.capturing === o.team && inZone(z, o.pos.x, o.pos.z))

/** Lower is better: distance weighted by how much the target matters and how hurtable it is. */
function targetScore(w: WorldRefs, me: Tank, o: Tank, current: Tank | null, d: number, mates: number): number {
	const howitzer = !!me.def.gun.howitzer
	let score = d
	score *= 0.6 + 0.4 * o.hpFrac // finish the wounded
	if (o.hp <= me.def.gun.dmg * BOTS.oneShotMargin) score *= BOTS.oneShotScore // one more hit takes it off the field
	if (!howitzer) {
		// prefer what we can actually hurt
		const pen = me.def.gun.pen * (me.ammoCount.apcr > 0 ? AMMO.apcr.penMult : 1)
		const chance = penChance(pen, facingArmor(me, o))
		score *= 1.6 - chance
		// A machine gun can still immobilise a heavy from the flank. Avoid wasting belts on its glacis.
		if (me.def.aa && chance < BOT_AI.gunner.hopelessPenChance)
			score *= o.tracked <= 0 && trackSide(me, o) ? 0.85 : 2
	}
	if (o === me.lastHitBy) score *= 0.7 // the one shooting at us
	if (shootsAtFriends(w, me, o)) score *= me.def.role === 'heavy' ? 0.65 : 0.85 // heavies cover the team
	if (o.tracked > 0) score *= 0.8 // a sitting duck
	if (o.def.role === 'spg' && d < 220) score *= 0.7 // artillery within reach: kill it
	if (capturing(w, o)) score *= 0.45 // stop the capture
	score *= 1 - BOT_AI.team.focusFire * Math.min(2, mates) // fire is concentrated: one enemy down before the next
	if (me.def.role === 'light') {
		const light = BOT_AI.roles.light
		score *= 1 + light.crowdScore * crowdAround(w, me, o, light.passBy.crowd)
	}
	if (o === current) score *= 0.8
	if (o.isPlayer) score *= 0.95
	if (howitzer) score *= artilleryFactor(o)
	return score
}

/**
 * The best visible enemy within reach, or null; `focus` (the target the team was called onto) counts double;
 * `mates`: how many teammates have their gun on an enemy already (`TeamTactics.aimedAt`).
 */
export function pickTarget(
	w: WorldRefs,
	me: Tank,
	current: Tank | null,
	time: number,
	focus: Tank | null = null,
	mates: (o: Tank) => number = () => 0,
): Tank | null {
	let best: Tank | null = null
	let bs = Infinity
	let canFire = false
	for (const o of w.tanks) {
		if (o.team === me.team || !o.alive || !Spotting.visibleTo(me.team, o, time)) continue
		const d = distXZ(me, o)
		if (!inReach(me, d)) continue
		let score = targetScore(w, me, o, current, d, mates(o)) * (o === focus ? 0.45 : 1)
		// Prefer what we can actually shoot; the line of fire is the dearest to ask for, and only makes a target worse
		if (!me.def.gun.howitzer && score < bs && !gunHasLos(w, me, o)) score *= BOT_AI.gunner.hiddenScore
		// A howitzer tracks a moving or unsafe target only when no safe shot is available.
		const ready = !me.def.gun.howitzer || artilleryHold(w, me, o) === null
		if (ready !== canFire ? ready : score < bs) {
			canFire = ready
			bs = score
			best = o
		}
	}
	return best
}

/**
 * An enemy supply station for `me` to shell while no enemy tank is in sight (`enemyNear` is Infinity): working, in
 * reach, the nearest, with no teammate near enough for the splash. The gun must see it, or for artillery a teammate
 * must (an SPG does not shell what nobody can see). Not for a scout (it keeps hidden) nor with few shells left. Null
 * when there is none.
 */
function stationTarget(w: WorldRefs, me: Tank, enemyNear: number): Station | null {
	const st = w.stations
	if (!st || !stationWanted(w, me, enemyNear)) return null
	const spg = me.def.role === 'spg'
	const clear = splashClear(me)
	const friends = w.tanks.filter((f) => f !== me && f.alive && f.team === me.team)
	let best: Station | null = null
	let bd = Infinity
	for (const s of st.list) {
		if (!stationOpen(w, me, s)) continue
		const d = Math.hypot(s.x - me.pos.x, s.z - me.pos.z)
		if (d >= bd || !inReach(me, d)) continue
		if (friends.some((f) => Math.hypot(f.pos.x - s.x, f.pos.z - s.z) < clear)) continue
		if (spg ? !friends.some((f) => seesStation(w, f, s, f.viewRange)) : !seesStation(w, me, s, Infinity)) continue
		// A direct-fire gun does not shoot through a teammate
		if (!spg && friends.some((f) => f.nearSegment(me.pos.x, me.pos.z, s.x, s.z) && distXZ(me, f) < d)) continue
		bd = d
		best = s
	}
	return best
}

/** `me` would shell an enemy station now: no enemy tank in sight, not a scout, shells to spare (`stationTarget`). */
function stationWanted(w: WorldRefs, me: Tank, enemyNear: number): boolean {
	return !!w.stations && enemyNear === Infinity && me.def.role !== 'light' && me.ammoShare >= BOT_AI.core.stationAmmo
}

/** The station `s` is still one for `me` to shell: standing and working for the enemy. */
function stationOpen(w: WorldRefs, me: Tank, s: Station): boolean {
	const st = w.stations
	const owner = st ? st.owner(s) : -1
	return !!st && st.working(s) && owner !== me.team && owner !== -1
}

/** `t` sees the station at `s` within `range`: no crest or building in the way. */
function seesStation(w: WorldRefs, t: Tank, s: Pt, range: number): boolean {
	if (Math.hypot(s.x - t.pos.x, s.z - t.pos.z) > range) return false
	const eye = t.pos.y + t.view.hullTop + 1
	const y = w.terrain.height(s.x, s.z) + 1
	return (
		w.terrain.lineOfSight(t.pos.x, eye, t.pos.z, s.x, y, s.z) &&
		!w.buildings.blocksLos(t.pos.x, eye, t.pos.z, s.x, y, s.z)
	)
}

/** A bot's look for an enemy supply station to shell when no enemy is in sight. */
export class StationSearch {
	/** The enemy station being shelled and s until the next look for one. */
	private station: Station | null = null
	private stationCheck = 0

	/** A new round, or the bot back in the battle. */
	reset() {
		this.station = null
		this.stationCheck = 0
	}

	/** The enemy station to shell (`stationTarget`), looked for anew every `BOT_AI.core.stationRecheck` s. */
	find(w: WorldRefs, me: Tank, dt: number, enemyNear: number): Station | null {
		if (!stationWanted(w, me, enemyNear)) {
			this.station = null
			return null
		}
		this.stationCheck -= dt
		if (this.stationCheck <= 0) {
			this.stationCheck = BOT_AI.core.stationRecheck
			this.station = stationTarget(w, me, enemyNear)
		}
		if (this.station && !stationOpen(w, me, this.station)) this.station = null
		return this.station
	}
}
