import { TICK_RATE, type ClientMsg, type ServerMsg } from '@game/protocol'
import type { Resupply } from '@game/tank/ammo'
import { finite } from './snap'

// A person's seat in a battle, and how the controls they send are queued and taken one a step.

/** A person in the battle: their seat, how to reach them and what they last asked of their vehicle. */
export interface Seat {
	tank: number
	name: string
	/** Who their ticket names (null: nobody known to the hosting): one player has one seat. */
	who: string | null
	/** Whom the battle is recorded for: `who`, or null for one it is already counted for (they left and came back). */
	player: string | null
	send: (msg: ServerMsg) => void
	/** The controls the vehicle is driven on now (the last input acted on). */
	input: Input | null
	/** Inputs come in, not yet acted on: one a step, in order. */
	inputs: Input[]
	/** The battle's clock when the last input came. */
	inputAt: number
	/** `n` of `input` (0: none yet), sent back in the snapshot (`OwnSnap.ack`). */
	ack: number
	/**
	 * Steps the vehicle was driven on a repeat of `input` because the next had not come yet: each stood for an input
	 * still on its way, which is taken as acted on when it comes (see `nextInput`).
	 */
	owed: number
	/** Steps in a row with no input come at all. */
	starved: number
	/**
	 * What never clears is not lateness (`settle`): steps counted toward the next look, and the least that was owed
	 * and the fewest inputs left waiting at the end of a step since the last one.
	 */
	settleIn: number
	owedLow: number
	waitLow: number
	/** s their view was behind at their last shot (`lagOf`): the rest of a salvo is judged as its first rocket. */
	lag: number
	/** Commands waiting for the next step. */
	queue: ClientMsg[]
	/** Taking on shells at the base, as of the last step. */
	resupply: Resupply
}

type Input = Extract<ClientMsg, { t: 'input' }>

/** A seat just taken: nothing asked yet. */
export function newSeat(
	tank: number,
	name: string,
	who: string | null,
	player: string | null,
	send: Seat['send'],
): Seat {
	return {
		tank,
		name,
		who,
		player,
		send,
		input: null,
		inputs: [],
		inputAt: 0,
		ack: 0,
		owed: 0,
		starved: 0,
		settleIn: 0,
		owedLow: Infinity,
		waitLow: Infinity,
		lag: 0,
		queue: [],
		resupply: null,
	}
}

/** An input has come at `time` (the battle's clock): it waits for its step. */
export function queueInput(seat: Seat, input: Input, time: number) {
	seat.inputs.push(input)
	if (seat.inputs.length > INPUT_BACKLOG) {
		seat.inputs.shift()
		// Dropped, it can no longer pay for the step repeated in its place: the debt would stay for good
		if (seat.owed > 0) seat.owed--
	}
	seat.inputAt = time
}

/**
 * The controls a person's vehicle is driven on this step: one input a step, in the order sent (the browser drives
 * its vehicle on the same ones ahead of us), the last one again while none waits. Such a repeated step stands for the
 * input that is late and is acknowledged as it; when that one comes it is not driven on again. Otherwise the vehicle
 * here would be a step ahead of the browser's for good, and the snapshots would pull the browser's back and forth.
 * `live` false: the vehicle is not being driven, nothing is owed.
 */
export function nextInput(seat: Seat, live: boolean): Input | null {
	if (!live) seat.owed = 0
	const waiting = seat.inputs.length
	while (seat.owed > 0) {
		const late = seat.inputs.shift()
		if (!late) break
		take(seat, late)
		seat.owed--
	}
	const next = seat.inputs.shift()
	if (next) take(seat, next)
	seat.starved = waiting ? 0 : seat.starved + 1
	if (!next && seat.input && live && seat.starved <= INPUT_OWED) {
		// The browser numbers its inputs one a step: this step is acknowledged as the late one's
		seat.owed++
		seat.ack++
	}
	settle(seat)
	return seat.input
}

/**
 * A late input comes within `INPUT_HOLD`, and a burst is driven through as fast: steps still owed after a whole
 * second of inputs coming, or inputs still waiting, are a difference that will not clear by itself. The browser took
 * fewer steps than we did (a long frame, a hidden tab) or its link got slower, and the debt would have its inputs
 * acknowledged before they are sent (its own vehicle then answers a round trip late); or its link got faster, and the
 * queue would hold its controls back. That much is written off: the debt forgiven and its steps no longer
 * acknowledged, the inputs waiting skipped to the newest.
 */
function settle(seat: Seat) {
	seat.owedLow = Math.min(seat.owedLow, seat.owed)
	seat.waitLow = Math.min(seat.waitLow, seat.inputs.length)
	if (++seat.settleIn < SETTLE) return
	// With no word from the browser at all nothing is known yet: the inputs it sent may still come
	if (seat.starved === 0 && seat.owedLow > 0) {
		seat.owed -= seat.owedLow
		seat.ack = Math.max(seat.ack - seat.owedLow, finite(seat.input?.n) ? seat.input.n : 0)
	}
	for (let i = 0; i < seat.waitLow; i++) {
		const skipped = seat.inputs.shift()
		if (skipped) take(seat, skipped)
	}
	seat.settleIn = 0
	seat.owedLow = seat.waitLow = Infinity
}

function take(seat: Seat, input: Input) {
	seat.input = input
	if (finite(input.n) && input.n > seat.ack) seat.ack = input.n
}

export const unit = (v: unknown) => (finite(v) ? Math.max(-1, Math.min(1, v)) : 0)
/**
 * Inputs waiting at most: a browser sends one a step, the network delivers them in bursts (a quarter of a second's
 * here). The steps driven on a repeat while they were late are owed to them, so the queue does not grow by itself;
 * one longer than this would hold the controls back, and the oldest beyond it are dropped.
 */
const INPUT_BACKLOG = 8
/** s a person's controls hold without news from them: after that the vehicle stops (a hidden tab, a stalled network). */
export const INPUT_HOLD = 0.5
/** Steps repeated for late inputs at most: as long as the controls hold. */
const INPUT_OWED = INPUT_HOLD * TICK_RATE
/** Steps between two looks at what has not cleared (`settle`): a second. */
const SETTLE = TICK_RATE
