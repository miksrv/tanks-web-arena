# Gameplay roadmap (TODO)

Deferred plans: the mechanics we agreed to add later, with the decisions already made and the questions still open. Numbers are drafts to calibrate in play. Growth between battles (crew, equipment, consumables, smoke) is planned in `TODO-progression.md`.

## 1. Bot characters and the enemy team's plan

Makes battles differ from one another: the player should not know in advance how the enemy will answer.

- **Characters** (beyond the temperaments, `BOTS.temper`): an ambusher, whether it shoots first or waits, and showing a bot's character to the player.
- **Team plan per battle** (beyond the tactics each mode rolls): go for the base, hunt the scouts first, a plan that changes in the middle of a battle.

Open questions: whether the player's own team shows its plan before the battle (a line in the countdown), and how plans depend on the map and the mode.

## 2. Frontline: ideas to enrich the mode

Collected on 2026-12-01 from Enlisted, Battlefield V and World of Tanks; nothing here is decided yet. In the order they were recommended:

1. **A vehicle from a platoon on the return** (Enlisted, WoT's Frontline). The player takes two or three vehicles into the battle and picks one, along with the place, on the map of the return.
2. **A bonus for each point by its place** (repair and restocking are the supply stations' already): a height is an observation post that shows the enemy around it to the whole side.
3. **Overtime** (Battlefield). The battle goes on past the clock or the last reserve while a point is being taken, until the capture ends or is knocked down.
4. **A way back for the losing side**: a shorter wait for the side holding fewer points.
5. **Ranks and personal reserves inside the battle** (WoT's Frontline). Capturing and damage raise a rank that opens one-use calls: a recon flight (shows a sector of the map for 10 s), a smoke screen, an artillery strike on a circle. A light, personal form of the commander's reinforcements; better designed together with the server (`docs/online.md`).

## 3. New battle modes

- **Confrontation** (Enlisted's Confrontation, Battlefield V's Frontlines): five points in a row from base to base, only the one on the line of contact is active; taking it moves the front. Always a concentrated fight and a front line to draw on the minimap, but the flanks go empty again.
- **Armoured train** (Enlisted's train escort): one side brings an armoured train across the map along the railway, the other stops it. The most spectacular and the most work (the train, its guns, new bot rules).

## 4. Breakthrough: from the prototype to a full mode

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

## 5. To tune by playing

- Supply stations: radius 15 m, repair 1.2 % a second after 5 s standing still, rebuild 120 s, the small core shells must strike; the bots' thresholds for driving to one, topping up at one and shelling the enemy's.
- The wave lengths, and how often the artillery shells a bridge.

Decided not to do (2026-12-06): bots shooting a building down to bare an enemy behind it (artillery brings buildings down by chance), trees falling with a house, rebuilding a fallen bridge.

## 6. Devices and graphics settings

- **Light graphics** (docs/mechanics/world.md, Performance): picking light by itself on a weak device (a first-frame timing or the GPU's name), and simpler lighting of the materials (about 15 % more in a rough measurement, but the armour's and the ground's shaders would need a second version).

## 7. Atmosphere

Collected on 2026-12-08; nothing here is decided yet. The aim: quick play already works, what is missing is the feeling of a war that goes on without the player (what Battlefield 1942 and Battlefield V are remembered for). The game stays tanks only: infantry, aircraft and guns appear as scenery and sound, never as mechanics. The game is free for good and is to carry a dedication to the author's grandfather (where and how it is worded is open).

- **The sound**: still without a recording, and silent meanwhile: the kits, the aimed and empty-gun cues, the sixth sense, the fire alarm, the river (`scripts/sound-recipes.md`).
- **Music**: short cues for victory and defeat, orchestral, slow and solemn, no vocals, made from the main theme so they share its melody; no music in the battle itself. Maybe its own switch beside the sound switch (now the sound switch silences it too). Open: Suno's licence terms for a free game, one theme or an arrangement per nation.
- **The war beyond the map's edge**: columns of smoke over the rim, flares at dawn and dusk, a coast's open horizon.
- **Into the battle and out of it**: the column leaving the base during the flight, the last shot slowed down.
- **A field that remembers the battle**: houses and trees already fall. Decided on 2026-12-08: no craters in the terrain (a changing height field would load the server and the client). Open: a scorch mark as a flat decal where a shell or a wreck burned (the client only), wrecks smoking to the end of the round.
- **Radio**: short lines of the crew and the allies as text with the crackle of the air and the click of the switch (voices cannot be made procedurally).
- **Field works**: the grass still grows through a trench's floor; wrecks of earlier battles; a dug-in position that hides a hull is not wanted (the user, 2026-12-08).
- **The evening ritual**: a battle of the day (one for everyone by the date: season, weather, mode and map), a front line in the garage that each battle moves a little, a diary with a line for each evening.

## 8. Calling a bomber

The user's idea of 2026-12-08, for later. A player saves up points in the battle (as the squad reinforcements of Battlefield V), then marks a spot; 10 to 15 s later a bomber flies over and drops its bombs there. The circle of the strike is shown only to the caller's own side, which keeps out of it; the enemy gets no mark, only the seconds until the aircraft arrives to drive away. Close to the ranks and personal reserves of a frontline (above) and to the scenery aircraft overhead, which can share the model and the sound.

Open questions: what the points are earned for and the price, whether the enemy hears or sees the aircraft coming, whether bots call it and run from it, the modes it is allowed in.

## 9. Module damage: calibre, and two levels

An idea of 2026-12-10, not started. Today a module hit is the zone plus one roll, the same for every gun, and its effect passes by itself (`docs/mechanics/combat.md`, Modules).

**Step 1: the roll depends on the calibre and the armour.** A 20 mm autocannon through the side should not jam a Tiger's turret ring as easily as an 85 mm. One formula in `testShell` (`game/combat/armor.ts`), no new state, no protocol change. The track stays nearly as easy for everyone: knocking it off is the light tanks' work.

**Step 2: damaged and knocked out.** Three states of a module: whole, damaged (yellow), knocked out (red).

- Damaged does not pass by itself: a small penalty (5–10 %, no more: a damaged tank must not snowball into a lost one) and the module is knocked out more easily by the next hit. Only a supply station (or coming back into the battle) makes it whole.
- Knocked out is today's strong effect (track off, ring jammed, gun scattering). It ends by its timer or with the repair kit, and leaves the module damaged, not whole.
- A small calibre against thick armour seldom knocks a module out at once but damages it, and that raises everyone's chance to knock it out: a light tank prepares the target for its side (fits the support score and the «Плечом к плечу» (Shoulder to shoulder) medal).
- For the track, engine, gun, turret ring and ammo rack; the crew and fire keep their own rules and consumables.

What it takes: the modules' states in the snapshots (a new protocol version, the server updated), bots (damaged modules as one more, weak reason to visit a station; not all at once), the status panel (with the colours the design system already has), translations, the docs. Headless bot battles before and after each step: the win share and damage by class must stay where they are.

Open: whether the repair kit only hurries the timer (the mild draft above), or a knocked out module waits for the kit or a station with no timer at all (harsher; the kit and the station matter more).

## 10. New districts on the map

The user's ideas of 2026-12-11, not started. Each is one more kind of district (`Settlement.variant`, `game/world/terrain/types.ts`), rolled in place of another one, so a map does not grow busier.

**Railway station.** Only on a map whose railway runs through the district, in place of the factory district.

- 2 or 3 parallel lines through it, no sidings or points.
- No trains: about 3 single wagons stand at random on any of the lines. Kept this small on purpose: no new kind of way to build and no bots to teach to manoeuvre between rows of wagons.
- The station building, a water tower and 3 or 4 random buildings near them.

**Field airfield.** In the middle of the map, in place of the town (the ruins or the factory district). A flat open strip: long sight lines, room for the tank destroyers (the opposite of the town's close fighting). Cover, so that the other classes still get across it:

- a few hangars that can be destroyed, like the houses;
- a couple of burned-out aircraft;
- a couple of other buildings.

## 11. A support vehicle with a towed gun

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

## Not decided

- **Events on the map** (reinforcements, weather changing mid-battle, a supply crate in the middle): needs more thought, not planned yet.
