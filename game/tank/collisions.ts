import { COLLISION, COMBAT } from '../config'
import type { Tank } from './tank'
import type { WorldRefs } from './types'

const push = { x: 0, z: 0, kept: 1 }

/** Buildings, props and other tanks against the hull: push-outs, slowdowns, crushed trees and rams. */
export function resolveCollisions(me: Tank, w: WorldRefs, dt: number) {
	collideWithWorld(me, w, dt)
	for (const o of w.tanks) if (o !== me) collideWithTank(me, o, dt)
}

/**
 * The same against the browser's own vehicle in an online battle, driven ahead of the server (`Tank.predict`): only
 * it moves and slows, nothing is damaged, the other vehicles stay where the server put them.
 */
export function resolvePredicted(me: Tank, w: WorldRefs, dt: number) {
	collideWithWorld(me, w, dt)
	for (const o of w.tanks) if (o !== me) collideWithTank(me, o, dt, true)
}

/** Where along the hull (share of its length from the centre) the world is probed: nose, centre, tail. */
const PROBES = [0.33, 0, -0.33] as const

/**
 * Three circles along the hull against buildings and props. The push-outs move the hull back out, which by itself
 * makes it slide along a wall; the speed is then damped by how head-on the contact is (cos² of the angle between the
 * heading and the wall normal), so a glancing touch keeps most of the speed and ramming a wall nearly stops the tank.
 */
function collideWithWorld(me: Tank, w: WorldRefs, dt: number) {
	const s = me.def.shape
	const r = s.hullW / 2 + COLLISION.hullPad
	let nx = 0
	let nz = 0
	// Up on a railway bridge the piers under the deck are not in the way
	const onDeck = w.terrain.railway?.deck(me.pos.x, me.pos.z, me.pos.y) ?? null
	const above = onDeck === null ? undefined : me.pos.y
	for (const k of PROBES) {
		const o = s.hullL * k
		const px = me.pos.x + me.fx * o
		const pz = me.pos.z + me.fz * o
		if (w.buildings.collideCircle(px, pz, r, push, above)) {
			me.pos.x += push.x
			me.pos.z += push.z
			nx += push.x
			nz += push.z
		}
		const slow = w.props.crush(px, pz, r, me.fx * me.speed, me.fz * me.speed, me.mass, push)
		me.speed *= push.kept // a tree went down
		if (push.x || push.z) {
			me.pos.x += push.x
			me.pos.z += push.z
			nx += push.x
			nz += push.z
		}
		if (slow < 1) me.speed *= 1 - (1 - slow) * Math.min(1, dt * COLLISION.crushRate)
	}
	dampIntoObstacle(me, nx, nz, dt)
}

/**
 * An online battle's vehicle in the browser: the server has moved it, and what it drives over (trees, haystacks,
 * fences) goes down here as it did there.
 */
export function crushUnder(me: Tank, w: WorldRefs) {
	const s = me.def.shape
	const r = s.hullW / 2 + COLLISION.hullPad
	for (const k of PROBES) {
		const o = s.hullL * k
		w.props.crush(me.pos.x + me.fx * o, me.pos.z + me.fz * o, r, me.fx * me.speed, me.fz * me.speed, me.mass, push)
	}
}

/** Bleed off the part of the speed that drives into the obstacle whose push-out is (nx, nz). */
function dampIntoObstacle(me: Tank, nx: number, nz: number, dt: number) {
	const l = Math.hypot(nx, nz)
	if (l < 1e-6) return
	// The push points away from the obstacle: moving into it means the velocity opposes the push
	const c = ((me.fx * nx + me.fz * nz) / l) * Math.sign(me.speed)
	if (c >= 0) return
	me.speed *= 1 - c * c * Math.min(1, COLLISION.wallDamping * dt)
}

/** The deepest contact of two hulls: its normal (from the first to the second) and how far they overlap. */
const contact = { nx: 0, nz: 0, pen: 0 }

/** Half the hull's width, and how far its end circles sit from its centre: they reach its nose and its tail. */
const hullCircles = (t: Tank) => {
	const r = t.def.shape.hullW / 2
	return { r, off: Math.max(0, t.def.shape.hullL / 2 - r) }
}

