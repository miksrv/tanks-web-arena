# Gameplay roadmap (TODO)

Deferred plans: the mechanics we agreed to add later, with the decisions already made and the questions still open. Numbers are drafts to calibrate in play. Growth between battles builds on the career plan in `TODO-progression.md`.

## 1. Crew levelling and skills

The main growth between battles. Goal: a real choice between a light tank with a veteran crew and a heavy tank with rookies.

Decided:

- Every crew member (commander, gunner, driver, loader) levels up on their own, up to **level 30**.
- Each level gives one point. The player spends it on **one of three parameters**, and each member has their own three.
- The crew belongs to a vehicle, so every tank ends up with its own crew build.

Draft parameters (to be confirmed):

| Member    | Parameter 1            | Parameter 2               | Parameter 3                     |
| --------- | ---------------------- | ------------------------- | ------------------------------- |
| Commander | view range             | sixth sense reacts sooner | camouflage                      |
| Gunner    | aim time               | dispersion                | chance to damage a module       |
| Driver    | speed and acceleration | hull turn                 | speed on soft ground and slopes |
| Loader    | reload                 | shell swap time           | ammo rack protection            |

Open questions:

- Size of one point and whether a parameter has a cap (30 points into one parameter must not break the balance).
- What the crew earns experience for: the battle as a whole, or each member for their own work (the gunner for hits, the commander for spotting).
- Moving a crew to another vehicle: allowed, allowed with a penalty, or not at all.
- Resetting spent points.
- Whether bot crews have levels, so that the matchmaker can weigh a veteran crew against a heavier vehicle.
- How a wounded member (already in the game) combines with their bonuses.

## 2. Vehicle modules and equipment

Growth between battles, second part.

- **Modules**: stock and top gun, turret, engine, tracks, researched with experience in the vehicle's tree (the next step of `TODO-progression.md`). A freshly bought tank starts stock.
- **Equipment**: a few slots per vehicle (three as a draft), bought with credits. One vehicle can be built as a sniper or as a brawler. Draft list: gun rammer (reload), ventilation (a little of everything), coated optics (view range), spall liner (less splash and crew wounds), reinforced suspension (tracks, soft ground), camouflage net (concealment while standing).

Open questions: the number of slots by tier, whether equipment can be removed for free, prices.

## 3. Bot characters and the enemy team's plan

Makes battles differ from one another: the player should not know in advance how the enemy will answer.

- **Characters**: a first step is in (`BOTS.temper`: cautious, steady, aggressive; it shifts when a bot falls back, its fighting distance, how long it holds the centre and how far it runs ahead). Left: an ambusher, whether it shoots first or waits, and showing a bot's character to the player.
- **Team plan per battle**: a first step is in. The lane modes roll `rush` and `ambush` beside the lanes of the strike groups; Encounter, Assault and Breakthrough roll the way to the circle (straight, a flank, a pincer, a fork) and the way it is held (in it, around it, ahead of it, the heavies in it). Left: go for the base, hunt the scouts first, a plan that changes in the middle of a battle.

Open questions: whether the player's own team shows its plan before the battle (a line in the countdown), and how plans depend on the map and the mode.

## 4. Smoke grenades

A choice inside the battle. A consumable that lays a smoke screen for a short time; it blocks spotting and the line of sight for both sides, so it covers a retreat or a dash across open ground.

Open questions: how many per battle, which vehicle classes carry them, whether bots use them, how smoke interacts with artillery view.

Also a smoke screen laid by the artillery, asked for with a new signal of the ring menu («Нужна дымовая завеса», Need a smoke screen: one more line in `SIGNAL_ORDER`, `game/ai/comms.ts`).

## 5. Frontline: ideas to enrich the mode

Collected on 2026-12-01 from Enlisted, Battlefield V and World of Tanks; nothing here is decided yet. In the order they were recommended:

