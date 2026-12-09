import type { RunningGear } from '../../types'

/**
 * The Pz. II running gear under the Pz. II C and the Wespe: five road wheels a side on quarter-elliptic leaf springs,
 * the drive sprocket at the front. Each vehicle sets where the wheels stand along its hull and its return rollers.
 */
export const PZ2_RUNNING = {
	kind: 'tracks',
	wheels: 5,
	wheelR: 0.27,
	trackW: 0.34,
	leafSprings: true,
	sprocket: 'front',
} satisfies RunningGear
