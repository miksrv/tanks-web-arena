import type { Superstructure } from '../parts'

/**
 * The casemate of the SU-152 and ISU-152 over the front of the hull, a little back from the nose: the front plate
 * rises steeply, the roof runs back to the middle of the hull, the rear plate is upright; the 152 mm ML-20S sits low in it. Each vehicle
 * sets its length and place for its hull (`tL`, `tZ`), its height and its cupola.
 */
export const CASEMATE_152 = {
	turret: false,
	openTop: false,
	turretLook: {
		kind: 'welded',
		outline: [
			[0, 0],
			[1, 0],
			[0.9, 1],
			[0.02, 1],
		],
		roofW: 0.8,
		mountY: 0.43,
	},
} satisfies Pick<Superstructure, 'turret' | 'openTop' | 'turretLook'>
