#!/usr/bin/env node
// The copies the game builds from a set's recipe, written as WAV files named like the recordings they copy, so the
// copies can be measured the way the recordings were (`scripts/squeak-recipe.mjs <out>`, ffmpeg) and heard outside
// the browser. The game's own code makes them (`client/src/fx/recipeSound.ts`, loaded through Vite): loops on the
// move with their squeaks, as the game plays them. How the copies are compared: `scripts/sound-recipes.md`.
//
//   node scripts/sound-render.mjs small-tanks /tmp/copies [--loops 3] [--plain] [--rate 48000]
//   node scripts/sound-render.mjs Tank_Cannons /tmp/cannons     (a set of measured shots, as measured: `BANK.guns`,
//                                                              and every one-shot of `game/config/worldSound.ts`:
//                                                              ricochets, hits, the radio, the weather… by its refs)
//   node scripts/sound-render.mjs guns /tmp/guns                (every gun's shot as the game plays it: `GUN_SOUNDS`)
//
// `--loops` repeats each loop (2^17 samples) that many times; `--plain` leaves the squeaks out; `--rate` is the
// sample rate, 44100 by default (what is random in a loop depends on it: a browser usually runs at 48000).

import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const [refs, out, ...rest] = process.argv.slice(2)
if (!refs || !out) {
	console.error('usage: node scripts/sound-render.mjs <set> <folder> [--loops N] [--plain]')
	process.exit(1)
}
const loops = rest.includes('--loops') ? Number(rest[rest.indexOf('--loops') + 1]) : 1
const plain = rest.includes('--plain')
const RATE = rest.includes('--rate') ? Number(rest[rest.indexOf('--rate') + 1]) : 44100

// Not the client's own config: its plugins start the dev API (and stop one already running)
const vite = await createServer({
	configFile: false,
	root: resolve(import.meta.dirname, '../client'),
	resolve: { alias: { '@game': resolve(import.meta.dirname, '../game') } },
	server: { middlewareMode: true, hmr: false, ws: false },
	appType: 'custom',
	logLevel: 'error',
})
try {
	const {
		MOVE_SETS,
		loadSoundBank,
		GUN_SOUNDS,
		RICOCHET_SOUND,
		INCOMING_SOUND,
		HIT_SOUND,
		RADIO_SOUND,
		ARMOR_HIT_SOUND,
		WALL_HIT_SOUND,
		FALL_SOUND,
		FIRE_SOUND,
		RAIN_SOUND,
		WINTER_SOUND,
		BIRDSONG_SOUND,
		RELOADED_SOUND,
		WATER_HIT_SOUND,
	} = await vite.ssrLoadModule('@game/config')
	const { takeBuffer } = await vite.ssrLoadModule('/src/fx/recipeSound.ts')
	const { gunShot, shotBuffer, whenSoundBank } = await vite.ssrLoadModule('/src/fx/shotSound.ts')
	// The measured one-shots are in the sound bank, a chunk the game fetches: here, at once
	const bank = await loadSoundBank()
	await new Promise((ready) => whenSoundBank(ready))
	// Enough of a context for the recipes' code: it only asks for buffers
	const ctx = {
		sampleRate: RATE,
		createBuffer: (_channels, length) => {
			const data = new Float32Array(length)
			return {
				length,
				duration: length / RATE,
				getChannelData: () => data,
				copyToChannel: (src) => data.set(src),
			}
		},
	}
	mkdirSync(out, { recursive: true })
	const write = (kind, name, pcm) => {
		const file = join(out, name.replace(/\.\w+$/, '.wav'))
		const ff = spawnSync(
			'ffmpeg',
			['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-c:a', 'pcm_f32le', file],
			{
				input: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength),
			},
		)
		if (ff.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${ff.stderr}`)
		console.log(`${kind.padEnd(5)} ${file}`)
	}
	// A folder may hold two vehicles' sets (`--only` when measuring): all of them are rendered
	const moves = Object.values(MOVE_SETS).filter((r) => r.refs === refs)
	const recipe = moves.length
		? {
				run: moves.flatMap((r) => r.run),
				idle: moves.flatMap((r) => r.idle),
				squeaks: moves[0].squeaks,
			}
		: null
	// Every set measured off this folder (several may share one: the radio, the hits, the fire)
	const sets = [
		...bank.guns,
		bank[RICOCHET_SOUND.set],
		bank[INCOMING_SOUND.set],
		bank[HIT_SOUND.hard.set],
		bank[HIT_SOUND.soft.set],
		bank[RADIO_SOUND.set],
		bank[ARMOR_HIT_SOUND.set],
		bank[WALL_HIT_SOUND.set],
		bank[FALL_SOUND.set],
		await FIRE_SOUND.load(),
		await RAIN_SOUND.load(),
		await WINTER_SOUND.load(),
		await BIRDSONG_SOUND.load(),
		bank[RELOADED_SOUND.set],
		bank[WATER_HIT_SOUND.set],
	].filter((s) => s.refs === refs)
	const shots = sets.length ? { refs, shots: sets.flatMap((s) => s.shots) } : null
	if (refs === 'guns') {
		for (const id of Object.keys(GUN_SOUNDS)) {
			const take = gunShot(id)
			if (take) write('gun', `${id}.wav`, shotBuffer(ctx, take).getChannelData(0))
		}
	} else if (shots) {
		for (const shot of shots.shots) write('shot', shot.file, shotBuffer(ctx, shot).getChannelData(0))
	} else if (!recipe) {
		throw new Error(
			`no recipe in MOVE_SETS, the sound bank or the sounds of worldSound.ts has refs '${refs}', and it is not 'guns'`,
		)
	} else {
		for (const kind of ['run', 'idle']) {
			for (const take of recipe[kind]) {
				const squeaks = kind === 'run' && !plain ? (recipe.squeaks ?? null) : null
				const one = takeBuffer(ctx, take, squeaks).getChannelData(0)
				const pcm = new Float32Array(one.length * loops)
				for (let i = 0; i < loops; i++) pcm.set(one, i * one.length)
				write(kind, take.file, pcm)
			}
		}
	}
} finally {
	await vite.close()
}
