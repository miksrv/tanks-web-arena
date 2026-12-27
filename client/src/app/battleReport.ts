import type { HitResult } from '@game/combat/armor'
import type { SplashHit } from '@game/combat/shells'
import type { Tank } from '@game/tank/tank'
import { hitPlace } from './messages'
import type { ShotTotals } from '@game/tank/crew'

/** The player's exchange with one enemy vehicle, one way. */
interface Row {
	tank: Tank
	hits: number
	pens: number
	ricochets: number
	/** Hits the armour stopped (no penetration, no ricochet). */
	blocked: number
	damage: number
	/** Module and crew criticals. */
	crits: number
	/** Times it was knocked out (more than once only where tanks come back). */
	kills: number
	/** Where the shells landed: «башня», «нижний лист» (turret, lower plate), … with a count. */
	places: Map<string, number>
}

/** The exchange with one enemy vehicle as the battle's summary shows it. */
export interface ExchangeRow {
	/** The tanker's name as the game keeps it (`tankName` puts it into words). */
	name: string
	/** Vehicle id. */
	vehicle: string
	hits: number
	pens: number
	ricochets: number
	blocked: number
	damage: number
	crits: number
	kills: number
	/** Where the shells landed, with a count. */
	places: [string, number][]
}

/** The after-battle breakdown: every hit the player made and took, per enemy vehicle, and the shot totals. */
export class BattleReport {
	private shots = 0
	private readonly dealt = new Map<Tank, Row>()
	private readonly taken = new Map<Tank, Row>()

	reset() {
		this.shots = 0
		this.dealt.clear()
		this.taken.clear()
	}

	shot() {
		this.shots++
	}

	/** A direct hit by or on the player (friendly fire is left out). */
	hit(target: Tank, by: Tank, player: Tank, hit: HitResult) {
		if (target.team === by.team) return
		const row = by === player ? this.row(this.dealt, target) : target === player ? this.row(this.taken, by) : null
		if (!row) return
		row.hits++
		if (hit.penetrated) row.pens++
		else if (hit.ricochet) row.ricochets++
		else if (hit.damage <= 0) row.blocked++
		row.damage += hit.damage
		if (hit.crew || hit.ammoRack || hit.gunHit || hit.engine || hit.ring || hit.fire || hit.tracked) row.crits++
		const place = hitPlace(hit)
		row.places.set(place, (row.places.get(place) ?? 0) + 1)
	}

	/** HE splash by or on the player: its damage, and what its fragments broke. */
	splash(target: Tank, by: Tank, player: Tank, hit: SplashHit) {
		if (target.team === by.team) return
		const row = by === player ? this.row(this.dealt, target) : target === player ? this.row(this.taken, by) : null
		if (!row) return
		row.damage += hit.dmg
		if (hit.tracked || hit.ring || hit.crew.length) row.crits++
	}

	destroyed(t: Tank, by: Tank | null, player: Tank) {
		if (!by || by.team === t.team) return
		if (by === player) this.row(this.dealt, t).kills++
		else if (t === player) this.row(this.taken, by).kills++
	}

	/** The player's shooting: shots fired, direct hits on enemies and penetrations. */
	totals(): ShotTotals {
		let hits = 0
		let pens = 0
		for (const x of this.dealt.values()) {
			hits += x.hits
			pens += x.pens
		}
		return { shots: this.shots, hits, pens }
	}

	/** The exchange with each enemy vehicle, both ways, the most damage first; for the battle's summary. */
	exchange(): { dealt: ExchangeRow[]; taken: ExchangeRow[] } {
		return { dealt: rows(this.dealt), taken: rows(this.taken) }
	}

	private row(map: Map<Tank, Row>, tank: Tank): Row {
		let row = map.get(tank)
		if (!row) {
			row = {
				tank,
				hits: 0,
				pens: 0,
				ricochets: 0,
				blocked: 0,
				damage: 0,
				crits: 0,
				kills: 0,
				places: new Map(),
			}
			map.set(tank, row)
		}
		return row
	}
}

function rows(map: Map<Tank, Row>): ExchangeRow[] {
	return [...map.values()]
		.map((x) => ({
			name: x.tank.name,
			// [no-air] begin
			vehicle: x.tank.def.id,
			// [no-air] end
			// [air] vehicle: x.tank.homeDef.id,
			hits: x.hits,
			pens: x.pens,
			ricochets: x.ricochets,
			blocked: x.blocked,
			damage: Math.round(x.damage),
			crits: x.crits,
			kills: x.kills,
			places: [...x.places],
		}))
		.sort((a, b) => b.damage - a.damage || b.hits - a.hits)
}
