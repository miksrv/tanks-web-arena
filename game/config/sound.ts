// The sound's numbers: the shots (`SHOT_SOUND`, from recordings: `GUN_SOUNDS`), movement (`MOVE_SOUND`) and the mix.
// Hits, the world and the weather are in `worldSound.ts`.

/** How the engines of the tanks around the listener are mixed. */
export const ENGINE_MIX = {
	voices: 3, // nearest running engines heard besides the listener's own
	reach: 180, // m
	// Another vehicle as far as this from the listener is as loud as the listener's own; farther, it falls by 6 dB
	// with every doubling of the distance (and fades out over the last quarter of `reach`)
	near: 10, // m
	level: 0.9, // against the listener's own engine
}

/** How the report of a gun and the blast of a vehicle come to the listener. */
export const GUN_SOUND = {
	sound: 340, // m/s: distant shots and explosions are heard this late…
	maxLag: 1.6, // …but never later than this, s
	blastHp: 760, // a vehicle of this many hit points goes up with the reference blast; a heavier one lower and louder
}

/**
 * The music (the only recorded sound in the game, `client/src/assets/music/`): a loop in the garage, and a piece
 * as long as the count before a battle (`MATCH.countdown`), played while the camera flies in to the tank.
 */
export const MUSIC = {
	garage: 0.45, // level of the garage's loop
	countdown: 0.8, // level of the count's piece
	fade: 0.6, // s: the garage's loop fading in (out: with the screen into black, `HUD.transition.out`)
	retry: 0.5, // s before a refused start of the garage's loop is tried again
	garageStart: 3, // s into the garage's piece where its first play starts: it opens with three seconds of near silence
	/** s left of the count when the battle's own sounds start to rise (silent before it), full when the battle starts */
	worldFrom: 2,
}

/**
 * The player's cues with no recording to be made from yet (`cueSounds.ts`: the kits, the reticle, a click, the sixth
 * sense, the fire alarm): synthesised, and off until they have one.
 */
export const SYNTH_CUES = { on: false }

/**
 * How a gun's shot is played (`GUN_SOUNDS`, `Audio.gun`): heard up to `reach` m, as loud as `level` × the size of
 * the gun (`size`: from `size[0]` for the smallest to 1 at `size[1]` mm and on). A rocket of a salvo is brought to
 * `salvo` dB RMS whatever its recording's level (the launch recordings differ by 9 dB, and a salvo's rockets follow
 * each other): a little under a heavy hit (`HIT_SOUND`), so a salvo never drowns the bursts around the listener.
 * A recording of another calibre than the gun's is scaled (`scale`): × (gun / recording)^`time` as long, and its
 * spectrum moved down by × (gun / recording)^`pitch` (a larger gun is lower and longer).
 */
export const SHOT_SOUND = {
	reach: 1000,
	level: 0.6, // 1 until the playtest of 2026-12-09: the shots drowned the background (the war beyond the map, the engines)
	size: [0.55, 85] as const,
	salvo: -16,
	scale: { time: 0.5, pitch: 0.5 },
}

/**
 * How a vehicle's movement is played from its recipe, in two layers. The engine (the idle recording) runs all the
 * time: an open throttle, the speed and a turn on the spot raise its revs (pitch and level), and they fall back as the
 * vehicle stops. Over it the tracks (the run recording): silent standing, heard from the first metre, their beat and
 * level rising with the speed, and running in a turn on the spot too. Shares of speed are of the vehicle's top speed.
 */
export const MOVE_SOUND = {
	level: 0.3, // the whole, × the recordings' own level, in the mix (0.45 until the heavy and medium sets came in)
	engine: {
		level: 1.3, // × `level`
		pitch: [1, 1.7] as const, // at idle and at full revs, × the recording
		gain: [1, 1.5] as const, // its level at idle and at full revs
		spool: [0.35, 0.8] as const, // s: how fast the revs climb and fall back
		// What raises the revs, each as a share of full revs: an open throttle, the speed, a turn on the spot
		revs: { throttle: 0.55, speed: 0.6, turn: 0.6 },
	},
	tracks: {
		level: 1, // × `level`
		// The links' beat at a crawl and at top speed, × the recording: kept narrow, as it moves the ringing steel too
		pitch: [0.85, 1.05] as const,
		gain: [0.35, 1] as const, // their level at a crawl and at top speed (silent standing)
		turn: 0.4, // a turn on the spot runs the tracks as at this share of top speed
		turnRate: 0.6, // rad/s of hull turn that is a full turn on the spot
		follow: 0.12, // s: how fast they follow the speed
		// dB the squeaks are raised over the tracks in the game: the engine's own layer over them hides them more than
		// in the recording, where the engine is inside the same sound
		squeaks: 6,
		squeakLoop: 5.3, // s of squeaks before they repeat: not the tracks' loop, so the two do not repeat together
	},
	own: 0.04, // every vehicle's pitch of its own, ± (two of one kind are not one sound twice)
	/**
	 * The turret's traverse drive, made, not measured (no recording yet; the old sound's recipe, 2026-12-10): the
	 * motor's hum, a sawtooth at `hum` Hz by the vehicle's class (a heavy turret lower) through a band at × `band`, and
	 * the whine of the gears, noise in a band at `whine` Hz (× `q`); × `level` and the share of top traverse speed, its
	 * pitch from `pitch[0]` to `pitch[1]` × with it; `follow` s to follow.
	 */
	traverse: {
		level: 0.3, // × `level` (0.06 until 2026-12-10: barely heard under the engine)
		hum: { light: 150, medium: 125, heavy: 100, td: 115, spg: 130 } as Record<string, number>,
		band: 4.4,
		whine: 1900,
		q: 3,
		whineLevel: 0.6, // × the hum's
		pitch: [0.85, 1.15] as const,
		follow: 0.06,
	},
}
