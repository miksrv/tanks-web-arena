import type { Sent } from '@game/ai/comms'
import { AMMO, CREW_ROLES, type AmmoId } from '@game/config'
import type { CaptureZone } from '@game/match/capture'
import type { Match } from '@game/match/match'
import { scoreOf, scoreParts } from '@game/match/score'
import { F, type FrontSnap, type NetEvent, type OwnSnap, type SignalEvent, type TankSnap } from '@game/protocol'
import type { Tank } from '@game/tank/tank'
import type { Buildings, Structure } from '@game/world/buildings'
import type { Props, Tree } from '@game/world/props'

// How the battle's numbers are written into a snapshot: rounded, so a message stays short.

export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
/** The farthest an aim point may be from the map's middle, m: a real one is on the map or in the sky just over it. */
export const AIM_LIMIT = 1e5
export const r2 = (v: number) => Math.round(v * 100) / 100
export const r3 = (v: number) => Math.round(v * 1000) / 1000

/** The shell's id by its definition (a shot carries the definition). */
export const ammoId = (a: (typeof AMMO)[AmmoId]): AmmoId =>
	(Object.keys(AMMO) as AmmoId[]).find((id) => AMMO[id] === a) ?? 'ap'

/** A vehicle as every person who sees it gets it. */
export function tankSnap(t: Tank): TankSnap {
	const flags =
		(t.alive ? F.alive : 0) |
		(t.burning > 0 ? F.burning : 0) |
		(t.tracked > 0 ? F.tracked : 0) |
		(t.shield > 0 ? F.shield : 0) |
		(t.siege.want ? F.setUp : 0)
	return [
		r2(t.pos.x),
		r2(t.pos.z),
		r3(t.yaw),
		r3(t.turretYaw),
		r3(t.gunPitch),
		r2(t.speed),
		r3(t.yawRate),
		Math.round(t.hp),
		flags,
		t.kills,
		Math.round(t.damageDealt),
		Math.round(scoreOf(t)),
	]
}

/** A shell's id as a browser may send it: one of ours, and a string (an array of one would pass as a key). */
export const isAmmo = (id: unknown): id is AmmoId => typeof id === 'string' && Object.hasOwn(AMMO, id)

/** What only the vehicle's own person gets. `seen`: by the enemy now; `wait`: s to its return, −1 when not waiting. */
export function ownSnap(
	t: Tank,
	own: { seen: boolean; resupply: OwnSnap['resupply']; wait: number; ack: number },
): OwnSnap {
	return {
		reload: r2(t.reload),
		reloadFull: r2(t.reloadFull),
		bloom: r3(t.bloom),
		ammo: t.ammo,
		count: t.ammoCount,
		mods: [t.tracked, t.gunDamaged, t.engineDamaged, t.ringDamaged, t.rackDamaged, t.burning].map(
			r2,
		) as OwnSnap['mods'],
		crew: CREW_ROLES.map((r) => t.crew.wounded[r]) as OwnSnap['crew'],
		kits: [t.repairKit, t.crew.medkit, t.extinguisher],
		seen: own.seen,
		resupply: own.resupply,
		salvoLeft: t.salvoLeft,
		mag: t.magLeft,
		spots: t.spots,
		parts: scoreParts(t).map(Math.round),
		wait: r2(own.wait),
		ack: own.ack,
	}
}

/** The reserves left on each side and a breakthrough's sector (null in a mode without reserves). */
export function frontSnap(match: Match): FrontSnap | null {
	const { score, breakthrough } = match
	if (!score) return null
	const left = (v: number) => (Number.isFinite(v) ? r2(v) : null)
	return [
		left(score.reserves[0]),
		left(score.reserves[1]),
		breakthrough?.sector ?? 0,
		breakthrough?.taken ?? 0,
		breakthrough?.overtime ?? false,
	]
}

/** A team signal for its side's people, as it stands at the end of the step (the bots' answers counted). */
export function signalEvent(s: Sent, tanks: readonly Tank[], zones: readonly CaptureZone[], time: number): SignalEvent {
	const seats = (list: readonly Tank[]) => list.map((t) => tanks.indexOf(t)).filter((i) => i >= 0)
	return {
		e: 'signal',
		id: s.id,
		sig: s.sig,
		kind: s.kind,
		by: tanks.indexOf(s.by),
		say: s.say,
		on: s.on ? tanks.indexOf(s.on) : -1,
		at: s.at ? [r2(s.at.x), r2(s.at.z)] : null,
		zone: s.zone ? zones.indexOf(s.zone) : -1,
		life: r2(s.until - time),
		ans: seats(s.answered),
		re: s.replyTo?.id ?? -1,
		reAns: s.replyTo ? seats(s.replyTo.answered) : [],
		note: s.note,
	}
}

/** Every building and bridge hit so far, as one quiet `ruin` event (none: no event), for a player joining a battle. */
export function ruined(buildings: Buildings): NetEvent[] {
	const s = buildings.damaged()
	return s.length ? [{ e: 'ruin', s, quiet: true }] : []
}

/** A structure went down a state: into the step's `ruin` event (one per step, made with the first). */
export function structureState(events: NetEvent[], s: Structure) {
	const last = events.find((e) => e.e === 'ruin')
	if (last) last.s.push([s.id, s.state])
	else events.push({ e: 'ruin', s: [[s.id, s.state]] })
}

/** Every tree down so far, as one `trees` event (none: no event), for a player joining a battle already on. */
export function fallenTrees(props: Props): NetEvent[] {
	const fell = props.felled().map(([i, x, z]): [number, number, number] => [i, r2(x), r2(z)])
	return fell.length ? [{ e: 'trees', fell }] : []
}

/** A tree came down: into the step's `trees` event (one per step, made with the first). */
export function treeFell(events: NetEvent[], t: Tree) {
	const fell: [number, number, number] = [t.i, r2(t.dirX), r2(t.dirZ)]
	const last = events.find((e) => e.e === 'trees')
	if (last) last.fell.push(fell)
	else events.push({ e: 'trees', fell: [fell] })
}
