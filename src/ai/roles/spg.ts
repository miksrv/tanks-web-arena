import { BOT_AI } from '../../config'
import type { WorldRefs } from '../../tank/tank'
import { flatSpot } from '../positions'
import { planRetreat, routeAcross } from '../routes'
import { friendSpots } from '../steering'
import type { Bot, Frame, RoleAi, RoundPlan } from './types'

const cfg = BOT_AI.roles.spg

/**
 * Self-propelled gun — the artillery: stands on level ground by its spawn point (the base is levelled; a tilted hull
 * eats the elevation the long arc needs) and drops shells on whatever the team has spotted, targets that have stood
 * still first (`targeting.ts`), never on a friend's head (`gunner.ts`). Moves off when an enemy gets close, or to
 * flatter ground when the slope keeps the barrel at its stop. It never joins a fight.
 */
export class ArtilleryAi implements RoleAi {
	/** s until a hit may move it again. */
	private hitTimer = 0

	plan(w: WorldRefs, bot: Bot): RoundPlan {
		this.hitTimer = 0
		const me = bot.tank
		const holdSpot = flatSpot(w.terrain, me.pos.x, me.pos.z, 40)
		return { mode: 'hold', path: [holdSpot], holdSpot }
	}

	think(bot: Bot, f: Frame) {
		const me = bot.tank
		this.hitTimer -= f.dt
		if (f.enemyNear < cfg.danger && bot.mode !== 'relocate') {
			const r = planRetreat(f.w, me)
			bot.setPath(r.path, r.holdSpot)
			bot.mode = 'relocate'
		} else if (bot.mode === 'relocate' && bot.pathDone) bot.mode = 'hold'
		else if (bot.mode === 'hold' && bot.gunner.elevTimer > cfg.tiltRelocate) {
			// The barrel is at its stop: this slope is no good, find level ground nearby
			const spot = flatSpot(f.w.terrain, me.pos.x, me.pos.z, 35, [{ x: me.pos.x, z: me.pos.z }])
			bot.setPath([spot], spot)
			bot.mode = 'relocate'
			bot.gunner.elevTimer = 0
		} else if (bot.mode === 'hold' && f.hurt && this.hitTimer <= 0) {
			// Hit where it stands (counter-battery or an unseen gun): level ground a good way to the side, across the
			// line to the enemy base and a little back from it
			this.hitTimer = cfg.hitCooldown
			const foe = f.w.terrain.bases[1 - me.team]
			const dx = foe.x - me.pos.x
			const dz = foe.z - me.pos.z
			const l = Math.hypot(dx, dz) || 1
			const side = Math.random() < 0.5 ? 1 : -1
			const cx = me.pos.x + ((-dz * side - dx * 0.3) / l) * cfg.hitMove
			const cz = me.pos.z + ((dx * side - dz * 0.3) / l) * cfg.hitMove
			const spot = flatSpot(f.w.terrain, cx, cz, 20, [{ x: me.pos.x, z: me.pos.z }, ...friendSpots(f.w, me)])
			bot.setPath(routeAcross(f.w.terrain, { x: me.pos.x, z: me.pos.z }, spot), spot)
			bot.mode = 'relocate'
		}
	}
}
