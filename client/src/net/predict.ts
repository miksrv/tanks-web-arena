import { wrapAngle } from '@game/core/math'
import { TICK_RATE, V, type SeenTank } from '@game/protocol'
import type { Tank, WorldRefs } from '@game/tank/tank'

/** One step of the server's clock: the player's controls go out once a step and the vehicle is driven a step on each. */
const STEP = 1 / TICK_RATE
/** m: a correction this large is not eased in (a return, a teleport, a hard ram): the vehicle is put there at once. */
const SNAP_DIST = 4
/** Per second: how fast the eased-in remainder of a correction fades (about 0.15 s to a tenth). */
const EASE = 15
/** Inputs kept for the replay at most (two seconds): with no snapshot that long the oldest are given up. */
const KEEP = TICK_RATE * 2
/**
 * s of steps made up after a long frame at most (as long as the server holds the controls: `INPUT_HOLD`). The steps
 * follow the real clock, not the frame's clamped one: the server takes one a step of its own, and a browser that took
 * fewer would be driving a slower vehicle than the server's.
 */
const CATCH_UP = 0.5
const clock = () => performance.now() / 1000

/** What driving changes on the vehicle: the state a snapshot gives, and the one a step leaves. */
interface Drive {
	x: number
	z: number
	yaw: number
	yawRate: number
	speed: number
	turretYaw: number
	gunPitch: number
	/** The engine and the gearbox (`Tank.revs`, `gear`, `shift`): the browser's own, no snapshot has them. */
	revs: number
	gear: number
	shift: number
}

/** The controls of one step, as they were sent. */
interface Sent {
	n: number
	th: number
	st: number
	aim: [number, number, number]
	/** The engine and the gearbox before the step: revs, gear, s left of a shift. */
	eng: [number, number, number]
}

const read = (t: Tank): Drive => ({
	x: t.pos.x,
	z: t.pos.z,
	yaw: t.yaw,
	yawRate: t.yawRate,
	speed: t.speed,
	turretYaw: t.turretYaw,
	gunPitch: t.gunPitch,
	revs: t.revs,
	gear: t.gear,
	shift: t.shift,
})

function write(t: Tank, d: Drive) {
	t.pos.x = d.x
	t.pos.z = d.z
	t.yaw = d.yaw
	t.yawRate = d.yawRate
	t.speed = d.speed
	t.turretYaw = d.turretYaw
	t.gunPitch = d.gunPitch
	t.revs = d.revs
	t.gear = d.gear
	t.shift = d.shift
	t.syncAxes()
}

/**
 * The browser's own vehicle in an online battle, driven ahead of the server (client-side prediction): every step the
 * player's controls go to the server, numbered, and the vehicle is driven a step on them here at once, by the
 * simulation's own rules (`Tank.predict`). A snapshot says which input the server's vehicle has been driven on last
 * (`OwnSnap.ack`): the vehicle is put where the server has it and driven again on the inputs sent since
 * (reconciliation). What differs (a ram, a tree the server felled) is eased in. Between steps the vehicle is drawn
 * between the last two, so it moves smoothly at any frame rate.
 */
export class Predictor {
	/** Inputs sent and not yet acted on by the server, oldest first. */
	private readonly pending: Sent[] = []
	private seq = 0
	/** s of the current step gone (the next input goes out when it is full). */
	private acc = 0
	/** The real clock at the last frame (0: none yet). */
	private last = 0
	/** The vehicle as the last two steps left it; null while not predicting. */
	private prev: Drive | null = null
	private cur: Drive | null = null
	/** What is left of corrections still being eased in (drawn = the steps' blend + this). */
	private readonly err = { x: 0, z: 0, yaw: 0, turret: 0 }

	constructor(private readonly tank: Tank) {}

	/** Start prediction at the confirmed spawn even if interpolation still shows the old life. */
	readServerPose(s: SeenTank) {
		const t = this.tank
		write(t, {
			x: s[V.x],
			z: s[V.z],
			yaw: s[V.yaw],
			turretYaw: s[V.turretYaw],
			gunPitch: s[V.gunPitch],
			speed: s[V.speed],
			yawRate: s[V.yawRate],
			revs: t.revs,
			gear: t.gear,
			shift: t.shift,
		})
	}

	/** The same prediction for another vehicle object (the player back in a new one): the controls' count goes on. */
	switchTo(t: Tank) {
		const next = new Predictor(t)
		next.seq = this.seq
		return next
	}

