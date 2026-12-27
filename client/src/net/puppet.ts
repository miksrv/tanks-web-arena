import { placeBoxes } from '@game/tank/hitBoxes'
import { spinTracks, rockWreck, settleWreck, updatePose } from '@game/tank/pose'
import type { Tank } from '@game/tank/tank'
import type { Terrain } from '@game/world/terrain'

/**
 * An online battle's vehicle in the browser: the server has moved it (`pos`, `yaw`, the turret, the speeds), here
 * it is only set on the ground and drawn.
 */
export function puppet(t: Tank, dt: number, terrain: Terrain) {
	t.view.update(dt)
	t.syncAxes()
	if (t.alive) {
		spinTracks(t, dt)
		t.aimDist = Math.hypot(t.aimTarget.x - t.pos.x, t.aimTarget.z - t.pos.z)
		// Counted here as the server counts it, for the circle the player sees (`laid`)
		t.stillTime = t.moving ? 0 : t.stillTime + dt
		t.siege.tick(t, dt)
		updatePose(t, terrain, dt)
	} else {
		settleWreck(t, terrain)
		if (t.rock.active) rockWreck(t, dt)
	}
	placeBoxes(t)
}
