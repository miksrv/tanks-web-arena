import type { BattleMode } from '../../config'
import type { Tank } from '../../tank/tank'
import { MODE_AI } from '../modes'
import { HeavyAi } from './heavy'
import { LightAi } from './light'
import { MediumAi } from './medium'
import { ArtilleryAi } from './spg'
import { TankDestroyerAi } from './td'
import type { RoleAi } from './types'

export type { Bot, Frame, RoleAi, RoundPlan } from './types'

/**
 * The behaviour for `tank`'s vehicle class: the battle mode's own if it has one (`../modes`), else the class's shared
 * one, one module per class in this folder.
 */
export function createRoleAi(tank: Tank, mode: BattleMode): RoleAi {
	// An anti-aircraft vehicle uses the same ground tactics as a tank destroyer
	if (tank.def.aa) return new TankDestroyerAi()
	return MODE_AI[mode].role?.(tank) ?? sharedRole(tank)
}

function sharedRole(tank: Tank): RoleAi {
	switch (tank.def.role) {
		case 'light':
			return new LightAi()
		case 'medium':
			return new MediumAi()
		case 'heavy':
			return new HeavyAi()
		case 'td':
			return new TankDestroyerAi()
		case 'spg':
			return new ArtilleryAi()
	}
}
