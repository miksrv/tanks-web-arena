import type { Shells } from '@game/combat/shells'
import type { NetEvent } from '@game/protocol'
import type { ShotTotals } from '@game/tank/crew'
import type { Tank } from '@game/tank/tank'
import { ammoId, r2 } from './snap'

// The battle's events for the browsers: shots, hits, impacts and losses, taken from the simulation's hooks.

/**
 * Hook the shells onto `push` (and count each seat's shooting in `shooting`); returns the hook for a vehicle's loss,
 * which the battle sets on `Tank.onDestroyed` while it is the one stepping.
 */
export function hookEvents(
	shells: Shells,
	tanks: readonly Tank[],
	shooting: ShotTotals[],
	push: (e: NetEvent) => void,
): NonNullable<typeof Tank.onDestroyed> {
	const no = (t: Tank | null) => (t ? tanks.indexOf(t) : -1)
	shells.onFire = (owner, p) => {
		const id = shells.list[shells.list.length - 1].id
		const shooter = shooting[no(owner)] as ShotTotals | undefined
		if (shooter) shooter.shots++
		push({
			e: 'fire',
			id,
			by: no(owner),
			o: [r2(p.origin.x), r2(p.origin.y), r2(p.origin.z)],
			d: [p.dir.x, p.dir.y, p.dir.z],
			speed: p.speed,
			ammo: ammoId(p.ammo),
			pen: p.pen,
			dmg: p.dmg,
			caliber: p.caliber,
			splash: p.splash,
			howitzer: p.howitzer,
			rocket: p.rocket,
			shock: p.shock,
		})
	}
	shells.onTankHit = (target, by, hit, spec) => {
		const shooter = shooting[no(by)] as ShotTotals | undefined
		if (shooter && by.team !== target.team) {
			shooter.hits++
			if (hit.penetrated) shooter.pens++
		}
		push({ e: 'hit', target: no(target), by: no(by), hit: { ...hit }, ammo: ammoId(spec.ammo) })
	}
	shells.onImpact = (imp, by, id) =>
		push({
			e: 'impact',
			id,
			by: no(by),
			x: r2(imp.x),
			y: r2(imp.y),
			z: r2(imp.z),
			he: imp.he,
			splash: imp.splash,
			shock: imp.shock,
			fell: r2(imp.fell),
			solid: imp.solid,
			wall: imp.wall,
		})
	shells.onSplash = (target, by, hit) => push({ e: 'splash', target: no(target), by: no(by), ...hit })
	return (t, by) => push({ e: 'dead', tank: no(t), by: no(by), detonated: t.detonated })
}
