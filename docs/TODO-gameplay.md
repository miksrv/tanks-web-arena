# Gameplay roadmap (TODO)

Deferred (discussion of 2026-11-19). Nothing here is implemented: these are the mechanics we agreed to add later, with the decisions already made and the questions still open. Numbers are drafts to calibrate in play. Growth between battles builds on the career plan in `TODO-progression.md`.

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

- **Characters**: besides skill, every bot gets a temperament, for example cautious, aggressive, ambusher. It shifts what the bot already does: how far it pushes, when it falls back, how long it holds a position, whether it shoots first or waits.
- **Team plan per battle**: each side rolls a plan for the whole battle, not only the lanes of its strike groups as now. Draft plans: rush one flank, hold and counter-attack, go for the base, hunt the scouts first.

Open questions: whether the player's own team shows its plan before the battle (a line in the countdown), and how plans depend on the map and the mode.

## 4. Smoke grenades

A choice inside the battle. A consumable that lays a smoke screen for a short time; it blocks spotting and the line of sight for both sides, so it covers a retreat or a dash across open ground.

Open questions: how many per battle, which vehicle classes carry them, whether bots use them, how smoke interacts with artillery view.

Also a smoke screen laid by the artillery, asked for with a new signal of the ring menu («Нужна дымовая завеса», Need a smoke screen: one more line in `SIGNAL_ORDER`, `game/ai/comms.ts`).

## 5. Frontline: ideas to enrich the mode

Collected on 2026-12-01 from Enlisted, Battlefield V and World of Tanks; nothing here is decided yet. In the order they were recommended:

1. **A vehicle from a platoon on the return** (Enlisted, WoT's Frontline). The player takes two or three vehicles into the battle and picks one, along with the place, on the map of the return.
2. **Returns in waves**: decided on 2026-12-05 for every mode with returns, see section 8.
3. **A bonus for each point by its place** (WoT's repair zones, Battlefield V's supply stations). A height is an observation post (shows the enemy around it to the whole side), a yard repairs slowly, a hamlet restocks shells and consumables faster.
4. **Overtime** (Battlefield). The battle goes on past the clock or the last reserve while a point is being taken, until the capture ends or is knocked down.
5. **A way back for the losing side**: a shorter wait for the side holding fewer points.
6. **Ranks and personal reserves inside the battle** (WoT's Frontline). Capturing and damage raise a rank that opens one-use calls: a recon flight (shows a sector of the map for 10 s), a smoke screen, an artillery strike on a circle. A light, personal form of the commander's reinforcements; better designed together with the server (see `TODO-server.md`).

## 6. New battle modes

- **Breakthrough**: a prototype is in the game since 0.4.0 (only when picked in the garage; rules in `docs/mechanics/spotting-bots-match.md`). What is left is in section 7.
- **Confrontation** (Enlisted's Confrontation, Battlefield V's Frontlines): five points in a row from base to base, only the one on the line of contact is active; taking it moves the front. Always a concentrated fight and a front line to draw on the minimap, but the flanks go empty again.
- **Armoured train** (Enlisted's train escort): one side brings an armoured train across the map along the railway, the other stops it. The most spectacular and the most work (the train, its guns, new bot rules).

## 7. Breakthrough: from the prototype to a full mode

Collected on 2026-12-02 after the first battles of the prototype; nothing here is decided yet. The prototype is nearly symmetric: the defenders have the clock and endless returns, the attackers only the reserves they get back for a sector. Battlefield V makes the attack stronger in the open (vehicles, the initiative) and the defence stronger on the point (cover, a short way back).

The sides, in the order they were recommended (1 to 3 belong together: each alone tips the balance):

1. **The defenders start on the point and come back nearer to it** than the attackers (about 150 m against 290 m).
2. **Fortifications at the sector points**: the tank revetments and the earth bank the bases already have, on the attackers' side of each point.
3. **More vehicles for the attack**: 8 against 6, or more heavies for the attack and more tank destroyers for the defence.
4. **Overtime**: with the clock or the reserves out, the battle goes on while attackers stand in the circle, until they are knocked out of it.
5. **The retreat**: after a sector is lost, defenders left behind the new line are shown on the enemy's map after 15 to 20 s.

The crowd on the point (the prototype's bots all drive into the circle):

- **Bots on positions around the point**: two or three in the circle, the rest in cover 60 to 120 m around it (heavies nearer, mediums on the flanks, tank destroyers behind); one attacking group goes for the circle, another round a flank.
- **A capture that goes on with any superiority**: a lone defender slows it, not stops it.
- **Smaller teams** (5 against 5 or 6 against 6), if the above is not enough.

The map:

- **A true oblong map** (for example 900 × 1500 m) in place of the larger square one with the bases in its corners. A big rework: the world is square in the height grid, the ground mesh, the mountain rim, roads, bot lanes, scenery and the minimap.
- **The edge of the battle's square** is only a band on the ground: a translucent wall or a warning on the screen may be needed.

## 8. Left over from 0.8.0

Waves of returns, loss cost by rating, capture circles on natural ground, supply stations, the artillery's opening shots, destructible buildings and bridges, marked fords and the prediction of the player's own vehicle online are in the game (rules in `docs/mechanics/`, `docs/online.md`). The map shots and the heatmap were run before the release (the battle spreads a little wider than in 0.7.0); the buildings' and bridges' hit points were lowered, since bot battles brought down only a few buildings each. Still open:

- To tune by playing: the station's numbers (radius 15 m, repair 1 % a second after 5 s standing still, rebuild 120 s), the bots' thresholds for driving to it and shelling it, the wave lengths, how often the artillery shells a bridge.
- Online: the shot goes off at the click, but its burst and its hit come a round trip later (the server decides them); a rocket salvo is not shown ahead at all.

Decided not to do (2026-12-06): bots shooting a building down to bare an enemy behind it (artillery brings buildings down by chance), trees falling with a house, rebuilding a fallen bridge.

## 9. Devices and graphics settings

- **No phones.** On a small screen the game does not start: a page asks to open it on a tablet or a computer. Phones are not supported (the destructible buildings alone carry about 2.5 × the vertices). Tablets keep the touch controls (`client/src/touch.ts`); the compact layout for a phone on its side (the `#touch` rules in `client/index.html`) goes. The threshold (the screen's shorter side, in CSS pixels) is to be chosen.
- **Graphics: standard or light.** A switch in the settings, kept in `localStorage`. Light is two to three times simpler for weak devices: fewer trees and props, less rubble, simpler building states (or only the whole and destroyed ones), shorter view distance, lower shadow resolution or no shadows, fewer particles, a lower pixel ratio. What it changes must stay out of the simulation: the same map, colliders and spotting as on standard, so online battles and the server are not affected. Maybe pick light by default on a weak device (a first-frame timing or the GPU's name).

## Not decided

- **Events on the map** (reinforcements, weather changing mid-battle, a supply crate in the middle): needs more thought, not planned yet.
