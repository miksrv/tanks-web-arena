# TODO

Everything put off for later, in one place: the plans agreed on, the decisions already made and the questions still open. Numbers are drafts to calibrate in play. What is in the game is described in `docs/mechanics/`; when an item here is done, it moves there and leaves this file.

- [Gameplay](#gameplay): bots, modes, atmosphere, new mechanics
- [Career and progression](#career-and-progression): what grows between battles
- [Online play](#online-play): what is left of network battles, accounts and the API
- [After the 0.15.0 review](#after-the-0150-review): left for a decision

## Gameplay

The mechanics we agreed to add later. Growth between battles (crew, equipment, consumables, smoke) is planned below, in Career and progression.

### 1. Bot characters and the enemy team's plan

Makes battles differ from one another: the player should not know in advance how the enemy will answer.

- **Characters** (beyond the temperaments, `BOTS.temper`): an ambusher, whether it shoots first or waits, and showing a bot's character to the player.
- **Team plan per battle** (beyond the tactics each mode rolls): go for the base, hunt the scouts first, a plan that changes in the middle of a battle.

Open questions: whether the player's own team shows its plan before the battle (a line in the countdown), and how plans depend on the map and the mode.

### 2. Frontline: ideas to enrich the mode

Collected on 2026-12-01 from Enlisted, Battlefield V and World of Tanks; nothing here is decided yet. In the order they were recommended:

1. **A vehicle from a platoon on the return** (Enlisted, WoT's Frontline). The player takes two or three vehicles into the battle and picks one, along with the place, on the map of the return.
2. **A bonus for each point by its place** (repair and restocking are the supply stations' already): a height is an observation post that shows the enemy around it to the whole side.
3. **Overtime** (Battlefield). The battle goes on past the clock or the last reserve while a point is being taken, until the capture ends or is knocked down.
4. **A way back for the losing side**: a shorter wait for the side holding fewer points.
5. **Ranks and personal reserves inside the battle** (WoT's Frontline). Capturing and damage raise a rank that opens one-use calls: a recon flight (shows a sector of the map for 10 s), a smoke screen, an artillery strike on a circle. A light, personal form of the commander's reinforcements; better designed together with the server (`docs/online.md`).

### 3. New battle modes

- **Confrontation** (Enlisted's Confrontation, Battlefield V's Frontlines): five points in a row from base to base, only the one on the line of contact is active; taking it moves the front. Always a concentrated fight and a front line to draw on the minimap, but the flanks go empty again.
- **Armoured train** (Enlisted's train escort): one side brings an armoured train across the map along the railway, the other stops it. The most spectacular and the most work (the train, its guns, new bot rules).

### 4. Breakthrough: from the prototype to a full mode

Collected on 2026-12-02 after the first battles of the prototype; nothing here is decided yet. Battlefield V makes the attack stronger in the open (vehicles, the initiative) and the defence stronger on the point (cover, a short way back).

Measured on 2026-12-08 with bot-only battles (100 a variant): with four sectors the attack never won and took 1.15 sectors a battle. With three sectors, the defenders coming back on the sector's point, waves 15 s against 70 s, capture at 5 points/s, 220 reserves and 5 minutes at the start (the numbers of that day), the attack won about 40 % of bot battles. 0.15.0 changed them (`BREAKTHROUGH`, `docs/mechanics/match.md`). The ideas below are still open.

The sides, in the order they were recommended (1 and 2 belong together: each alone tips the balance):

1. **Fortifications at the sector points**: the tank revetments and the earth bank the bases already have, on the attackers' side of each point.
2. **More vehicles for the attack**: 8 against 6, or more heavies for the attack and more tank destroyers for the defence.
3. **Overtime when the reserves run out** (when the clock does, in the last sector, it is in).
4. **The retreat**: after a sector is lost, defenders left behind the new line are shown on the enemy's map after 15 to 20 s.

The crowd on the point (the prototype's bots all drive into the circle):

- **Bots on positions around the point** (beyond the tactics that hold it from around): a fixed two or three in the circle, classes on places of their own (mediums on the flanks, tank destroyers behind).
- **A capture that goes on with any superiority**: a lone defender slows it, not stops it.
- **Smaller teams** (5 against 5 or 6 against 6), if the above is not enough.

The map:

- **A true oblong map** (for example 900 × 1500 m) in place of the square one with the points in its corners. A big rework: the world is square in the height grid, the ground mesh, the mountain rim, roads, bot lanes, scenery and the minimap.

### 5. To tune by playing

- Supply stations: radius 15 m, repair 1.2 % a second after 5 s standing still, rebuild 120 s, the small core shells must strike; the bots' thresholds for driving to one, topping up at one and shelling the enemy's.
- The wave lengths, and how often the artillery shells a bridge.

Decided not to do (2026-12-06): bots shooting a building down to bare an enemy behind it (artillery brings buildings down by chance), trees falling with a house, rebuilding a fallen bridge.

### 6. Devices and graphics settings

- **Light graphics** (docs/mechanics/world.md, Performance): picking light by itself on a weak device (a first-frame timing or the GPU's name), and simpler lighting of the materials (about 15 % more in a rough measurement, but the armour's and the ground's shaders would need a second version).

### 7. Atmosphere

Collected on 2026-12-08; nothing here is decided yet. The aim: quick play already works, what is missing is the feeling of a war that goes on without the player (what Battlefield 1942 and Battlefield V are remembered for). The game stays tanks only: infantry, aircraft and guns appear as scenery and sound, never as mechanics. The game is free for good and is to carry a dedication to the author's grandfather (where and how it is worded is open).

- **The sound**: still without a recording, and silent meanwhile: the kits, the aimed and empty-gun cues, the sixth sense, the fire alarm, the river (`scripts/sound-recipes.md`).
- **Music**: short cues for victory and defeat, orchestral, slow and solemn, no vocals, made from the main theme so they share its melody; no music in the battle itself. Maybe its own switch beside the sound switch (now the sound switch silences it too). Open: Suno's licence terms for a free game, one theme or an arrangement per nation.
- **The war beyond the map's edge**: columns of smoke over the rim, flares at dawn and dusk, a coast's open horizon.
- **Into the battle and out of it**: the column leaving the base during the flight, the last shot slowed down.
- **A field that remembers the battle**: houses and trees already fall. Decided on 2026-12-08: no craters in the terrain (a changing height field would load the server and the client). Open: a scorch mark as a flat decal where a shell or a wreck burned (the client only), wrecks smoking to the end of the round.
- **Radio**: short lines of the crew and the allies as text with the crackle of the air and the click of the switch (voices cannot be made procedurally).
- **Field works**: the grass still grows through a trench's floor; wrecks of earlier battles; a dug-in position that hides a hull is not wanted (the user, 2026-12-08).
- **The evening ritual**: a battle of the day (one for everyone by the date: season, weather, mode and map), a front line in the garage that each battle moves a little, a diary with a line for each evening.

### 8. Calling a bomber

The user's idea of 2026-12-08, for later. A player saves up points in the battle (as the squad reinforcements of Battlefield V), then marks a spot; 10 to 15 s later a bomber flies over and drops its bombs there. The circle of the strike is shown only to the caller's own side, which keeps out of it; the enemy gets no mark, only the seconds until the aircraft arrives to drive away. Close to the ranks and personal reserves of a frontline (above) and to the scenery aircraft overhead, which can share the model and the sound.

Open questions: what the points are earned for and the price, whether the enemy hears or sees the aircraft coming, whether bots call it and run from it, the modes it is allowed in.

### 9. Module damage: calibre, and two levels

An idea of 2026-12-10, not started. Today a module hit is the zone plus one roll, the same for every gun, and its effect passes by itself (`docs/mechanics/combat.md`, Modules).

**Step 1: the roll depends on the calibre and the armour.** A 20 mm autocannon through the side should not jam a Tiger's turret ring as easily as an 85 mm. One formula in `testShell` (`game/combat/armor.ts`), no new state, no protocol change. The track stays nearly as easy for everyone: knocking it off is the light tanks' work.

**Step 2: damaged and knocked out.** Three states of a module: whole, damaged (yellow), knocked out (red).

- Damaged does not pass by itself: a small penalty (5–10 %, no more: a damaged tank must not snowball into a lost one) and the module is knocked out more easily by the next hit. Only a supply station (or coming back into the battle) makes it whole.
- Knocked out is today's strong effect (track off, ring jammed, gun scattering). It ends by its timer or with the repair kit, and leaves the module damaged, not whole.
- A small calibre against thick armour seldom knocks a module out at once but damages it, and that raises everyone's chance to knock it out: a light tank prepares the target for its side (fits the support score and the «Плечом к плечу» (Shoulder to shoulder) medal).
- For the track, engine, gun, turret ring and ammo rack; the crew and fire keep their own rules and consumables.

What it takes: the modules' states in the snapshots (a new protocol version, the server updated), bots (damaged modules as one more, weak reason to visit a station; not all at once), the status panel (with the colours the design system already has), translations, the docs. Headless bot battles before and after each step: the win share and damage by class must stay where they are.

Open: whether the repair kit only hurries the timer (the mild draft above), or a knocked out module waits for the kit or a station with no timer at all (harsher; the kit and the station matter more).

### 10. More districts on the map

The airfield, the railway station, the quarry and the fortified position are built (`docs/mechanics/world.md`, Districts). Left from them, to look at in play:

- How the bots fight there: nothing was taught to them (the runway is open ground, the pit and the belt of obstacles are just the map).
- An airfield or a station round the one point of an Assault or an Encounter has no quarter hiding the point: see whether the attack is too easy there.
- A fortified position has no anti-tank ditch (the ground's cells are too coarse for one) and no barbed wire.

**The next ones** (ideas of 2026-12-30, all liked by the user, none designed yet):

- **Port or river landing**: warehouses, cranes and stacks of crates by the water. Narrow ways between them, and the water closes one flank.
- **Castle or old fortress on a hill**: a height with thick walls that has to be stormed.
- **Sawmill or forest hamlet**: stacks of logs for cover and thick wood around, a place for ambushes.
- **Fuel depot**: tanks that can be blown up, open ground between them.
- **Churchyard**: a small district with stone walls and one high place to look from.

### 11. A support vehicle with a towed gun

The user's idea of 2026-12-29, for later. A new class for those who would rather help the team than duel: the vehicle itself cannot shoot, it tows a gun, repairs and restocks its side.

**The gun**

- One gun per vehicle, picked in the garage. Tuning opens new ones: light first (as a light tank's), then medium and heavy, an anti-aircraft gun, perhaps artillery.
- The vehicle unhitches it, and can hitch it again and move it elsewhere. The gun cannot drive.
- Unhitched, it works by itself, as a bot: turns, picks targets and fires; nobody controls it. Its ammunition runs out.
- It is lower than a tank and harder to hit. Enemy bots shoot at it too, and it can be destroyed.
- The vehicle lost, the gun intact: the gun stays where it stands and the vehicle comes back without one.
- The gun lost: a mark tells the player to fetch a new one, only from the supply station at their own base, and only while that station stands.

**Support**

- It drives up to allied tanks and works as a supply station: repairs them, refills shells, first-aid and repair kits.
- Destroyed, it comes back at its own return point.

**Score**: for captures, repair and restocking, and for the gun's hits and the rest of its shooting at half of what a tank gets.

**Later: building** (as Enlisted's engineers)

- Anti-tank hedgehogs, up to 5 standing: one destroyed gives the right to put up another.
- One field supply station, which restores the same as an ordinary one.
- Building takes time and costs build points; how many a player has grows with the vehicle's level (they are not earned in the battle).

Suggested while discussing it, not decided: the gun gets a limited arc, some scatter and a set-up time, so that it does not annoy the enemy; about 30 s before a lost gun can be replaced.

Open questions: whether bots play the class and how many a team may have, how the gun is restocked, how it works in online battles (protocol, server). Section 7 keeps guns as scenery only; this idea would change that.

### 12. One-shot kills through a weak spot

The user's idea of 2026-12-30, for later. One or two small hit boxes on a vehicle (the hull machine gun's port, for one): a shell that gets through there rolls a die, and on a success the vehicle blows up from that single shot. It rewards a precise shot, and the dispersion makes such hits rare at range by itself. The ammunition rack already does something like it (4.5 % of penetrations of the side or rear, `docs/mechanics/combat.md`); this is a spot the player aims at.

- The chance depends on the calibre: a small gun should hardly ever blow up a heavy tank. The user named 70 % as an example; 20–30 % looks safer to start with, so that battles are not cut short too often.
- The one who died must see why: a flash, a sound and a line in the log of their own, and one of the rack's two ways of going up (the turret thrown off, or the jet of flame from the hatch).
- To decide: which spots on which vehicles, whether the bots aim at them, and how it sits beside the weak zones that already raise damage.

### Not decided

- **Events on the map** (reinforcements, weather changing mid-battle, a supply crate in the middle): needs more thought, not planned yet.

## Career and progression

Deferred: of what is here the player's rank, the vehicles' own levels with their tuning and the vehicle lines are in the game (`docs/mechanics/match.md`); the lines there, not the draft below, are the ones played. Ideas and decisions from the discussion of 2026-12-06; this replaces the earlier World of Tanks style plan (stock modules, repairs and income by tier). To continue.

### Principles

1. **Quick play stays the core.** Every player has a choice of vehicles from the first battle; progression is for those who want it.
2. **Every upgrade is a trade-off, never a pure plus.** A crew skill, a piece of equipment, a consumable loadout: each gives something and takes something. There is always a choice and always a price. One vehicle becomes a sniper, the same vehicle in another build a brawler.
3. **Unobtrusive.** No streaks that burn, no "today only", no pop-ups on entry. One battle a day is enough to keep up.
4. **No power for money.** The currency buys looks and convenience; vehicles open with experience.
5. **Layers.** Each step is a release of its own and the game is whole after any of them.

### One garage, base vehicles open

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

### Guests and accounts

- A guest plays every base vehicle with the default loadout. A guest has no garage settings: no equipment, no consumable choice, no skins.
- A guest's experience is still counted (in the API, as the statistics are). On registering, everything it earned opens at once ("4 200 XP banked: T-34-85 is open"). An honest reason to register; nothing is lost.
- The garage may show a lock on a vehicle further up a line: «Зарегистрируйтесь — опыт уже копится» (Register: your experience is already being banked). Quietly, no pop-up.

### Currency

- Name: «Снабжение» (Supplies). The supply stations in battle are renamed «Полевой склад» (Field depot) to free it.
- Earned per battle, spent on what gives no power: skins, inscriptions, emblems, crew retraining, the hangar's decorations. Not on vehicles, not on repairs or shells.

### Skins (procedural, no files)

- Camouflages: winter whitewash, the German three-tone, Soviet green with patches, desert. A palette and a pattern in the shader or the vertex colours.
- Inscriptions on the turret: «За Родину!», «Беспощадный», tactical numbers, German-style names.
- Kill rings on the barrel, growing by themselves: prestige without power.
- Unit emblems, stars and crosses of different patterns.
- The hangar: flags, posters, lighting.

### Boosts

- **First battle of the day**: ×2 experience and currency. A battle, not a win.
- **Rested bonus**: every missed day banks extra experience, up to a cap (about 3 days). Coming back after a week, the first battles go faster. It rewards returning and never punishes a break.
- **2–3 light daily tasks**, optional: "1000 damage in a TD", "spot 5 enemies". They also nudge the player to try other classes.

### Crew: one slider per member

Each level gives a point that moves the member's slider toward one end; the other end's property gets worse. Crew levels up to 30. The crew belongs to its vehicle, so every tank ends up with a crew build of its own.

| Member    | One end                                                 | The other end                                     |
| --------- | ------------------------------------------------------- | ------------------------------------------------- |
| Gunner    | aims faster, wider circle when converged (close combat) | aims slower, tighter circle (sniper)              |
| Loader    | reloads faster, slower to switch the shell type         | reloads slower, switches the shell almost at once |
| Driver    | higher top speed, worse acceleration and turning        | nimble (acceleration, turning), lower top speed   |
| Commander | sees further (head out of the hatch), easier to be seen | better camouflage, shorter view range             |

Start with the sliders alone. Later maybe skills at high levels, each with a price (e.g. «Бесшумный ход», Silent drive: less seen on the move, slower acceleration).

### Equipment: slots by category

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

### Consumables: four free slots

- Four slots, always filled: every vehicle comes with a default loadout (today's repair kit, first aid kit and fire extinguisher, plus a fourth to choose).
- A registered player fills them freely, any mix, duplicates too (2 repair kits + first aid kit + smoke, no extinguisher). No limit on duplicates: a lopsided loadout is its own price (three first aid kits and a broken track is a dead tank).
- Two of the same share a cooldown: they cannot be used back to back.
- The Field depot restocks the loadout taken.
- Bots take a loadout by class and character.

New consumables for the choice:

- **Smoke**: a screen for 15–20 s, blocks spotting and the line of sight for both sides: it covers a retreat or a dash across open ground. Also one laid by the artillery, asked for with a new signal of the ring menu («Нужна дымовая завеса», Need a smoke screen: one more line in `SIGNAL_ORDER`, `game/ai/comms.ts`).
- **Spare track links**: repairs a track fast, only a track.
- **«Шоколад»** (Chocolate): reload faster for 30 s, then 30 s slower (the crew is tired).

### Bots and balance

With every upgrade a trade-off, a vehicle's `rating` barely moves with progression and the matchmaker stays as it is. Bots get a build by class and character: an aggressive bot a brawling gunner, an ambusher a sniper's one. The build sets its style too.

### Order of releases

Done first, ahead of the list: the player's rank (levels from the battle scores, shown only; `docs/mechanics/match.md`). A vehicle's experience is its summed score in the same history, so vehicle levels (step 1) start from what was already played.

1. Experience per vehicle, the lines, first battle of the day; a guest banks, an account opens.
2. Currency and skins; the stations renamed «Полевой склад».
3. Kill rings, the rested bonus, daily tasks.
4. Crew sliders.
5. Equipment and the consumable loadout.

### Open questions

- Three equipment slots or four, and at which vehicle level they open.
- The default fourth consumable.
- Removing equipment: free, or for currency.
- Experience per battle and how many battles a step of a line takes (10–15?).
- Which skins come first.
- The crew: how far a slider may go, what a member earns experience for (the battle, or their own work), moving a crew to another vehicle, resetting points, whether bots' crews have levels, how a wound combines with the slider.
- Smoke: how many per battle, which classes carry it, whether bots use it, how it meets the artillery view.

## Online play

Requirements and what is built: `docs/online.md`.

### Later, not now

- Votes for the season, the mode and the weather in the room.
- Spectators.
- Progression (upgrades of vehicles and crews, modules, seasonal rewards, tasks): it will need an account. The rank is there already, for guests too; its experience counts battles the browser reported (local and offline) with the server's, so a made-up report raises it, no faster than the limits on a report let it. Should a rank ever open anything, count the server's battles alone.
- Vehicle builds and locks online: a build (`docs/mechanics/match.md`, Tuning) is kept in the browser and sent to the ranked server with the vehicle's level (protocol 20); the server cuts it to what that level allows, but takes the browser's word for the level, and for the vehicle too, without checking that the player has opened it. Both go to the API with the account, and to the server with the player's ticket.
- Names that differ only by a look-alike letter («Іvan» with a Ukrainian «І», «lvan») are different names: only the reserved words are compared by what they look like. Keeping each name's skeleton (`App\Libraries\Names::skeleton`) under a unique index would close that.
- Restoring a forgotten password by email.
- Several battles at once.
- Lag compensation takes the browser's word for how far behind it was (up to 0.5 s, `REWIND_MAX`): a changed browser with a short ping could always claim the most. Cap it by the round trip the server measures itself.
- Shots are sent to both sides with where they were fired from, so a changed browser could find an enemy nobody sees. Leave the origin out for a shooter the side does not see.
- Connections are limited only in all (200): one address could take them all. Limit them per address too.
- **One step of the simulation for local and network battles** (its own task, not in a release with other changes). Today the order is written twice, in `Battle.step` (`server/src/battle.ts`) and `simulate` (`client/src/app/gameRounds.ts`): team tactics, bots, signals, tanks, resupply, salvoes, shells, spotting. The two match, but a change to one alone would make local and network battles differ. To do: one class in `game/match/` that runs the step, with hooks for what each side adds (the server: rewind and events; the browser: sound, effects, the HUD). Done when both call it, `npm run check` passes, and bot battles before and after give the same share of wins and damage by class.
- Snapshots are tuples read by index on both ends (`snap.ts`, `session.ts`): named indexes or an encode/decode pair in `game/protocol.ts` would keep a new field from shifting the others.
- `Tank.onDestroyed` is one hook for the whole process, set by the server for each battle step: a hook of the world would do.
- The API on a host of its own.
- The vehicles' models are built on the ranked server too, though nothing is drawn there (`Tank` owns its `view`; the map's ground, props and buildings are made there without meshes): it costs memory and start-up time. Separate the view from the simulation, so `game/` holds only what a battle needs and `client/` builds the models.

### Open questions

1. Bot battles on the server when it is in reach (one private battle per player) would make them as trustworthy as network battles; the browser would simulate a battle only when the server is out of reach. Worth doing before ratings and ranks?
2. A person who joins late and a person who played the whole battle: the same weight in the statistics?

## After the 0.15.0 review

Found by the review of release 0.15.0 and left as they are, for a decision:

- A hard battle on the ranked server (`BOTS.hard`): the bots facing the person who set the battle up are 1 to 3 levels above them. When a second person joins that other side, the bots' extra skill goes (`rivalEdge`), but their levels stay, so that person's bots are stronger than the creator's in a recorded battle. Roll a hard battle only while one side has no people, or accept it.
- An Assault defence's artillery starts on the point with the rest of its side, inside the circle, and the attack's opening barrage on the point lands by it (`openingMark`). A Breakthrough has always been so. Start the defence's artillery behind the point (`assaultRear`, `rearOf`), or leave it.
