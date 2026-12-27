# Sound recipes: how a vehicle's sounds are remade from recordings

A guide for the agent remaking the sounds of another vehicle class. It is how the light tanks' movement (`small-tanks`) was made, with what worked, what did not, and how the copies were checked. The game ships no recording: only numbers measured off the recordings, and code that builds the sound from them.

**Status.** Light tanks' movement (`small-tanks`, `MOVE_SOUNDS.light`): done and approved by the user (December 2026); its recordings were deleted afterwards. Gun shots: every gun of the game has its shot (`GUN_SOUNDS`), in the game and on the board; made from `Tank_Cannons` (cannons 40–135 mm, `katusha.wav` for the BM-13), `Launches` (the Pz. Werfer) and `Shots/300mm.wav` (the Sturmtiger); approved by the user (2026-12-09), recordings deleted afterwards. Ricochets: made from `Riccos` (`RICOCHETS`), in the game and on the board; approved by the user (2026-12-09), recordings deleted afterwards. How far each is heard: shots `SHOT_SOUND.reach` (1000 m) > engines `ENGINE_MIX.reach` (180 m) > ricochets `RICOCHET_SOUND.reach` (120 m). Shells coming down (`Trajectory`, `INCOMING`): approved, recordings deleted (2026-12-09). Hits (`Hard`, `Soft`): approved, recordings deleted (2026-12-09). Movement of every class (`Big`, `Medium`, `SAU`, `tank2`…`tank14`, see "Movement of every class" below): made 2026-12-09, approved by the user (2026-12-27). Kept from the old procedural sounds (2026-12-09, the user liked them): the guns and machine guns far beyond the map, the birds leaving their cover and a flight of aircraft overhead (`SOUND_REBUILD.kept`). Made 2026-12-10 with `shot-recipe.mjs` from single recordings in `sound-refs/` (their numbers in `game/config/worldSound.ts`, beside the ricochets, the incoming shells and the hits): a tank's or a tank destroyer's shell going through armour, AP/APCR `armorhit1.wav` or HE `armorhit2.wav` (`ARMOR_HIT_SOUND`, with tones, heard alone: the burst over it is skipped, `CombatFeedback.pierced`; the shot that kills is heard as the vehicle's blast instead; one the armour held with no ricochet still rings with a ricochet's clang; howitzers, rockets and the Sturmtiger only burst); any shell on a building or a bridge, `buildinghit.wav` (`WALL_HIT_SOUND`, with tones); a tree or a pole falling, `falling_tree1.wav` (`FALL_SOUND`, from `Props.onFell`); the nearest fire, `tankfire.wav` (`FIRE_SOUND`, no tones): its 15.6 s made into a loop of the middle, the seam crossfaded (`client/src/fx/fireSound.ts`). The fire's copy has its rare crackles about 3 dB softer than the recording (5 ms levels above 1.5 kHz: 99th percentile −26.1 against −23.6 dB): the bands' 40 ms steps along a long take smooth them; a crackle layer measured apart would bring them back. The radio of a quick command (the Q ring): `Radar03_loop.wav` measured with `shot-recipe.mjs --tones` (`RADIO`, `RADIO_SOUND`), 2026-12-10. The rest are still to be remade (the old procedural sounds are off meanwhile: `SOUND_REBUILD.legacy`).

## Files