/**
 * Two hulls, each three circles along its length (nose, centre, tail), as against the world: the pair of circles
 * nearest each other gives the contact (`pen` below zero: the gap between hulls that do not touch).
 */
function nearestCircles(me: Tank, o: Tank) {
	const a = hullCircles(me)
	const b = hullCircles(o)
	const dx = o.pos.x - me.pos.x
	const dz = o.pos.z - me.pos.z
	const rr = a.r + b.r
	contact.pen = -Infinity
	for (let i = -1; i <= 1; i++) {
		const ax = me.fx * a.off * i
		const az = me.fz * a.off * i
		for (let j = -1; j <= 1; j++) {
			const cx = dx + o.fx * b.off * j - ax
			const cz = dz + o.fz * b.off * j - az
			const d = Math.hypot(cx, cz)
			if (rr - d <= contact.pen || d < 1e-4) continue
			contact.pen = rr - d
			contact.nx = cx / d
			contact.nz = cz / d
		}
	}
}

/** Do the two hulls touch (`contact` then holds where and how deep). */
function hullContact(me: Tank, o: Tank): boolean {
	// Too far for any pair of circles
	const reach = (me.def.shape.hullL + o.def.shape.hullL) / 2
	if ((o.pos.x - me.pos.x) ** 2 + (o.pos.z - me.pos.z) ** 2 > reach * reach) return false
	nearestCircles(me, o)
	return contact.pen > 0
}

/** The clear space between two hulls, m, as the collisions see them (below zero: they overlap). */
export function hullGap(a: Tank, b: Tank): number {
	nearestCircles(a, b)
	return -contact.pen
}

/** `passive`: only `me` is moved and slowed, and nobody is damaged (`resolvePredicted`). */
function collideWithTank(me: Tank, o: Tank, dt: number, passive = false) {
	if (!hullContact(me, o)) return
	const { nx, nz, pen } = contact
	// Separate by mass; a wreck does not move
	const wa = o.alive ? o.mass / (me.mass + o.mass) : 1
	const wb = o.alive ? me.mass / (me.mass + o.mass) : 0
	me.pos.x -= nx * pen * wa
	me.pos.z -= nz * pen * wa
	if (o.alive && !passive) {
		o.pos.x += nx * pen * wb
		o.pos.z += nz * pen * wb
	}
	const rel = me.speed * (me.fx * nx + me.fz * nz) - (o.alive ? o.speed * (o.fx * nx + o.fz * nz) : 0)
	if (rel > COLLISION.ramMinSpeed && me.alive && (me.uid < o.uid || !o.alive)) {
		// Ram: resolved once per pair (the other tank's update sees the same closing speed and would double it)
		const mine = me.speed * (me.fx * nx + me.fz * nz)
		me.speed *= COLLISION.ramSpeedKept
		if (o.alive && !passive) {
			// The rammer is the one that brought more of the closing speed: it deals double and takes the plain hit
			const rammer = mine >= rel - mine ? me : o
			const victim = rammer === me ? o : me
			o.speed *= COLLISION.ramSpeedKept
			// A bump into a friend slows both down but harms neither
			if (o.team === me.team) return
			rammer.stats.rams++
			const dmg = rel * COMBAT.ramDamageMult
			victim.damage(dmg * (rammer.mass / victim.mass) * COLLISION.rammerBonus, rammer)
			rammer.damage(dmg * (victim.mass / rammer.mass), victim)
		}
	} else if (rel > 0 && rel <= COLLISION.ramMinSpeed) {
		// Nudging: bleed a little speed and slide sideways around the other hull instead of grinding to a halt
		me.speed *= Math.pow(COLLISION.nudgeDrag, dt * 60)
		const side = me.fx * nz - me.fz * nx > 0 ? -1 : 1
		me.pos.x += me.fz * side * COLLISION.nudgeSlide * dt
		me.pos.z += -me.fx * side * COLLISION.nudgeSlide * dt
	}
}
