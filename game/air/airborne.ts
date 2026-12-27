import type { Tank, WorldRefs } from '../tank/tank'
import { rearm } from './arms'
import { fall, fly, struck } from './flight'

/** rad/s the propeller turns at full throttle (a blur: any fast spin reads the same). */
const PROP_SPIN = 40

/**
 * An aircraft's step (`Tank.update` for one): its modules (`tick`, true when a fire finished it), the flight, the
 * ground and what stands on it, the rearming over its base, and the model put where it flies. Shot down, it falls
 * until it strikes; then it is gone from the field (`crashed`).
 */
export function airStep(t: Tank, dt: number, w: WorldRefs, tick: () => boolean) {
	t.view.update(dt)
	if (t.crashed) return
	if (!t.alive) fall(t, dt)
	else if (!tick()) {
		fly(t, dt, w.terrain)
		if (rearm(t, dt, w.terrain.bases[t.team], w.terrain)) t.onRearm?.()
	}
	if (struck(t, w)) {
		crash(t)
		return
	}
	t.view.place(t.pos, t.pitch, t.yaw, t.roll)
	t.view.airframe(PROP_SPIN * (0.4 + 0.6 * t.throttle) * dt, t.bombs > 0)
	placeAirBoxes(t)
}

/** Down on the ground: whoever hit it last has it, and nothing of it stays on the field. */
function crash(t: Tank) {
	t.crashed = true
	t.speed = t.yawRate = 0
	if (t.alive) t.damage(t.hp, t.lastHitBy)
	t.view.group.visible = false
	t.onCrash?.()
}

/** The hit box round the airframe, level and along its heading; nothing of a turret to strike. */
export function placeAirBoxes(t: Tank) {
	const h = t.view.hullTop
	t.hullBox.set(t.pos.x, t.pos.z, t.yaw)
	t.hullBox.y0 = t.pos.y - h
	t.hullBox.y1 = t.pos.y + h
	t.turretBox.y0 = t.turretBox.y1 = -1e4
}
