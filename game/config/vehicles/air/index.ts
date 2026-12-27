import type { Nation, TankDef } from '../../types'
import { il2 } from './il2'
import { ju87 } from './ju87'

/** The aircraft, one per nation: what a side's free aircraft is (`AIR`). */
export const PLANES: Record<Nation, TankDef> = { ussr: il2, germany: ju87 }
