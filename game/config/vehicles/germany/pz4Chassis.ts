import type { RunningGear } from '../../types'
import type { Chassis } from '../parts'

/** The Pz. IV running gear: eight small road wheels a side in pairs on leaf-sprung bogies, four return rollers. */
const PZ4_RUNNING = {
	kind: 'tracks',
	wheels: 8,
	wheelR: 0.23,
	layout: 'paired',
	pairGap: 2.2,
	rollers: 4,
	trackW: 0.4,
	sprocket: 'front',
} satisfies RunningGear

/** The Pz. IV chassis (Pz. IV H, and the J through it): 3.52 m from the first road wheel to the last. */
export const PZ4_CHASSIS = {
	hullL: 5.85,
	hullW: 2.9,
	trackH: 1.12,
	running: { ...PZ4_RUNNING, span: 0.602, shift: 0.033, trackZ: [0.48, -0.446] },
} satisfies Chassis

/**
 * The Geschützwagen III/IV chassis under the Nashorn and the Hummel: a longer, slightly wider hull on the same Pz. IV
 * running gear, the engine moved to the middle.
 */
export const GW34_CHASSIS = {
	hullL: 6.24,
	hullW: 2.95,
	trackH: 1.12,
	running: { ...PZ4_RUNNING, span: 0.564, shift: 0.006, trackZ: [0.442, -0.421] },
} satisfies Chassis
