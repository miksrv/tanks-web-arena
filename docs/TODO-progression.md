# Career and progression (TODO)

Deferred: of what is here the player's rank, the vehicles' own levels with their tuning and the vehicle lines are in the game (`docs/mechanics/match.md`); the lines there, not the draft below, are the ones played. Ideas and decisions from the discussion of 2026-12-06; this replaces the earlier World of Tanks style plan (stock modules, repairs and income by tier). To continue.

## Principles

1. **Quick play stays the core.** Every player has a choice of vehicles from the first battle; progression is for those who want it.
2. **Every upgrade is a trade-off, never a pure plus.** A crew skill, a piece of equipment, a consumable loadout: each gives something and takes something. There is always a choice and always a price. One vehicle becomes a sniper, the same vehicle in another build a brawler.
3. **Unobtrusive.** No streaks that burn, no "today only", no pop-ups on entry. One battle a day is enough to keep up.
4. **No power for money.** The currency buys looks and convenience; vehicles open with experience.
5. **Layers.** Each step is a release of its own and the game is whole after any of them.

## One garage, base vehicles open

- One garage for local and network battles; both count (as the statistics do now).
- About 10 **base vehicles** per side are open to everyone, all classes among them.
- The rest open by playing: each vehicle earns its own experience, which opens the next vehicle of its line. No stock modules: a new vehicle is ready as it comes.
- Exclusive vehicles (the KV-1 (r) as a trophy, later ones) for achievements.
- The matchmaker is untouched: it already picks bots by `rating`, so a vehicle further up its line meets stronger opponents.

A draft of the lines (vehicles added since have no place in it yet: BT-7, T-28, Valentine, M17, KV-1S, Pz. 38(t), Pz. IV G and J, StuG III F, Wirbelwind):

| USSR                                   | Germany                                     |
| -------------------------------------- | ------------------------------------------- |
| T-60 → T-70                            | Pz.II C → Luchs                             |
| **T-34-76** → T-34-85                  | **Pz.III J** → Pz.IV H → Panther            |
| **KV-1** → KV-2 / IS-2 (a fork)        | **Tiger** → Sturmtiger                      |
| **SU-85** → SU-100                     | **StuG III** → StuH 42                      |
| **SU-152** → ISU-152                   | **Marder III** → Nashorn → Ferdinand        |
| **SU-76M** → SU-122                    | **Wespe** → Hummel                          |
| T-48, Sherman, BM-13 (each on its own) | Panzerwerfer (on its own); KV-1 (r): trophy |

## Guests and accounts

- A guest plays every base vehicle with the default loadout. A guest has no garage settings: no equipment, no consumable choice, no skins.
- A guest's experience is still counted (in the API, as the statistics are). On registering, everything it earned opens at once ("4 200 XP banked: T-34-85 is open"). An honest reason to register; nothing is lost.
- The garage may show a lock on a vehicle further up a line: «Зарегистрируйтесь — опыт уже копится» (Register: your experience is already being banked). Quietly, no pop-up.

## Currency

- Name: «Снабжение» (Supplies). The supply stations in battle are renamed «Полевой склад» (Field depot) to free it.
- Earned per battle, spent on what gives no power: skins, inscriptions, emblems, crew retraining, the hangar's decorations. Not on vehicles, not on repairs or shells.

## Skins (procedural, no files)

- Camouflages: winter whitewash, the German three-tone, Soviet green with patches, desert. A palette and a pattern in the shader or the vertex colours.
- Inscriptions on the turret: «За Родину!», «Беспощадный», tactical numbers, German-style names.
- Kill rings on the barrel, growing by themselves: prestige without power.
- Unit emblems, stars and crosses of different patterns.
- The hangar: flags, posters, lighting.

## Boosts

- **First battle of the day**: ×2 experience and currency. A battle, not a win.
- **Rested bonus**: every missed day banks extra experience, up to a cap (about 3 days). Coming back after a week, the first battles go faster. It rewards returning and never punishes a break.
- **2–3 light daily tasks**, optional: "1000 damage in a TD", "spot 5 enemies". They also nudge the player to try other classes.

