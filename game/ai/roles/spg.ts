import { BOT_AI, CAPTURE } from '../../config'
import type { WorldRefs } from '../../tank/tank'
import { flatSpot } from '../positions'
import { planRetreat, routeAcross } from '../routes'
import { inReach } from '../targeting'
import type { Pt } from '../types'
import { friendSpots } from '../steering'
import type { Bot, Frame, RoleAi, RoundPlan } from './types'

const cfg = BOT_AI.roles.spg

/**
 * Self-propelled gun — the artillery: stands on level ground by its spawn point (the base is levelled; a tilted hull
 * eats the elevation the long arc needs) and drops shells on whatever the team has spotted, targets that have stood
 * still first (`targeting.ts`), never on a friend's head (`gunner.ts`). Moves off when an enemy gets close, or to
 * flatter ground when the slope keeps the barrel at its stop. It never joins a fight. In an assault's attack it
 * opens the battle with `openingShots` blind shots into the defenders' base while the tanks go in.
 */
export class ArtilleryAi implements RoleAi {
	/** s until a hit may move it again. */
	private hitTimer = 0
	/** The opening barrage: shots left (-1: not set up yet), until when, and the spot of the next shot. */
	private opening = -1
	private openingUntil = Infinity
	private openingShots = 0
	private openingAt: Pt | null = null

	plan(w: WorldRefs, bot: Bot): RoundPlan {
		this.hitTimer = 0
		// Once a battle (the brain is the battle's own): a later return does not open it again
		if (this.opening < 0) {
			const attack = w.terrain.mode === 'assault' && bot.tank.team !== w.terrain.defender
			this.opening = attack ? cfg.openingShots : 0
			this.openingShots = bot.gunner.shots
		}
		const me = bot.tank
		const holdSpot = flatSpot(w.terrain, me.pos.x, me.pos.z, 40)
		return { mode: 'hold', path: [holdSpot], holdSpot }
	}

	/** The opening barrage's next spot: somewhere in the defenders' base circle, while shots and time are left. */
	barrage(bot: Bot, w: WorldRefs, time: number): Pt | null {
		if (this.opening <= 0) return null
		if (this.openingUntil === Infinity) this.openingUntil = time + cfg.openingTime
		const fired = bot.gunner.shots - this.openingShots
		if (fired > 0) {
			this.opening -= fired
			this.openingShots = bot.gunner.shots
			this.openingAt = null
		}
		const me = bot.tank
		const base = w.terrain.bases[w.terrain.defender]
		const far = !inReach(me, Math.hypot(base.x - me.pos.x, base.z - me.pos.z))
		if (this.opening <= 0 || time > this.openingUntil || far) {
			this.opening = 0
			return null
		}
		if (!this.openingAt) {
			const a = Math.random() * Math.PI * 2
			const r = Math.sqrt(Math.random()) * CAPTURE.radius
			this.openingAt = { x: base.x + Math.cos(a) * r, z: base.z + Math.sin(a) * r }
		}
		return this.openingAt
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
