import { DRIVE, SUSPENSION } from '../config'
import type { Terrain } from '../world/terrain'
import { hullPose, type HullPose } from './suspension'
import type { Tank } from './tank'

// The hull set on the ground: pitch, roll and height on the terrain, the rocking on its springs, and a wreck's settling.

/** Scratch pose for `updatePose` (every tank, every frame). */
const poseTmp: HullPose = { pitch: 0, roll: 0, y: 0 }
/** m: a wreck this far above the ground under it has lost its footing (a fallen bridge) and comes down. */
const WRECK_DROP = 0.5

/** A wreck whose ground went from under it (a bridge brought down) comes down onto what is below. */
export function settleWreck(me: Tank, t: Terrain) {
	const s = me.def.shape
	const pose = hullPose(t, me.pos.x, me.pos.z, me.fx, me.fz, s.hullL, s.hullW, poseTmp, me.pos.y)
	if (pose.y > me.pos.y - WRECK_DROP) return
	me.pos.y = pose.y
	me.pitch = pose.pitch
	me.roll = pose.roll
	placeView(me)
}

/** A wreck still rocks out the blast that killed it. */
export function rockWreck(me: Tank, dt: number) {
	me.rock.update(dt, 0, 0)
	placeView(me)
}

/** Hull pitch, roll and height on the terrain, eased in, and the model's transform. */
export function updatePose(me: Tank, t: Terrain, dt = 1 / 60, snap = false) {
	const s = me.def.shape
	const pose = hullPose(t, me.pos.x, me.pos.z, me.fx, me.fz, s.hullL, s.hullW, poseTmp, me.pos.y)
	const k = snap ? 1 : Math.min(1, DRIVE.poseSmoothing * dt)
	me.pitch += (pose.pitch - me.pitch) * k
	me.roll += (pose.roll - me.roll) * k
	me.pos.y = pose.y
	me.rock.update(dt, me.speed, me.yawRate, me.shift > 0)
	placeView(me)
	me.view.setTurret(me.turretYaw, me.gunPitch)
}

function placeView(me: Tank) {
	me.view.place(me.pos, me.pitch, me.yaw, me.roll, me.rock.pitch, me.rock.roll)
}

/** Distance travelled by each track, including the extra travel on the outside of a turn. */
export function spinTracks(t: Tank, dt: number) {
	const swing = t.yawRate * dt * t.def.shape.hullW * SUSPENSION.trackInset
	t.view.spin(t.speed * dt - swing, t.speed * dt + swing)
}
