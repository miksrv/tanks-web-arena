import type { EngineId } from '../../engines'
import type { Role } from '../../types'
import type { SoundRecipe } from '../types'
import type { MoveSetId, MoveSets } from './sets'

// Which vehicle takes which measured set of movement (`sets.ts`, in the sound bank).

export type { MoveSetId, MoveSets }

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

const moveSounds = new Map<Role, Map<EngineId, MoveVoice>>()
const meanRun = (r: SoundRecipe) => r.run.reduce((a, t) => a + t.level, 0) / (r.run.length || 1)

/** The movement of a kind of vehicle: its recipe, and the key naming it (one voice per key in the mix). */
export interface MoveVoice {
	key: string
	recipe: SoundRecipe
}

/** The movement of a vehicle of `role` with `engine` (`MOVE_SOUNDS`), from the bank's `sets`: made once per pair. */
export function moveSoundOf(sets: MoveSets, role: Role, engine: EngineId): MoveVoice {
	let byEngine = moveSounds.get(role)
	if (!byEngine) moveSounds.set(role, (byEngine = new Map<EngineId, MoveVoice>()))
	let voice = byEngine.get(engine)
	if (!voice) byEngine.set(engine, (voice = { key: `${role}:${engine}`, recipe: recipeOf(sets, role, engine) }))
	return voice
}

function recipeOf(sets: MoveSets, role: Role, engine: EngineId): SoundRecipe {
	const own = MOVE_SOUNDS.chassis[role]?.[engine]
	const base: SoundRecipe = sets[MOVE_SOUNDS.class[role]]
	if (own === undefined || own === MOVE_SOUNDS.class[role]) return base
	if (own === null) return { ...base, run: [], squeaks: undefined }
	const set: SoundRecipe = sets[own]
	return {
		...set,
		idle: set.idle.length ? set.idle : base.idle,
		runGain: own === 'small' ? 1 : meanRun(base) / meanRun(set),
	}
}
