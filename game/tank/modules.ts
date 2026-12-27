import { COMBAT, MORTAR } from '../config'
import type { Tank } from './tank'

/** The reload runs down; what is left of the step once the gun is ready goes to a magazine gun's next round. */
export function tickReload(t: Tank, dt: number) {
	const left = t.reload - dt * (t.loadingStalled ? MORTAR.movingReload : 1)
	t.overdue = t.reload > 0 ? Math.max(0, -left) : 0
	t.reload = Math.max(0, left)
}

/**
 * A vehicle's timers for one step: the reload, the shield, the damaged modules coming back, the fire burning on.
 * True when the fire has destroyed it.
 */
export function tickModules(t: Tank, dt: number): boolean {
	t.shield = Math.max(0, t.shield - dt)
	t.support.tick(dt)
	tickReload(t, dt)
	t.camoFire = Math.max(0, t.camoFire - dt)
	t.gunDamaged = Math.max(0, t.gunDamaged - dt)
	t.rackDamaged = Math.max(0, t.rackDamaged - dt)
	t.engineDamaged = Math.max(0, t.engineDamaged - dt)
	t.ringDamaged = Math.max(0, t.ringDamaged - dt)
	if (t.tracked > 0) t.tracked = Math.max(0, t.tracked - dt)
	if (t.burning <= 0) return false
	t.burning = Math.max(0, t.burning - dt)
	return t.damage(COMBAT.fireDps * dt, t.lastHitBy, false)
}
