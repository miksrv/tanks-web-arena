import type { TankDef } from '../../types'
import { luchs } from './luchs'
import { pz4h } from './pz4h'
import { pz4j } from './pz4j'
import { tiger } from './tiger'
import { kv1r } from './kv1r'
import { stug3 } from './stug3'
import { stug3f } from './stug3f'
import { hummel } from './hummel'
import { pz2f } from './pz2f'
import { pz3j } from './pz3j'
import { panther } from './panther'
import { marder3 } from './marder3'
import { nashorn } from './nashorn'
import { ferdinand } from './ferdinand'
import { wespe } from './wespe'
import { pzwerfer } from './pzwerfer'
import { stuh42 } from './stuh42'
import { sturmtiger } from './sturmtiger'
import { pz38t } from './pz38t'

/**
 * German vehicles in garage order: by class (light, medium, heavy, tank destroyers, artillery), within a class by
 * family (the StuGs together) from the earliest to the latest.
 */
export const GERMANY_TANKS: TankDef[] = [
	pz2f,
	pz38t,
	luchs,
	pz3j,
	pz4j,
	pz4h,
	panther,
	kv1r,
	tiger,
	marder3,
	stug3f,
	stug3,
	stuh42,
	nashorn,
	ferdinand,
	sturmtiger,
	wespe,
	hummel,
	pzwerfer,
]
