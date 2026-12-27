import type { Tank, WorldRefs } from '@game/tank/tank'
import type { Match } from '@game/match/match'
import type { Shells } from '@game/combat/shells'
import type { BotBrain } from '@game/ai/bot'
import type { TeamTactics } from '@game/ai/team'
import { sightSteps } from '@game/tank/sight'
import { AIM_LIMIT, finite, isAmmo } from './snap'
import { INPUT_HOLD, nextInput, unit, type Seat } from './seat'
import { lagOf } from './rewind'
import type { BattleSignals } from './signals'

/** A consumable the person used (whatever name the browser sends, only these three do anything). */
function useKit(t: Tank, kit: string) {
	if (kit === 'repair') t.useRepairKit()
	else if (kit === 'medkit') t.crew.treat()
	else if (kit === 'extinguisher') t.useExtinguisher()
}

/** A person's latest controls onto the vehicle: throttle, steering, the aim point and the sight's step. */
function drive(t: Tank, seat: Seat, battle: boolean, time: number) {
	const input = nextInput(seat, battle && t.alive)
	if (input && t.alive) {
		// Controls are a wish of this moment: with no word from the person the vehicle is not driven on
		const held = battle && time - seat.inputAt <= INPUT_HOLD
		t.throttle = held ? unit(input.th) : 0
		t.steer = held ? unit(input.st) : 0
		const aim: unknown = input.aim
		if (Array.isArray(aim) && aim.length === 3 && aim.every((v) => finite(v) && Math.abs(v) < AIM_LIMIT))
			t.aimTarget.set(aim[0] as number, aim[1] as number, aim[2] as number)
		const step: unknown = input.sight
		t.sightStep = Number.isInteger(step) ? Math.min(Math.max(step as number, 0), sightSteps(t.def)) : 0
	}
}

/** A mode with returns: the waiting player's pick of where to come back, if that place is one of theirs and open. */
function pickSpawn(world: WorldRefs, match: Match, tanks: Tank[], t: Tank, zoneNo: unknown) {
	const ticket = match.respawnTicket(t, tanks, world.terrain)
	if (!ticket) return
	const zone = (finite(zoneNo) && match.capture.zones[zoneNo]) || null
	const i = ticket.options.findIndex((o) => o.zone === zone)
	if (i >= 0) ticket.choose(i)
}

/** s before a magazine gun is ready at which a round asked for waits for it: the network brings some early. */
const EARLY_ROUND = 0.2
/** Rounds waiting so at most: what a hitch of the network brings at once. */
const EARLY_ROUNDS = 4

/** Stable references shared by all seats of one battle. */
export interface ControlContext {
	tanks: Tank[]
	world: WorldRefs
	match: Match
	shells: Shells
	signals: BattleSignals
	tactics: TeamTactics[]
}

/** Apply the next drive input and any queued commands on the authoritative step. */
export function control(ctx: ControlContext, seat: Seat, time: number, bots: BotBrain[]) {
	const { tanks, world, match, shells, signals, tactics } = ctx
	const t = tanks[seat.tank]
	const battle = match.phase === 'battle'
	drive(t, seat, battle, time)
	if (!seat.queue.length) return
	let early = 0
	for (const msg of seat.queue.splice(0)) {
		if (msg.t === 'spawn') pickSpawn(world, match, tanks, t, msg.zone)
		else if (!t.alive) continue
		else if (msg.t === 'fire' && battle && t.def.gun.magazine && t.reload > 0) {
			// The next step tries it again; the gun's own rate still decides when it fires
			if (t.reload <= EARLY_ROUND && early++ < EARLY_ROUNDS) seat.queue.push(msg)
		} else if (msg.t === 'fire' && battle) {
			const shot = t.fire()
			seat.lag = lagOf(msg.view, time)
			if (shot) shells.fire(t, shot, undefined, { lag: seat.lag })
		} else if (msg.t === 'ammo' && isAmmo(msg.id)) t.setAmmo(msg.id)
		else if (msg.t === 'signal' && battle) signals.receive(t, msg, world, tactics[t.team], bots, time)
		else if (msg.t === 'setUp' && battle) t.siege.toggle(t)
		else if (msg.t === 'kit') useKit(t, msg.kit)
	}
}
