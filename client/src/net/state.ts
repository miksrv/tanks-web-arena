import { F, V, type SeenTank, type Snapshot } from '@game/protocol'
import { setNetScore } from '@game/match/score'
import type { Match } from '@game/match/match'
import type { Tank } from '@game/tank/tank'

/**
 * A vehicle's numbers and flags from a snapshot. The player's own burning, tracks and siege set-up are the browser's
 * (its prediction and the X key answer at once; the ranked server refuses the siege mortar anyway).
 */
export function syncVehicle(t: Tank, s: SeenTank, player: Tank) {
	const flags = s[V.flags]
	t.hp = s[V.hp]
	t.kills = s[V.kills]
	t.damageDealt = s[V.damage]
	setNetScore(t, s[V.score])
	if (t.alive && !(flags & F.alive)) wreck(t, false)
	if (t !== player) {
		t.burning = flags & F.burning ? 1 : 0
		t.tracked = flags & F.tracked ? 1 : 0
		t.siege.want = !!(flags & F.setUp)
	}
	t.shield = flags & F.shield ? 1 : 0
}

/** The reserves, and a breakthrough's front: moved on to the sector the server fights over. */
export function syncFront(snap: Snapshot, match: Match, added: number) {
	const score = match.reserves ?? match.breakthrough
	if (!snap.front || !score) return
	const [a, b, sector, taken, overtime] = snap.front
	const front = match.breakthrough
	if (front) {
		const moved = front.sector < sector
		while (front.sector < sector) if (!front.advance(match.capture.zones)) break
		front.taken = taken
		if (moved) match.onSector?.(added)
		if (overtime && !front.overtime) {
			front.overtime = true
			match.onOvertime?.()
		}
	}
	score.reserves[0] = a ?? Infinity
	score.reserves[1] = b ?? Infinity
}

/** A hit that hurt: the vehicle's hit counter and its flash, as `Tank.damage` does in a local battle. */
export function hurt(t: Tank) {
	t.hits++
	t.view.hitFlash()
}

/** The vehicle is knocked out. `announce`: it has just happened (the blast, the log), not found so on joining. */
export function wreck(t: Tank, announce: boolean, by: Tank | null = null) {
	t.alive = false
	t.hp = 0
	t.deaths++
	t.burning = t.tracked = 0
	t.throttle = t.steer = 0
	t.speed = 0
	t.view.setWreck(true)
	if (t.detonated && announce) t.view.cookOff()
	else if (t.detonated) t.view.blowTurret()
	if (announce) t.onDestroyed?.(t, by)
}
