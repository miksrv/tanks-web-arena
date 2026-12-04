import { ROOM, type RoomSnap } from '@game/protocol'

/**
 * The room before a battle: people gather on the map and say when they are ready. The battle begins when everyone
 * in it is ready, a minute after the first one was, or when the room's own time is up: nobody can hold the others up.
 */
export class Room {
	/** s until the battle begins whoever is ready. */
	private left = ROOM.maxTime
	/** Seats of the people who are ready. */
	private readonly ready = new Set<number>()

	/** The person in `seat` is ready. The first one starts the last minute. */
	setReady(seat: number) {
		if (!this.ready.size) this.left = Math.min(this.left, ROOM.readyTime)
		this.ready.add(seat)
	}

	/** The person in `seat` has left the room. */
	leave(seat: number) {
		this.ready.delete(seat)
	}

	/** `dt` s pass with `people` (their seats) in the room; true when the battle begins. */
	wait(dt: number, people: readonly number[]): boolean {
		this.left -= dt
		return this.left <= 0 || (people.length > 0 && people.every((s) => this.ready.has(s)))
	}

	snap(people: number[]): RoomSnap {
		return {
			left: Math.max(0, Math.ceil(this.left)),
			counting: this.ready.size > 0,
			people,
			ready: [...this.ready],
		}
	}
}
