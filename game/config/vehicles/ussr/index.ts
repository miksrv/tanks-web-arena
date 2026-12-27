import type { TankDef } from '../../types'
import { bt7 } from './bt7'
import { t28 } from './t28'
import { valentine } from './valentine'
import { t70 } from './t70'
import { t34_85 } from './t34_85'
import { is2 } from './is2'
import { su100 } from './su100'
import { su122 } from './su122'
import { t60 } from './t60'
import { t34_76 } from './t34_76'
import { kv1 } from './kv1'
import { kv1s } from './kv1s'
import { kv2 } from './kv2'
import { su85 } from './su85'
import { su76 } from './su76'
import { su152 } from './su152'
import { bm13 } from './bm13'
import { isu152 } from './isu152'
import { sherman } from './sherman'
import { su57 } from './su57'
import { m17 } from './m17'

/**
 * Soviet vehicles in garage order: by class (light, medium, heavy, tank destroyers, artillery), within a class by
 * family (the T-34s together, the KVs before the IS) from the earliest to the latest.
 */
export const USSR_TANKS: TankDef[] = [
	t60,
	t70,
	bt7,
	m17,
	t28,
	valentine,
	t34_76,
	t34_85,
	sherman,
	kv1,
	kv1s,
	kv2,
	is2,
	su57,
	su85,
	su100,
	su152,
	isu152,
	su76,
	su122,
	bm13,
]
