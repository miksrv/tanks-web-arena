import { SMALL_TANKS } from '../smallTanks'
import type { EngineId } from '../../sound'
import type { Role } from '../../types'
import type { SoundRecipe } from '../types'
import { BIG } from './big'
import { MEDIUM } from './medium'
import { SAU } from './sau'
import { TANK10 } from './tank10'
import { TANK12 } from './tank12'
import { TANK13 } from './tank13'
import { TANK14 } from './tank14'
import { TANK2 } from './tank2'
import { TANK3 } from './tank3'
import { TANK6 } from './tank6'
import { TANK7 } from './tank7'
import { TANK8 } from './tank8'
import { TANK9 } from './tank9'

// Every measured set of a vehicle's movement (`scripts/sound-recipe.mjs`), by a name of its own, and which vehicle
// takes which (`MOVE_SOUNDS`).

/**
 * The light tanks' squeaks without the two the user picked out on the sound board as grating (2026-12-10, «Скрип
 * №9» and «№10»: the loudest, pure tones at about 955 Hz in `cycle3.wav`). All the rest stay.
 */
const DROPPED = [
	['cycle3.wav', 1.776],
	['cycle3.wav', 2.023],
] as const
const LIGHT_SQUEAKS = SMALL_TANKS.squeaks && {
	...SMALL_TANKS.squeaks,
	squeaks: SMALL_TANKS.squeaks.squeaks.filter(
		(sq) => !DROPPED.some(([file, at]) => sq.file === file && sq.at === at),
	),
}

/**
 * The heavy and medium tanks squeak as the light ones do (the user, 2026-12-10: their own measured squeaks were too
 * high), `often` × as often. Their own measured squeaks were removed.
 */
const lightSqueaks = (often: number) => LIGHT_SQUEAKS && { ...LIGHT_SQUEAKS, rate: LIGHT_SQUEAKS.rate * often }

export const MOVE_SETS = {
	small: { ...SMALL_TANKS, squeaks: LIGHT_SQUEAKS },
	big: { ...BIG, squeaks: lightSqueaks(1.3) },
	medium: { ...MEDIUM, squeaks: lightSqueaks(1.3) },
	sau: SAU,
	tank2: TANK2,
	tank3: TANK3,
	tank6: TANK6,
	tank7: TANK7,
	tank8: TANK8,
	tank9: TANK9,
	tank10: TANK10,
	tank12: TANK12,
	tank13: TANK13,
	tank14: TANK14,
} satisfies Record<string, SoundRecipe>

export type MoveSetId = keyof typeof MOVE_SETS

/**
 * Which measured set (`MOVE_SETS`) a vehicle's movement is made from: its class's (`class`, the user's folders: small
 * tanks for the light, `Big` the heavy, `Medium` the medium, `SAU` the SPGs and tank destroyers), unless its chassis,
 * told by its engine, has one of its own (`chassis`). A chassis set without a standing loop of its own takes its
 * class's engine; its tracks are brought to the level of its class's (the recordings were made at different gains).
 * `null`: no tracks (a lorry on wheels), the engine only. The chassis sets are first tries by measurement (dark or
 * bright, how fast the links knock), to be settled by ear on `/sounds.html` (2026-12-09).
 */
export const MOVE_SOUNDS: {
	class: Record<Role, MoveSetId>
	chassis: Partial<Record<Role, Partial<Record<EngineId, MoveSetId | null>>>>
} = {
	class: { light: 'small', medium: 'medium', heavy: 'big', td: 'sau', spg: 'sau' },
	chassis: {
		light: {
			v2: 'tank7', // BT-7: fast, bright links
			praga: 'tank12', // Pz. 38(t)
		},
		medium: {
			hl120: 'tank6', // Pz. III, Pz. IV
			gm6046: 'tank14', // Sherman, Valentine
			hl230: 'tank8', // Panther
		},
		heavy: {
			hl230: 'tank13', // Tiger: bright, interleaved wheels
		},
		td: {
			v2Heavy: 'tank3', // SU-152, ISU-152
			hl230: 'tank10', // Sturmtiger
			porsche: 'tank2', // Ferdinand
			white: 'tank9', // SU-57 on a half-track
			praga: 'small', // Marder III on the light 38(t) chassis
		},
		spg: {
			gazTwin: 'small', // SU-76 on the T-70's chassis
			maybachSix: 'small', // Wespe on the Pz. II's chassis
			opel: 'tank9', // Pz. Werfer on a half-track
			zis: null, // BM-13: a lorry, no tracks
		},
	},
}

const moveRecipes = new Map<string, SoundRecipe | null>()
const meanRun = (r: SoundRecipe) => r.run.reduce((a, t) => a + t.level, 0) / (r.run.length || 1)

/**
 * The movement of a vehicle of `role` with `engine` (`MOVE_SOUNDS`): a recipe made once per pair, its `key` naming it
 * (one voice per key in the mix).
 */
export function moveSoundOf(role: Role, engine: EngineId): { key: string; recipe: SoundRecipe } | null {
	const key = `${role}:${engine}`
	if (!moveRecipes.has(key)) {
		const own = MOVE_SOUNDS.chassis[role]?.[engine]
		const base = MOVE_SETS[MOVE_SOUNDS.class[role]]
		let recipe: SoundRecipe
		if (own === undefined || own === MOVE_SOUNDS.class[role]) recipe = base
		else if (own === null) recipe = { ...base, run: [], squeaks: undefined }
		else {
			const set = MOVE_SETS[own]
			recipe = {
				...set,
				idle: set.idle.length ? set.idle : base.idle,
				runGain: own === 'small' ? 1 : meanRun(base) / meanRun(set),
			}
		}
		moveRecipes.set(key, recipe)
	}
	const recipe = moveRecipes.get(key) ?? null
	return recipe && { key, recipe }
}