| What                                                                                  | Where                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recordings (git-ignored, on the developer's machine only, deleted once a set is done) | `sound-refs/<set>/`: `cycle*` loop on the move, `ideal*` loop standing, `start*` moving off, `stop*` stopping                                                                                                          |
| Recipe of a set (loops)                                                               | `game/config/sounds/<set>.ts` (a vehicle's movement: `sounds/move/<set>.ts`, `--move`; the light tanks' are `smallTanks.ts`), made by `scripts/sound-recipe.mjs`                                                       |
| Squeaks of the running gear                                                           | `game/config/sounds/<set>Squeaks.ts`, made by `scripts/squeak-recipe.mjs`, linked as `squeaks` in the set's recipe                                                                                                     |
| Types (every field explained)                                                         | `game/config/sounds/types.ts`                                                                                                                                                                                          |
| Builds a take                                                                         | `client/src/fx/recipeSound.ts` (`takeBuffer`; with `squeaks` it lays them over a loop on the move)                                                                                                                     |
| Builds a squeak                                                                       | `client/src/fx/squeakSound.ts`                                                                                                                                                                                         |
| Plays movement in the game                                                            | `client/src/fx/moveSound.ts`; which vehicle uses which set: `MOVE_SOUNDS` in `game/config/sounds/move/index.ts`; the sets themselves: `move/sets.ts`, loaded with the sound bank (`sounds/bank.ts`), not with the page |
| Copies as WAV files, outside the browser                                              | `scripts/sound-render.mjs`                                                                                                                                                                                             |
| Recordings beside copies, in numbers (levels, bands, pulsing)                         | `scripts/sound-compare.mjs`                                                                                                                                                                                            |
| Sound board (dev server, `/sounds.html`)                                              | `client/src/dev/soundBoard.ts`; recordings and the squeak section (`?squeaks`) in `client/src/dev/squeakBoard.ts`                                                                                                      |

## Steps for a new set

1. Put the recordings in `sound-refs/<set>/`, named by kind (see the table). Mono or stereo, any format ffmpeg reads.
2. Measure the loops and one-shots:
   `node scripts/sound-recipe.mjs sound-refs/<set> NAME --move > game/config/sounds/move/<set>.ts`
   (`--f0 lo-hi` if the engine's firing rate is outside 18–30 Hz.) Re-running overwrites hand tuning: tune only after the last run.
3. Measure the squeaks:
   `node scripts/squeak-recipe.mjs sound-refs/<set> NAME_SQUEAKS > game/config/sounds/<set>Squeaks.ts`
   and link it in the set's recipe: `squeaks: NAME_SQUEAKS`.
4. Take the squeaks' lines out of the loops' `rings` (see "Squeaks" below), with a comment saying which and why.
5. Put the set into `MOVE_SETS` and choose who takes it in `MOVE_SOUNDS` (both `game/config/sounds/move/index.ts`).
6. Check by numbers (below), then let the user listen on `/sounds.html` (with `?squeaks` while the squeaks are being made), and then in the game: the mix there is not the board's.
7. Once the user approves, they may delete the recordings (see "After a set is done").

## What the measurement keeps

`sound-recipe.mjs` (comments at its top): per recording `level` (RMS), engine `f0` with `harmonics` and their `phases`, the rest as `noise` (RMS and spectrum every 1/48 octave), `rings` (narrow steady lines over the noise), `beat` (how the noise over 700 Hz pulses: rate and the shape of one pulse, the recording folded over itself period by period). Only the loops are measured: a recording of moving off or stopping is skipped (the game plays none).

`squeak-recipe.mjs`: a squeak is a short tonal whistle, a narrow line 20–60 ms long (up to ~140 ms), its pitch wandering a little, that stands out of its surroundings. Found in a short-time spectrum (1024-sample Hann window, hop 128 = 2.9 ms, 800–8000 Hz): a point is a squeak where it is ≥14 dB over the median level of its frequency over the whole recording and ≥14 dB over the frame's own neighbourhood (6–20 bins away). Each one is followed back and on while it stays ≥4 dB over the median, never into a squeak already kept. Kept per squeak: pitch and amplitude every 2.9 ms (amplitude as a share of the recording's RMS: a sine of amplitude A peaks at A·N/4 in the Hann window), and `width`, how much wider its line is than a pure tone (a rough squeak). `rate` is how many were found a second.

## How the copies are built

- A loop (`recipeSound.ts`): the harmonics as sines in their phases; the noise shaped to its spectrum with random phases, rings as narrow peaks in it, the part over `beat.from` multiplied by the beat; 2^17 samples, every part fitting a whole number of times, so it repeats without a seam.
- A squeak (`squeakSound.ts`): a sine following the measured pitch and amplitude track, 5 ms rise and fall; for a rough one the pitch trembles (noise through a one-pole filter as wide as `width`, spread `width/2`).
- In the game the squeaks are a layer of their own over the tracks (`MoveSound`): as fast as the tracks, `MOVE_SOUND.tracks.squeaks` dB louder (6: the game's engine layer over the tracks hides them more than in the recording), on a loop of `squeakLoop` s so the two loops do not repeat together. The board's «Звук» lays them into the loop at the recording's level.
- Squeaks over a loop on the move: picked at random (never one twice running), at uneven times (gaps 0.3–1.7 × `1/rate`: exponential gaps left one loop with a third of its squeaks), wrapping into the loop's start. The loop then plays faster with speed in the game, the squeaks with it.

## How the copies are compared

**By ear (the user).** `/sounds.html` on the dev server. «Движение: звуки» and «Выстрелы: звуки»: each copy («Звук») with the recording beside it («Образец», shown only while the recording is in `sound-refs/`), 4 s each for movement. «Скрипы» (only at `/sounds.html?squeaks`: shown while a set's squeaks are being made, hidden once the user is happy with them): each squeak found, as a piece of the recording around it («Образец»), the same through a band-pass on it («Только скрип»), the copy alone («Копия») and over the copy of the loop («Копия в шуме»); every button plays 4 s, repeating the piece (one short squeak cannot be judged). The user marks «норм» or writes a note per row and pastes the list («Скопировать замечания») into the chat.

**By numbers (the agent), before asking the user to listen.** Render the copies and measure them like the recordings:

```bash
node scripts/sound-render.mjs <set> /tmp/copies --loops 3      # every take as WAV, the loops 3 times over
node scripts/sound-compare.mjs sound-refs/<set> /tmp/copies    # levels, bands and pulsing, recording beside copy
node scripts/squeak-recipe.mjs /tmp/copies X                   # squeaks found in the copies: rate, amplitudes
```

- Squeaks: compare `rate` and the sorted peak amplitudes (`max(amp)` of each) of the copies against the recordings. For `small-tanks`: recordings 2.28/s, peaks 1.03 0.84 0.45 0.33…; copies 2.47/s, peaks 1.19 0.94 0.85 0.42… (before three clean tones were taken out by ear; after it the copies measure 1.35/s, and that is fine: the strongest are what the script finds first).
- Levels (`sound-compare.mjs`): RMS and band levels (60–300, 300–1000, 1000–3000, 3000–8000 Hz, dB under the total) of the steady middle must stay within ~0.5 dB of the recording, or the background the user liked has changed.
- Pulsing (`sound-compare.mjs`): the envelope of a band (2 ms frames), its modulation power in 2–6, 6–12, 12–20, 20–40 Hz. Irregular events (squeaks, knocks, rattle) show up here and not in the band levels.
- Pictures: `ffmpeg -i x.wav -lavfi "aformat=channel_layouts=mono,showspectrumpic=s=1600x800:legend=1:fscale=lin:start=300:stop=8000:scale=log:color=intensity" x.png`, the recording and its copy side by side, then read the PNGs. This is how the squeaks were seen to be tonal lines, not bursts of hiss.
- Squeak synthesis on its own: lay each measured squeak into the plain copy (`--plain`) at its own time and run `squeak-recipe.mjs` over it: pitch must match, amplitude within ~1.5 dB (it comes out ~1 dB low: the 23 ms window smooths a short squeak twice, once measuring, once re-measuring).

- Which squeaks a loop holds (to find one the user hears repeating): put a `console.log` of the squeak in `laySqueaks` for a moment and run `sound-render.mjs` with `--rate 48000` (and 44100): what is random in a loop depends on the sample rate.

Keep throwaway analysis scripts in the session's scratch folder, not in the repository.

## After a set is done

The user deletes the recordings from `sound-refs/<set>/`. Nothing in the game needs them. Keep `refs` and every `file` in the recipes: a take's `file` seeds its random parts (the noise's phases, which squeaks fall where), so taking it out or renaming it changes the approved sound; it also names the take on the board. The board hides «Образец» and «Только скрип» of a recording that is gone; the copies still play. Measuring the set again would need the recordings back.

## Lessons from `small-tanks`

- The user hears what the average misses. Band levels and the beat's folded pulse matched while the squeaks were "almost inaudible": folding over a period averages irregular events away.
- Squeaks are tonal. Bursts of band-limited noise in their band (tried first) sounded worse than nothing and were reverted.
- A loop measured as steady turns its squeaks into steady `rings` and a raised noise floor at their pitches (here 4118–4134 Hz in `cycle1`, 3343 and 3591 in `cycle2`, 942 and 3526 in `cycle3`). Those rings must go out of the loop when the squeaks are laid over it, or the squeaks drown and a faint steady whistle stays.
- Laid squeaks overlap and some sink into the noise: lay them at a higher `rate` than found (3/s for 2.28/s found) so the copies measure like the recordings.
- Check in the game too: squeaks that matched the recording on the board were almost inaudible in a battle (the engine layer masks them), and needed +6 dB there.
- A squeak that stands out (a clean high tone) is heard as a beep once it comes back in a loop, worst twice running: `cycle1.wav` at 1.367 s (4.1 kHz), `cycle2.wav` at 1.324 s (3.6 kHz) and `cycle3.wav` at 0.705 s (4.05–4.5 kHz) were taken out for that (all clean tones, `width` 0, over 3.5 kHz: for a new set, consider leaving such ones out from the start), and `laySqueaks` never lays one squeak twice running. When the user hears a repeating tone, list which squeaks the loop holds (the loop depends on the sample rate: check 48 and 44.1 kHz) and find it there.
- Only change what the user flagged; they judge the background separately and keep what they called fine.
- `idle` (`ideal2`): its rattle was a little quiet; `bursts` (noise bursts in 150–1500 Hz, 12/s, +5 dB) fixed it. For rattles noise bursts are right; for squeaks they are not.

## Gun shots

The shot belongs to the gun, not the vehicle (`GunDef.sound`): a vehicle given another gun sounds like that gun.

| File                                           | What it is                                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `scripts/shot-recipe.mjs`                      | Measures a folder of shots into a recipe (`ShotRecipe`)                                        |
| `scripts/shot-compare.mjs`                     | Recordings beside rendered copies in numbers: RMS, peak, band levels, the first 60 ms          |
| `game/config/sounds/cannons.ts`, `launches.ts` | The measured sets (generated; `CANNONS`, `LAUNCHES`)                                           |
| `game/config/sounds/gunSounds.ts`              | `GUN_SOUNDS`: per gun, the recording and the calibre (the sets: `BANK.guns`, `sounds/bank.ts`) |
| `game/config/guns.ts`                          | `GUNS` keys are the gun sound ids; `howitzer`, `rockets`, `rocketMortar` take the id first     |
| `game/config/sound.ts`                         | `SHOT_SOUND`: reach, level, loudness by calibre, salvo level, scaling exponents                |
| `client/src/fx/shotSound.ts`                   | `ShotMaker` (builds a shot step by step), `scaleShot`, `gunShot(id)`, `shotBuffer`             |
| `client/src/fx/gunShots.ts`                    | Plays shots in the game: made between frames as soon as a gun is in the battle, then fired     |
| `client/src/dev/shotBoard.ts`                  | Board section «Выстрелы: образцы и копии», one row per gun                                     |

### A new gun

1. Add it to `GUNS` (or give its factory call a new id) and to `GUN_SOUNDS`: the type checker asks for every one.
2. In `GUN_SOUNDS` pick the recording of its calibre, else the nearest (`cannon(label, caliber, recordingCaliber)`): a recording of another calibre is scaled to the gun (`scaleShot`: × (gun / recording)^0.5 as long and the spectrum × (gun / recording)^0.5 lower). Rocket launchers use `launch(label, caliber, file)` and are not scaled.
3. A recording that is not measured yet: put the folder under `sound-refs/`, `node scripts/shot-recipe.mjs sound-refs/<folder> <EXPORT> ['regular expression of file names to keep'] > game/config/sounds/<name>.ts`, add the export to `BANK.guns` (`game/config/sounds/bank.ts`) and its `refs` beside `GUN_SOUNDS`. The sets now: `node scripts/shot-recipe.mjs sound-refs/Tank_Cannons CANNONS 'TCannon|katusha'` `node scripts/shot-recipe.mjs sound-refs/Launches LAUNCHES Nibelwerfer` and `node scripts/shot-recipe.mjs sound-refs/Shots SHOTS '^300mm'` (the Sturmtiger).
4. Listen on the board, compare by numbers (below), then in the game.

### Method

- Kept per shot: the level of 28 bands a third of an octave apart (31.5 Hz up, `SHOT_GRID`) at `shotTimes(length)` (every 1 ms for 20 ms, 4 ms to 0.1 s, 10 ms to 0.5 s, 40 ms after), dB of full scale, each read as the RMS over its own step and over two of the band's periods at least; `head`, the broadband level every 1 ms for the first 0.1 s; `ceiling`, where the recording is cut off.
- Built: white noise split into the same bands (power-complementary cosine hand-over, the same `bandShare` in script and client); each band measured exactly as the script measured the recording and scaled point by point to it (a ratio, so whatever the noise does the copy measures like the recording); the sum brought to `head` ms by ms; then cut at `ceiling` and brought to the recording's RMS (`rms`), found in a few rounds because the cut takes some of it back. One step per band, so the game makes a shot in pieces of 5–15 ms between frames (about 0.1 s at once).
- Checked: `node scripts/sound-render.mjs Tank_Cannons /tmp/cannons` (the measured set; `guns /tmp/guns` renders every gun as the game plays it), 32-bit float WAV so nothing over full scale is hidden; then `node scripts/shot-compare.mjs sound-refs/Tank_Cannons /tmp/cannons ['regex']`: RMS (within 0.1–1 dB), per band and point the dB difference (~3–4 dB is the floor: two noises with one envelope differ that much), the first 60 ms broadband in 3 ms steps (within 1–2 dB). The moment of the peak is no measure: in a clipped or flat recording it is any sample.

### Lessons

- Most shot recordings are hard-clipped at full scale through the blow (up to 14 % of the samples): that is part of their punch, so the copy is cut at the same `ceiling`.
- A single pulse at the blow (tried for a sharper blow) made peaks of 6–9 × full scale: the blow is 20–40 ms of dense noise, not a click.
- Split into bands, a blow spreads before its own start (noise under the silence before it): `head` puts the silence and the rise back.
- Rocket launches are noise without a tone too (a long roar), the same method fits them. Their level flutters fast, which spreads each band over its neighbours: the bands added up came out 2 dB too loud (cannons 0.5–1 dB), hence the final `rms` fit. A second per-band fitting pass did not help: the excess appears only when the sum is split into bands again.
- The board shows «Образец» only for a gun with a recording of its own calibre: a borrowed one is not the gun's sound.
- Flamethrowers (`Tank_Cannons/Flamethrower*`) are not guns of the game: not measured.

## Ricochets

A ricochet is a shot's blow and tail of noise with tones over it: the shell whirring off and the plate ringing, narrow lines whose pitch slides down (in `Riccos`: 900 → 340 Hz in 0.25 s, or 740 → 570 Hz held for 1.4 s). Third-octave bands alone lose them, so they are measured with the shot method plus tones.

| File                              | What it is                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `game/config/sounds/ricochets.ts` | `RICOCHETS`, made by `node scripts/shot-recipe.mjs sound-refs/Riccos RICOCHETS '' --tones`          |
| `game/config/worldSound.ts`       | `RICOCHET_SOUND`: which set, reach, level, pitch rolled per ricochet and set by the shell's calibre |
| `client/src/fx/ricochets.ts`      | Plays them in the game: all made between frames as the battle starts, one at random, never twice    |
| `client/src/dev/shotBoard.ts`     | Board section «Рикошеты: звуки» (Ricochets: sounds), recording beside copy                          |

- `--tones` (`shot-recipe.mjs`): a line standing 12 dB over its frame's neighbourhood (2048-sample Hann window, hop 256 = 5.8 ms, 150–8000 Hz) starts a tone, followed while it stands 6 dB over it, kept if 50 ms or longer: its pitch and level every 5.8 ms (`ShotTone`). Each tone's power is taken out of the bands it falls in (never under 5 % of the band), so the bands keep only the noise.
- The copy (`ShotMaker`): the bands as for a shot, then each tone a sine following its pitch and level, 10 ms rise and fall at its ends, then `head`, `ceiling` and `rms` as for a shot.
- Checked: `node scripts/sound-render.mjs Riccos /tmp/riccos`, `node scripts/shot-compare.mjs sound-refs/Riccos /tmp/riccos` (RMS within 0.1 dB, bands ~4 dB, the blow within 1–2 dB), and the tones found again in the copies: `node scripts/shot-recipe.mjs /tmp/riccos X '' --tones` (the main tones come back at their pitch and level, ±1 dB). The noise around the tones is a little denser in the copies than in the recordings (a band's noise is spread evenly over its third of an octave), so the tones stand out a little less.

## Shells coming down

The whistle of a shell before it lands, only for fire that is not direct (the user's decision, 2026-12-09): an SPG's howitzer shell (`messilesTr01–03`, `cannonTr08`) and a rocket launcher's rockets and the Sturmtiger's rocket mortar round (`cannonTr09`, `cannonTr10`), as the user assigned them. Direct fire has none, whatever its calibre.

| File                             | What it is                                                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `game/config/sounds/incoming.ts` | `INCOMING`, made by `node scripts/shot-recipe.mjs sound-refs/Trajectory INCOMING '' --tones --cut`              |
| `game/config/worldSound.ts`      | `INCOMING_SOUND`: which recording for which kind, reach and level (the SPG's heard farther, the rockets louder) |
| `client/src/app/incoming.ts`     | `IncomingShells`: looks ahead along each shell's path for where it passes closest to the ear, and when          |
| `client/src/fx/incomingSound.ts` | Plays a whistle timed to end as the shell gets there (later or part-way when its length is not the time left)   |
| `client/src/dev/shotBoard.ts`    | Board section «Подлёт снарядов: звуки» (Shells coming down: sounds)                                             |

- The recordings end in a moment of silence and the first ms of the burst: `--cut` keeps them up to that silence (the last 5 ms frame under −65 dB in their last 30 %), so the copy ends where the shell lands. Compare with `node scripts/shot-compare.mjs sound-refs/Trajectory /tmp/inc '' --cut`.
- A shell is heard once: each frame a shell not yet heard is followed ahead (gravity only, as `Shells.update`) for as long as the longest whistle; when its closest point to the ear (2 m over the ground) or where it meets the ground falls within that time, it is heard if that point is within reach, else let go. At most `voices` at once (a salvo).

## Hits

Where a shell lands or strikes: a vehicle, the ground, a building (every `Shells.onImpact`), but not a ricochet, which has its own sound (`CombatFeedback` skips the impact right after a ricochet's `onTankHit`). Two sets, by the gun (`hitKind`): `Hard` for SPGs, rocket launchers and the Sturmtiger, `Soft` for the tanks' guns. Explosions are noise without tones: the shot method as it is.

| File                                             | What it is                                                                                      |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `game/config/sounds/hardHits.ts`, `softHits.ts`  | `HARD_HITS`, `SOFT_HITS`: `node scripts/shot-recipe.mjs sound-refs/Hard HARD_HITS` (and `Soft`) |
| `game/config/worldSound.ts`                      | `HIT_SOUND` (the calibre each set is taken as, reach, level, scaling), `hitKind`                |
| `client/src/fx/hitSounds.ts`, `fx/takePlayer.ts` | Plays them: one at random, never twice running, at the speed that fits the gun's calibre        |
| `client/src/dev/shotBoard.ts`                    | «Попадание» (Hit) in each gun's row of «Орудия: выстрел и попадание» (Guns: shot and hit)       |

- A gun of another calibre than its set's (`HIT_SOUND.hard.caliber` 150 mm, `soft.caliber` 76 mm) gets the recording played × (set's / gun's)^`scale` as fast: lower and longer for a larger one, the way `scaleShot` makes a shot (pitch and time by the same 0.5); kept within `rate`. Done by the playing speed, not by making a copy per gun: a 4 s hit takes ~0.3 s to make, too much for every gun of a battle.
- Loudness by the gun's size as a shot's (`size`). Heard up to 600 m: closer than the shots, farther than the engines.

## Movement of every class

The user's folders (2026-12-09): `Big` the heavy tanks, `Medium` the medium, `SAU` the SPGs and tank destroyers (`small-tanks`, done before, the light), and `tank2`…`tank14` of unknown vehicles. `Big` also held a second vehicle, `T35_*` (`--only '^T35_'`), measured and later removed, unused.

- Every folder is measured into `game/config/sounds/move/<set>.ts` and named in `MOVE_SETS` (`game/config/sounds/move/sets.ts`).
- `MOVE_SOUNDS` picks a vehicle's set: its class's (`class`), unless its chassis, told by its engine (`EngineId`), has one of its own (`chassis`); `null` is no tracks (the BM-13 lorry). One voice per class and chassis (`moveSoundOf`, key `role:engine`).
- A chassis set without a standing loop of its own takes its class's engine; its tracks are brought to the level of its class's (`SoundRecipe.runGain`: the recordings were made at different gains, 0.08–0.33 RMS).
- The chassis sets are first tries by measurement (dark or bright, how fast the links knock: band levels, the envelope's strongest pulse), not by ear; the user has approved them (2026-12-27). They are heard on `/sounds.html` («Движение (новые звуки)» (Movement, new sounds), a row per class and chassis with its vehicles). `tank4`, `tank5`, `tank11` and `t35` were measured but not used, and removed (2026-12-10).
- `Big` and `Medium` squeak much more than the light tanks (8 and 12.6 a second, peaks over the recording's RMS). Their own squeaks were measured and laid first (`BIG_SQUEAKS`, `MEDIUM_SQUEAKS`, removed since), and the rings at their pitches taken out of the loops; in a battle they were too high and too loud, so the heavy and medium tanks now squeak as the light ones do, 1.3 × as often (the user, 2026-12-10).

A vehicle going up (`TANK_BLAST_SOUND`, 2026-12-10): the hits' bursts, `Soft` as for a 100 mm shell × the vehicle's size, and `Hard` after it when its ammunition goes up; the shot that killed it is heard as this, not as `armorhit`. The movement recipes keep only their loops (`idle`, `run`): their measured `start` and `stop`, never played, were cleared out of the build.

A shell in water (`explwaterfar1.wav`, `WATER_HIT_SOUND`, with tones, 2026-12-10): any shell, in place of its burst; the copy's highs are about 6 dB off (bands 4.3 dB on average).

### Weather beds

The rain (`rain01`…`rain05.wav`, `RAIN_SOUND`) on a map where it rains and the winter (`winter/*.wav`, `WINTER_SOUND`) on a winter map, 2026-12-10: measured with `shot-recipe.mjs` (no tones) and played by `client/src/fx/weatherBed.ts`, one recording at random after another, the ends trimmed and the next fading in over the last seconds of the one before. The recipes are fetched (each a chunk of its own: `LazyRecipe`, `lazyRecipe` in `client/src/fx/shotSound.ts`) and made only when the map needs them; the birds and the fire likewise. Every other one-shot recipe is in the sound bank (`game/config/sounds/bank.ts`, `BankSet` keys in the configs, `soundBank`/`bankTakes` in `shotSound.ts`): one chunk fetched after the page; a new one-shot set goes there. Each recording is brought to its set's mean RMS (they were 8 to 10 dB apart). Birds singing (`sound-refs/Ambient/*.wav`, single calls of 0.3 to 2.2 s, measured with `--tones`; `BIRDSONG_SOUND`, `client/src/fx/birdSong.ts`): in spring, summer and autumn with no rain or snow, a call every 2 to 7 s somewhere 25 to 110 m around the listener; in fog 2.5 × as seldom and half as loud (`birdsongShare`).

- Measured: levels and bands of every copy within ~1 dB of its recording; the pulsing of 1.5–6 kHz in `Medium` 2–6 dB under the recordings even with the squeaks (it was 6–12 without).

## What is remade, and where it is

Gun shots (`GUN_SOUNDS`, `client/src/fx/gunShots.ts`), ricochets (`RICOCHET_SOUND`, `fx/ricochets.ts`: the shot method plus tones, `shot-recipe.mjs --tones`), shells coming down for SPGs, rocket launchers and the Sturmtiger only (`INCOMING_SOUND`, `app/incoming.ts`, `fx/incomingSound.ts`), hits (`HIT_SOUND`, `fx/hitSounds.ts`: `Hard` for SPGs, rocket launchers and the Sturmtiger, `Soft` for the tanks, scaled to the calibre), shells going through armour, striking buildings, trees falling and a fire (`game/config/worldSound.ts`, `fx/worldHits.ts`, `fx/fireSound.ts`), the radio of a quick command (`RADIO_SOUND`), the rain, the winter and birds singing (`RAIN_SOUND`, `WINTER_SOUND`, `BIRDSONG_SOUND`; `fx/weatherBed.ts`, `fx/birdSong.ts`) and movement of every vehicle (`MOVE_SOUNDS` in `game/config/sounds/move/index.ts`: a set per class, some chassis their own, by the engine; played by `fx/moveSound.ts`: the engine always, its revs following throttle, speed and turns; the tracks over it with the speed).

Until a group is remade its old procedural sounds are off (`SOUND_REBUILD.legacy`, `game/config/sound.ts`).

## Music

Two recordings made with Suno (`client/src/assets/music/`, played by `client/src/fx/music.ts`): AAC in `.m4a`, because Suno's own `.m4a` is Opus, which Safari does not decode:

```bash
ffmpeg -i in.m4a -c:a aac_at -b:a 112k -movflags +faststart out.m4a
```