1. **A vehicle from a platoon on the return** (Enlisted, WoT's Frontline). The player takes two or three vehicles into the battle and picks one, along with the place, on the map of the return.
2. **A bonus for each point by its place** (WoT's repair zones, Battlefield V's supply stations). A height is an observation post (shows the enemy around it to the whole side), a yard repairs slowly, a hamlet restocks shells and consumables faster.
3. **Overtime** (Battlefield). The battle goes on past the clock or the last reserve while a point is being taken, until the capture ends or is knocked down.
4. **A way back for the losing side**: a shorter wait for the side holding fewer points.
5. **Ranks and personal reserves inside the battle** (WoT's Frontline). Capturing and damage raise a rank that opens one-use calls: a recon flight (shows a sector of the map for 10 s), a smoke screen, an artillery strike on a circle. A light, personal form of the commander's reinforcements; better designed together with the server (`docs/online.md`).

## 6. New battle modes

- **Confrontation** (Enlisted's Confrontation, Battlefield V's Frontlines): five points in a row from base to base, only the one on the line of contact is active; taking it moves the front. Always a concentrated fight and a front line to draw on the minimap, but the flanks go empty again.
- **Armoured train** (Enlisted's train escort): one side brings an armoured train across the map along the railway, the other stops it. The most spectacular and the most work (the train, its guns, new bot rules).

## 7. Breakthrough: from the prototype to a full mode

Collected on 2026-12-02 after the first battles of the prototype; nothing here is decided yet. The prototype is nearly symmetric: the defenders have the clock and endless returns, the attackers only the reserves they get back for a sector. Battlefield V makes the attack stronger in the open (vehicles, the initiative) and the defence stronger on the point (cover, a short way back).

Measured on 2026-12-08 with bot-only battles (100 a variant): with four sectors the attack never won and took 1.15 sectors a battle. Now three sectors, the defenders of the last one coming back at the fourth corner, waves 15 s against 70 s, capture at 5 points/s, 220 reserves and 5 minutes at the start: the attack wins about 40 % of bot battles. The ideas below are still open.

The sides, in the order they were recommended (1 to 3 belong together: each alone tips the balance):

1. **The defenders start on the point and come back nearer to it** than the attackers (about 150 m against 290 m).
2. **Fortifications at the sector points**: the tank revetments and the earth bank the bases already have, on the attackers' side of each point.
3. **More vehicles for the attack**: 8 against 6, or more heavies for the attack and more tank destroyers for the defence.
4. **Overtime**: with the clock or the reserves out, the battle goes on while attackers stand in the circle, until they are knocked out of it.
5. **The retreat**: after a sector is lost, defenders left behind the new line are shown on the enemy's map after 15 to 20 s.

The crowd on the point (the prototype's bots all drive into the circle):

- **Bots on positions around the point**: in as tactics of the battle (a defence may hold the circle from cover around it, or with only its heavies in it; an attack may come round a flank or both). Left: a fixed two or three in the circle, classes on places of their own (mediums on the flanks, tank destroyers behind).
- **A capture that goes on with any superiority**: a lone defender slows it, not stops it.
- **Smaller teams** (5 against 5 or 6 against 6), if the above is not enough.

The map:

- **A true oblong map** (for example 900 × 1500 m) in place of the square one with the points in its corners. A big rework: the world is square in the height grid, the ground mesh, the mountain rim, roads, bot lanes, scenery and the minimap.

## 8. To tune by playing

- Supply stations: radius 15 m, repair 1.2 % a second after 5 s standing still, rebuild 120 s, the small core shells must strike; the bots' thresholds for driving to one, topping up at one and shelling the enemy's.
- The wave lengths, and how often the artillery shells a bridge.

Decided not to do (2026-12-06): bots shooting a building down to bare an enemy behind it (artillery brings buildings down by chance), trees falling with a house, rebuilding a fallen bridge.

## 9. Devices and graphics settings

- **Graphics: standard or light.** A switch in the settings, kept in `localStorage`. Light is two to three times simpler for weak devices: fewer trees and props, less rubble, simpler building states (or only the whole and destroyed ones), shorter view distance, lower shadow resolution or no shadows, fewer particles, a lower pixel ratio. What it changes must stay out of the simulation: the same map, colliders and spotting as on standard, so online battles and the server are not affected. Maybe pick light by default on a weak device (a first-frame timing or the GPU's name).

## 10. Atmosphere

Collected on 2026-12-08; nothing here is decided yet. The aim: quick play already works, what is missing is the feeling of a war that goes on without the player (what Battlefield 1942 and Battlefield V are remembered for). The game stays tanks only: infantry, aircraft and guns appear as scenery and sound, never as mechanics. The game is free for good and is to carry a dedication to the author's grandfather (where and how it is worded is open).

- **The sound**: remade from reference recordings in December 2026 (`scripts/sound-recipes.md`). Still without a recording, and silent meanwhile: the kits, the aimed and empty-gun cues, the sixth sense, the fire alarm, the river and the wind.
- **Music** (made with Suno on 2026-12-08): the garage's loop and the piece over the count before a battle are in (`client/src/fx/music.ts`). Still open: short cues for victory and defeat; no music in the battle itself. The one exception to "sound is procedural". Orchestral, slow and solemn, no vocals; the victory and defeat cues made from the main theme so they share its melody. Loaded after the first click, never in the first bundle (AAC: Safari does not decode Opus in `.m4a`); maybe its own switch beside the sound switch (now the sound switch silences it too). Open: Suno's licence terms for a free game, one theme or an arrangement per nation.
- **The war beyond the map's edge**: in (2026-12-08): far guns with their flashes on the sky behind the rim, far machine guns, the wind, a flight of aircraft overhead (docs/mechanics/tanks.md, Sound). Left: columns of smoke over the rim, flares at dawn and dusk, a coast's open horizon.
- **Into the battle and out of it**: in (2026-12-08): the 8 s flight backwards over the field with the card coming in a line at a time, and the camera rising over the field at the end (docs/mechanics/spotting-bots-match.md). Left: the column leaving the base during the flight, the last shot slowed down.
- **A field that remembers the battle**: houses and trees already fall. Decided on 2026-12-08: no craters in the terrain (a changing height field would load the server and the client). Open: a scorch mark as a flat decal where a shell or a wreck burned (the client only), wrecks smoking to the end of the round.
- **Radio**: short lines of the crew and the allies as text with the crackle of the air and the click of the switch (voices cannot be made procedurally).
- **Telegraph poles, birds, trenches, sandbags, wire, abandoned guns, crates**: in (2026-12-08; docs/mechanics/world.md). The poles are trees to the battle (a hull slows on one, the server tells of a fall). Left: the grass still grows through a trench's floor; wrecks of earlier battles; a dug-in position that hides a hull is not wanted (the user, 2026-12-08).
- **The evening ritual**: a battle of the day (one for everyone by the date: season, weather, mode and map), a front line in the garage that each battle moves a little, a diary with a line for each evening.

## 11. Calling a bomber

The user's idea of 2026-12-08, for later. A player saves up points in the battle (as the squad reinforcements of Battlefield V), then marks a spot; 10 to 15 s later a bomber flies over and drops its bombs there. The circle of the strike is shown only to the caller's own side, which keeps out of it; the enemy gets no mark, only the seconds until the aircraft arrives to drive away. Close to the ranks and personal reserves of section 5 (item 5) and to the scenery aircraft of section 10, which can share the model and the sound.

Open questions: what the points are earned for and the price, whether the enemy hears or sees the aircraft coming, whether bots call it and run from it, the modes it is allowed in.

## 12. Module damage: calibre, and two levels

An idea of 2026-12-10, not started. Today a module hit is the zone plus one roll, the same for every gun, and its effect passes by itself (`docs/mechanics/combat.md`, Modules).

**Step 1: the roll depends on the calibre and the armour.** A 20 mm autocannon through the side should not jam a Tiger's turret ring as easily as an 85 mm. One formula in `testShell` (`game/combat/armor.ts`), no new state, no protocol change. The track stays nearly as easy for everyone: knocking it off is the light tanks' work.

**Step 2: damaged and knocked out.** Three states of a module: whole, damaged (yellow), knocked out (red).

- Damaged does not pass by itself: a small penalty (5–10 %, no more: a damaged tank must not snowball into a lost one) and the module is knocked out more easily by the next hit. Only a supply station (or coming back into the battle) makes it whole.
- Knocked out is today's strong effect (track off, ring jammed, gun scattering). It ends by its timer or with the repair kit, and leaves the module damaged, not whole.
- A small calibre against thick armour seldom knocks a module out at once but damages it, and that raises everyone's chance to knock it out: a light tank prepares the target for its side (fits the support score and the «Плечом к плечу» (Shoulder to shoulder) medal).
- For the track, engine, gun, turret ring and ammo rack; the crew and fire keep their own rules and consumables.

What it takes: the modules' states in the snapshots (a new protocol version, the server updated), bots (damaged modules as one more, weak reason to visit a station; not all at once), the status panel (with the colours the design system already has), translations, the docs. Headless bot battles before and after each step: the win share and damage by class must stay where they are.

Open: whether the repair kit only hurries the timer (the mild draft above), or a knocked out module waits for the kit or a station with no timer at all (harsher; the kit and the station matter more).

## 13. New districts on the map

The user's ideas of 2026-12-11, not started. Each is one more kind of district (`Settlement.variant`, `game/world/terrain/types.ts`), rolled in place of another one, so a map does not grow busier.

**Railway station.** Only on a map whose railway runs through the district, in place of the factory district.

- 2 or 3 parallel lines through it, no sidings or points.
- No trains: about 3 single wagons stand at random on any of the lines. Kept this small on purpose: no new kind of way to build and no bots to teach to manoeuvre between rows of wagons.
- The station building, a water tower and 3 or 4 random buildings near them.

**Field airfield.** In the middle of the map, in place of the town (the ruins or the factory district). A flat open strip: long sight lines, room for the tank destroyers (the opposite of the town's close fighting). Cover, so that the other classes still get across it:

- a few hangars that can be destroyed, like the houses;
- a couple of burned-out aircraft;
- a couple of other buildings.

## Not decided

- **Events on the map** (reinforcements, weather changing mid-battle, a supply crate in the middle): needs more thought, not planned yet.
