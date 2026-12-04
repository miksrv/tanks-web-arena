import { FRONTLINE } from '../config'
import type { Tank } from '../tank/tank'
import type { Capture, CaptureZone } from './capture'

/** One place a waiting tank may come back at: its base (`zone` null) or a point its side holds. */
export interface SpawnOption {
	zone: CaptureZone | null
	x: number
	z: number
	label: string
	/** May be come back at now. */
	open: boolean
}

/** The player's wait for the return: the seconds left, where the tank may come back and where it will. */
export interface RespawnTicket {
	timer: number
	/**
	 * The base first, then the other circles in the order of the map (the middle points, the enemy base if it was
	 * taken); empty when the choice is switched off
	 * (`FRONTLINE.respawnChoice`) and the base is held.
	 */
	options: SpawnOption[]
	/** The side holds no place to come back at right now: the tank waits until one is taken (or freed). */
	nowhere: boolean
	/** Index of the option the tank comes back at as things stand. */
	chosen: number
	choose(index: number): void
}

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * The frontline's score: each side's reserves and the tanks waiting to come back. A lost tank costs its side
 * `lossCost`; the side holding fewer points loses `bleed` a second for every point of the difference.
 */
export class Frontline {
	readonly reserves: [number, number] = [FRONTLINE.reserves, FRONTLINE.reserves]
	readonly full: readonly [number, number] = [FRONTLINE.reserves, FRONTLINE.reserves]
	/** Knocked-out tanks and the seconds until each is back in the battle. */
	private readonly waiting = new Map<Tank, number>()
	/** The point the player asked to come back on (none: the base). */
	private readonly picks = new Map<Tank, CaptureZone>()

	/** Advance the score and the waits; returns the tanks whose wait is over (the game puts them back if it can). */
	update(dt: number, tanks: readonly Tank[], capture: Capture): Tank[] {
		const back: Tank[] = []
		for (const t of tanks) {
			if (t.alive) continue
			const left = this.waiting.get(t)
			if (left === undefined) {
				this.waiting.set(t, FRONTLINE.respawn)
				this.lose(t.team, FRONTLINE.lossCost)
			} else if (left - dt <= 0) {
				// It stays in the list until the game has put it back: with no place open, it is offered again next frame
				this.waiting.set(t, 0)
				back.push(t)
			} else this.waiting.set(t, left - dt)
		}
		const lead = capture.held(0) - capture.held(1)
		if (lead !== 0) this.lose(lead > 0 ? 1 : 0, Math.abs(lead) * FRONTLINE.bleed * dt)
		return back
	}

	/**
	 * The circles `team` may come back on: the ones it holds. Its own base needs nothing more; a point (or the enemy
	 * base it took) must also have nobody taking it and no enemy within `spawnClear`.
	 */
	openZones(team: 0 | 1, zones: readonly CaptureZone[], tanks: readonly Tank[]): CaptureZone[] {
		const foes = tanks.filter((o) => o.alive && o.team !== team)
		const clear = (z: CaptureZone) =>
			z.capturing === null && !foes.some((o) => near(o.pos, z) < FRONTLINE.spawnClear)
		return zones.filter((z) => z.owner === team && (z.home === team || clear(z)))
	}

	/** What the waiting player sees and picks from; null while the tank is in the battle. */
	ticket(t: Tank, base: { x: number; z: number }, zones: readonly CaptureZone[], tanks: readonly Tank[]) {
		const timer = this.waiting.get(t)
		if (timer === undefined) return null
		const open = this.openZones(t.team, zones, tanks)
		const home = zones.find((z) => z.home === t.team)
		const baseOpen = !home || open.includes(home)
		// The base, the middle points, and the enemy base once it is ours
		const points = zones.filter((z) => z.home === null || (z.home !== t.team && z.owner === t.team))
		const options: SpawnOption[] = [
			{ zone: null, x: base.x, z: base.z, label: home?.label ?? '', open: baseOpen },
			...points.map((z) => ({ zone: z, x: z.x, z: z.z, label: z.label, open: open.includes(z) })),
		]
		const pick = this.picks.get(t)
		// Without a pick of its own: the base, or with the base lost the open point nearest to it (as `spawnZone` does)
		let firstOpen = baseOpen ? 0 : -1
		if (!baseOpen) {
			options.forEach((o, i) => {
				if (o.open && (firstOpen < 0 || near(o, base) < near(options[firstOpen], base))) firstOpen = i
			})
		}
		const picked = options.findIndex((o) => o.zone !== null && o.zone === pick && o.open)
		// With the choice switched off the tank comes back at its base, on a point only when the base is lost
		const choice = FRONTLINE.respawnChoice || !baseOpen
		const choose = (i: number) => {
			const zone = options[i]?.open ? options[i].zone : undefined
			if (zone) this.picks.set(t, zone)
			else if (zone === null) this.picks.delete(t)
		}
		const ticket: RespawnTicket = {
			timer,
			options: choice ? options : [],
			chosen: Math.max(0, picked >= 0 ? picked : firstOpen),
			nowhere: firstOpen < 0,
			choose,
		}
		return ticket
	}

	/**
	 * Where `t` comes back: a circle, null for its base, undefined when its side has no place open (it waits on).
	 * The player's pick if it is still open, a bot's own choice: with the base held, artillery and scouts start from
	 * it and the others take the open point nearest a circle their side does not hold, when that is clearly nearer
	 * the fight; with the base lost, everyone takes an open point (artillery and scouts the rearmost one).
	 */
	spawnZone(t: Tank, base: { x: number; z: number }, zones: readonly CaptureZone[], tanks: readonly Tank[]) {
		const open = this.openZones(t.team, zones, tanks)
		const home = zones.find((z) => z.home === t.team)
		const baseOpen = !home || open.includes(home)
		const points = open.filter((z) => z !== home)
		if (!baseOpen && !points.length) return undefined
		const pick = this.picks.get(t)
		this.picks.delete(t)
		const nearest = (to: (p: { x: number; z: number }) => number) =>
			points.reduce((a, b) => (to(b) < to(a) ? b : a))
		const wanted = zones.filter((z) => z.owner !== t.team)
		const toFight = (p: { x: number; z: number }) => Math.min(...wanted.map((z) => near(p, z)))
		const rear = t.def.role === 'spg' || t.def.role === 'light'
		if (!baseOpen) {
			if (t.isPlayer) return pick && points.includes(pick) ? pick : nearest((p) => near(p, base))
			return nearest(rear ? (p) => near(p, base) : toFight)
		}
		if (!FRONTLINE.respawnChoice) return null
		if (t.isPlayer) return pick && points.includes(pick) ? pick : null
		if (rear || (home && home.capturing !== null)) return null
		if (!wanted.length || !points.length || Math.random() > FRONTLINE.botSpawnForward) return null
		const best = nearest(toFight)
		return toFight(best) < toFight(base) * FRONTLINE.botSpawnGain ? best : null
	}

	/** An online battle: the server's count of `t`'s wait (null: the tank is in the battle). */
	setWait(t: Tank, left: number | null) {
		if (left === null) this.waiting.delete(t)
		else this.waiting.set(t, left)
	}

	/** `t` is back in the battle: its wait is over. */
	returned(t: Tank) {
		this.waiting.delete(t)
	}

	private lose(team: 0 | 1, points: number) {
		this.reserves[team] = Math.max(0, this.reserves[team] - points)
	}
}