	/** Driving ahead of the server now: a live vehicle in the battle. */
	get active(): boolean {
		return this.cur !== null
	}

	/**
	 * One frame: the steps whose time has come (each sends its input through `send`, and is driven when `drive`), then
	 * the vehicle set where it is drawn. Not driving: the inputs still go out, and the snapshots move the vehicle.
	 */
	frame(dt: number, w: WorldRefs, drive: boolean, send: (n: number) => void) {
		const t = this.tank
		if (!drive) this.stop()
		else if (!this.cur) this.start()
		const real = clock()
		this.acc += this.last ? Math.min(CATCH_UP, real - this.last) : dt
		this.last = real
		while (this.acc >= STEP) {
			this.acc -= STEP
			const n = ++this.seq
			send(n)
			if (!this.cur) continue
			const { x, y, z } = t.aimTarget
			const { revs, gear, shift } = this.cur
			this.pending.push({ n, th: t.throttle, st: t.steer, aim: [x, y, z], eng: [revs, gear, shift] })
			if (this.pending.length > KEEP) this.pending.shift()
			write(t, this.cur)
			t.predict(STEP, w)
			this.prev = this.cur
			this.cur = read(t)
		}
		if (this.cur && this.prev) this.draw(dt)
	}

	/**
	 * The server's vehicle (`s`, from the newest snapshot) after the input `ack`: put there, then driven again on every
	 * input sent since. The step from where it was predicted to where it is now is eased in, or taken at once when
	 * it is large.
	 */
	reconcile(s: SeenTank, ack: number, w: WorldRefs) {
		const t = this.tank
		if (!this.cur || !this.prev) return
		while (this.pending.length && this.pending[0].n <= ack) this.pending.shift()
		const before = this.cur
		const th = t.throttle
		const st = t.steer
		const aim = t.aimTarget.clone()
		this.readServerPose(s)
		// The engine as it was before the first input driven again (the server does not send it)
		if (this.pending.length) [t.revs, t.gear, t.shift] = this.pending[0].eng
		for (const p of this.pending) {
			t.throttle = p.th
			t.steer = p.st
			t.aimTarget.set(p.aim[0], p.aim[1], p.aim[2])
			t.predict(STEP, w)
		}
		t.throttle = th
		t.steer = st
		t.aimTarget.copy(aim)
		const after = read(t)
		const dx = before.x - after.x
		const dz = before.z - after.z
		const dyaw = wrapAngle(before.yaw - after.yaw)
		const dturret = wrapAngle(before.turretYaw - after.turretYaw)
		// The step before moves with the correction, so the blend between the two does not jump
		this.prev = {
			...this.prev,
			x: this.prev.x - dx,
			z: this.prev.z - dz,
			yaw: this.prev.yaw - dyaw,
			turretYaw: this.prev.turretYaw - dturret,
		}
		this.cur = after
		if (Math.hypot(dx, dz) > SNAP_DIST) {
			this.err.x = this.err.z = this.err.yaw = this.err.turret = 0
			return
		}
		this.err.x += dx
		this.err.z += dz
		this.err.yaw += dyaw
		this.err.turret += dturret
	}

	/** The vehicle where it is drawn: between the last two steps, plus what is left of the corrections. */
	private draw(dt: number) {
		const a = this.prev
		const b = this.cur
		if (!a || !b) return
		const k = this.acc / STEP
		const fade = Math.exp(-EASE * dt)
		const e = this.err
		e.x *= fade
		e.z *= fade
		e.yaw *= fade
		e.turret *= fade
		write(this.tank, {
			x: a.x + (b.x - a.x) * k + e.x,
			z: a.z + (b.z - a.z) * k + e.z,
			yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * k + e.yaw,
			turretYaw: a.turretYaw + wrapAngle(b.turretYaw - a.turretYaw) * k + e.turret,
			gunPitch: a.gunPitch + (b.gunPitch - a.gunPitch) * k,
			speed: b.speed,
			yawRate: b.yawRate,
			revs: b.revs,
			gear: b.gear,
			shift: b.shift,
		})
	}

	/** From where the snapshots have put the vehicle. */
	private start() {
		// A vehicle put on the map stands with its engine at idle, as the server's does
		this.tank.revs = this.tank.gear = this.tank.shift = 0
		this.cur = this.prev = read(this.tank)
		this.pending.length = 0
		this.err.x = this.err.z = this.err.yaw = this.err.turret = 0
	}

	private stop() {
		this.cur = this.prev = null
		this.pending.length = 0
	}
}
