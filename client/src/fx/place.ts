import { AUDIO_FX } from '@game/config'

// What the sounds placed on the map share: where they are, how they are placed and dimmed with distance.

/** Where a sound is on the map; null: in the player's own tank. */
export type At = { x: number; z: number } | null

/** Level, pan and distance of a sound at `at` heard up to `reach` m (`Audio.place`). */
export type Place = (at: At, reach: number) => [number, number, number]

/** Hz the air leaves of a sound `d` m off that is heard up to `reach` m: far sounds lose their crack. */
export function airCutoff(d: number, reach: number): number {
	return 16000 * Math.pow(AUDIO_FX.airFar, Math.sqrt(Math.min(1, d / reach)))
}

/**
 * × as fast as recorded for a thing of `size` (a calibre, a tree's scale) where the recording's is `ref`:
 * (`ref` / `size`) ^ `pitch` within `rate`, ± `vary` at random. A bigger thing sounds lower.
 */
export function rateOf(
	ref: number,
	size: number,
	pitch: number,
	rate: readonly [number, number],
	vary: number,
): number {
	const r = Math.pow(ref / Math.max(0.01, size), pitch)
	return Math.min(rate[1], Math.max(rate[0], r)) * (1 + vary * (Math.random() * 2 - 1))
}
