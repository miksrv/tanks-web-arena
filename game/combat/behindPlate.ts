import { COMBAT, CREW, CREW_ROLES, ZONES, type CrewRole } from '../config'
import { pickOne as pick } from '../core/math'
import type { Face, HitResult, Part, Zone } from './armor'

// What a shell through a plate finds behind it: the men, and the ammunition rack.

/** Who sits behind the struck plate: the turret crew, the driver up front, driver and loader along the sides. */
function crewBehind(part: Part, face: Face, zone: Zone): readonly CrewRole[] {
	if (zone === 'cupola') return ['commander']
	if (zone === 'visor') return ['driver']
	if (zone === 'open') return CREW_ROLES
	if (part === 'turret') return ['commander', 'gunner', 'loader']
	if (part === 'tracks' || face === 'rear' || zone === 'deck') return []
	if (face === 'front') return ['driver']
	if (face === 'top') return ['commander', 'gunner', 'loader', 'driver']
	return ['driver', 'loader']
}

/** Chance a penetration wounds a man behind the plate: most behind the cupola or the driver's hatch, less behind a screen. */
function woundChance(zone: Zone) {
	if (zone === 'cupola') return ZONES.cupolaWound
	if (zone === 'visor') return ZONES.visorWound
	if (zone === 'open') return ZONES.openWound
	return CREW.hitChance * (zone === 'screen' ? ZONES.screenGuard : 1)
}

export const NO_WOUNDS = { crew: null, crew2: null }

/** The men a shell through the plate wounds: one behind it, perhaps, and in an open compartment perhaps a second. */
export function wounds(part: Part, face: Face, zone: Zone): Pick<HitResult, 'crew' | 'crew2'> {
	const seats = crewBehind(part, face, zone)
	const crew = seats.length && Math.random() < woundChance(zone) ? pick(seats) : null
	// An open compartment's men stand together: a second one may go down too
	const others = zone === 'open' && crew ? seats.filter((r) => r !== crew) : []
	const crew2 = others.length && Math.random() < ZONES.openWound2 ? pick(others) : null
	return { crew, crew2 }
}

/** The rack sits low along the hull sides and in the turret bustle. `crit`: × the chance it is only damaged. */
export function rackRoll(part: Part, face: Face, zone: Zone, crit = 1): HitResult['ammoRack'] {
	// The ready rounds stand in the open compartment
	if (zone === 'open') {
		const r = Math.random()
		const boom = ZONES.openRack * COMBAT.ammoRackChance
		return r < boom ? 'boom' : r < ZONES.openRack ? 'damaged' : null
	}
	const turret = part === 'turret' && zone !== 'cupola' && (face === 'side' || face === 'rear')
	const exposed = (part === 'hull' && face === 'side') || turret
	if (!exposed) return null
	// Behind Schürzen the shell has lost some of its punch and the splinters are fewer
	const r = Math.random() / (zone === 'screen' ? ZONES.screenGuard : 1)
	return r < COMBAT.ammoRackChance
		? 'boom'
		: r < COMBAT.ammoRackChance + COMBAT.rackDamageChance * crit
			? 'damaged'
			: null
}