## Crew: one slider per member

Each level gives a point that moves the member's slider toward one end; the other end's property gets worse. Crew levels up to 30. The crew belongs to its vehicle, so every tank ends up with a crew build of its own.

| Member    | One end                                                 | The other end                                     |
| --------- | ------------------------------------------------------- | ------------------------------------------------- |
| Gunner    | aims faster, wider circle when converged (close combat) | aims slower, tighter circle (sniper)              |
| Loader    | reloads faster, slower to switch the shell type         | reloads slower, switches the shell almost at once |
| Driver    | higher top speed, worse acceleration and turning        | nimble (acceleration, turning), lower top speed   |
| Commander | sees further (head out of the hatch), easier to be seen | better camouflage, shorter view range             |

Start with the sliders alone. Later maybe skills at high levels, each with a price (e.g. «Бесшумный ход», Silent drive: less seen on the move, slower acceleration).

## Equipment: slots by category

Opens at some level of the vehicle (registered players only). One item per slot, one slot per category, so the pluses never stack on one property; items combine freely across categories. Three slots or four (a fourth category) is open.

**Fire**

- Gun rammer: reload −10 %, aiming +10 %.
- Stabiliser: smaller circle on the move, slower turret traverse.
- Extra ammo rack: +30 % shells, ammo rack detonates more often.

**Protection**

- Track links or sandbags on the front: +10–15 mm front, worse speed and acceleration.
- Side skirts (Schürzen): sides hold HE better, heavier, worse on soft ground.
- Spall liner: fewer crew wounds, heavier.
- Toolbox: modules repaired faster, fewer shells (it takes their place).

**Mobility and view**

- Camouflage net: better concealment standing still, needs time to settle, nothing on the move.
- Coated optics: longer view range, only standing still.
- Tuned engine: higher top speed, more engine breakdowns and fires.

## Consumables: four free slots

- Four slots, always filled: every vehicle comes with a default loadout (today's repair kit, first aid kit and fire extinguisher, plus a fourth to choose).
- A registered player fills them freely, any mix, duplicates too (2 repair kits + first aid kit + smoke, no extinguisher). No limit on duplicates: a lopsided loadout is its own price (three first aid kits and a broken track is a dead tank).
- Two of the same share a cooldown: they cannot be used back to back.
- The Field depot restocks the loadout taken.
- Bots take a loadout by class and character.

New consumables for the choice:

- **Smoke**: a screen for 15–20 s, blocks spotting and the line of sight for both sides: it covers a retreat or a dash across open ground. Also one laid by the artillery, asked for with a new signal of the ring menu («Нужна дымовая завеса», Need a smoke screen: one more line in `SIGNAL_ORDER`, `game/ai/comms.ts`).
- **Spare track links**: repairs a track fast, only a track.
- **«Шоколад»** (Chocolate): reload faster for 30 s, then 30 s slower (the crew is tired).

## Bots and balance

With every upgrade a trade-off, a vehicle's `rating` barely moves with progression and the matchmaker stays as it is. Bots get a build by class and character: an aggressive bot a brawling gunner, an ambusher a sniper's one. The build sets its style too.

## Order of releases

Done first, ahead of the list: the player's rank (levels from the battle scores, shown only; `docs/mechanics/match.md`). A vehicle's experience is its summed score in the same history, so vehicle levels (step 1) start from what was already played.

1. Experience per vehicle, the lines, first battle of the day; a guest banks, an account opens.
2. Currency and skins; the stations renamed «Полевой склад».
3. Kill rings, the rested bonus, daily tasks.
4. Crew sliders.
5. Equipment and the consumable loadout.

## Open questions

- Three equipment slots or four, and at which vehicle level they open.
- The default fourth consumable.
- Removing equipment: free, or for currency.
- Experience per battle and how many battles a step of a line takes (10–15?).
- Which skins come first.
- The crew: how far a slider may go, what a member earns experience for (the battle, or their own work), moving a crew to another vehicle, resetting points, whether bots' crews have levels, how a wound combines with the slider.
- Smoke: how many per battle, which classes carry it, whether bots use it, how it meets the artillery view.
