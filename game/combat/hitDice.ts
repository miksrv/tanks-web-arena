import { COMBAT, CREW, HE_FRAG, ZONES, type CrewRole, type FragKind } from '../config'
import type { Tank } from '../tank/tank'
import { skirted, trackGuard, type HitResult } from './armor'
import type { Shell } from './shells'

// What a shell's hit adds up to beyond its damage: the battle's stats, and the dice of HE fragments.

/** The shooter's and the target's battle stats for a direct hit of `s`. */
export function tallyHit(s: Shell, target: Tank, hit: HitResult) {
	const by = s.owner.stats
	const enemy = s.owner.team !== target.team
	if (enemy && hit.penetrated) {
		by.pens++
		if (Math.hypot(target.pos.x - s.owner.pos.x, target.pos.z - s.owner.pos.z) >= COMBAT.longShot) by.longPens++
		if (hit.fire && target.burning <= 0) by.fires++
	}
	if (enemy && (hit.penetrated || hit.frag) && (hit.crew || hit.ammoRack || hit.gunHit || hit.engine || hit.ring))
		by.crits++
	if (enemy && hit.tracked && target.tracked <= 0) by.tracks++
	// Stopped by armour (not a shell that only knocked the track or struck the barrel)
	const plate = hit.part !== 'tracks' && hit.part !== 'gun'
	if (enemy && !hit.penetrated && plate && hit.damage < s.spec.dmg) {
		target.stats.blocked += s.spec.dmg - hit.damage
		target.stats.blockedHits++
	}
}

/**
 * Dice for HE fragments on `t` at `k` (1 at the centre of the blast) of their full chances: a track that is whole, a
 * turret ring not jammed yet, one man and maybe another one beside him (open-topped vehicles take far more, those
 * with Schürzen less, and their tracks less often too).
 */
export function rollFragments(t: Tank, f: (typeof HE_FRAG.kinds)[FragKind], k: number, trackK: number) {
	const guard = skirted(t) ? ZONES.screenGuard : 1
	const tracked = t.tracked <= 0 && Math.random() < f.track * k * trackK * trackGuard(t)
	const ring = t.def.shape.turret && t.ringDamaged <= 0 && Math.random() < f.ring * k * guard
	const open = (t.def.shape.openTop ? CREW.openTopSplash : 1) * guard
	const crew: CrewRole[] = []
	if (Math.random() < Math.min(HE_FRAG.maxCrew, f.crew * k * open)) {
		const seats = t.crew.seats
		const first = seats[Math.floor(Math.random() * seats.length)]
		crew.push(first)
		const rest = seats.filter((r) => r !== first)
		if (rest.length && Math.random() < Math.min(HE_FRAG.maxCrew, f.crew2 * k * open))
			crew.push(rest[Math.floor(Math.random() * rest.length)])
	}
	return { tracked, ring, crew }
}
