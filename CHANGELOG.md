# Changelog

## 0.16.2

### Patch Changes

- Vehicle panel: your own vehicle from above in place of a standard outline for its class
- Vehicle panel: the turret turns with the real one, so you see where the hull points while aiming

## 0.16.1

A clean-up under the hood: the game plays and sounds as before.

### Patch Changes

- Sound: less work for the browser, old sounds that were already silent are gone

## 0.16.0

More places to fight over and more kinds of buildings: airfields, railway stations, quarries and fortified positions.

### Minor Changes

- Maps: airfields with a long open runway, hangars and a control tower
- Maps: railway stations with sidings, wagons, a platform and a water tower
- Maps: quarries off in the country, some of them flooded, with blocks of stone for cover
- Maps: fortified positions with pillboxes, dugouts and anti-tank obstacles
- Many more forms of houses, barns, warehouses, factory and town buildings; each map has its own few
- Houses that are hit are left with charred rafters
- A detonated vehicle may burn out through its hatch in a jet of flame instead of losing its turret
- The Invader medal takes two captured points, or one in Assault

## 0.15.0

Bolder tuning and faster levels, bots levelled around you, towns built along streets, a real gun sight, and a reworked Assault and Breakthrough.

### Minor Changes

- Tuning: a step now gains about twice what it costs, up to 24 % at an axis' end
- Vehicle levels come about twice as fast: some 20 battles to level 10
- Stock vehicles turn their turrets and shift gears a little slower: tuning wins it back
- Network battles: your vehicle fights as you tuned it
- Bots' vehicles are levelled and tuned around yours; half the battles are hard, with stronger enemies
- Recorded score: +20 % for a victory, +20 % for playing with other people, −20 % for a battle left
- Assault: the point is in the middle of the map; defenders start on it and come back without limit
- Breakthrough: defenders come back behind the sector's point; 6 minutes, up to 4 more a sector taken
- Bots attack in groups in Assault and Breakthrough: they gather out of sight and go in together
- Wider circles in Assault, Encounter and Breakthrough, with houses inside to fight from
- Towns, villages and factories are built along streets, and a quarter of buildings hides the point
- Capture pays every vehicle in the circle in full, however many take it together
- Score: a kill assist and spotting damage pay a little less, a point taken a little more
- Gun sight: a round field with marks etched on the glass, by nation and vehicle
- Shells are glowing bolts; your own leaves a trail and a flash where it strikes
- Big guns throw more smoke, and your own shot clouds the sight for a moment
- Settings: one dialog for graphics and the volume of music and effects, also on the pause screen
- The battle summary shows every vehicle's level

## 0.14.0

Vehicles earn their own levels, tuning and the next vehicle of their line; driving has gears and weight, and capturing pays.

### Minor Changes

- Every vehicle earns its own experience and levels in battle, shown on its card in the garage
- Tuning for registered players: a level gives a point for one of five axes, every step is a trade
- A tuned vehicle fights as tuned in local battles; network battles play every vehicle as built
- Vehicle lines: a vehicle opens when the one before it reaches level 5, others open with your rank
- Driving: gears shift with a nod of the hull, and the vehicle rolls on when you let the throttle go
- Reverse is one slow gear, about half as fast as before
- Capturing a point pays far more, and a point taken gives a bonus to everyone in the circle
- Extra points for hitting an enemy in a contested circle: Point attack and Point defence
- Points for capture, support and spotting are shown in the battle log as they come in
- Tracks leave marks on the ground that fade with time (standard graphics)
- Graphics: deeper haze, warmer sun and cooler shade, grass and ground in patches of shades
- Vehicles no longer drive into each other: the hulls meet nose to tail
- Bots: tank destroyers keep to their firing spots and shoot from farther and finer
- Ranks come about twice as fast
- Leaving a battle is a button on the pause screen with a question, no longer a single key
- Garage: a Settings button in the top bar

## 0.13.1

A lighter first load and a round of fixes for bots, the aiming circle, battle results and offline play.

### Patch Changes

- The first load is lighter, and engine sounds are prepared in the background
- The aiming circle stops at the first thing in the shell's way, not on the tank behind a wall
- Network game: no more invisible walls on some maps with a railway
- Battle results are kept in the browser until they are reported, so none is lost
- Bots: in Breakthrough the defenders leave the start row by row again
- Bots: in Line they call to defend the base once, not over and over
- Network game: a short loss of connection no longer drops you from the battle
- Installed game: the garage's music plays offline too
- Dialogs: Tab stays inside, and Esc closes only the top one

## 0.13.0

Four new vehicles, light graphics for weak devices, truer tank models, better collapses, and sharper bots.

### Minor Changes

- New heavy tank: KV-1S, faster than the KV-1 with thinner armour
- New medium tank: Pz. IV G
- New anti-aircraft vehicles: M17 MGMC and Wirbelwind, four barrels that fire while you hold the trigger
- Graphics: a light mode for weak devices, in the garage's top bar; the map and the view range stay the same
- Hulls, tracks and wheels of most vehicles are closer to the real ones, with new garage pictures
- Open compartments: a shell from above meets no armour and may hit two of the crew or the ammunition
- Shells that strike the tracks from the front or the rear meet the thinner side armour
- Collapsing buildings: the dust and the sound follow the material and the storeys lost
- Heavy shells throw up a tall plume of earth
- Bots: artillery picks targets it can safely hit, and crews rush to a point under attack
- Bots: a gathered attack follows a player who is already on the point
- Network game: smoother return to the battle, and team signals that point at the right vehicle

## 0.12.0

Overtime in Breakthrough, a faster garage, and a round of fixes across the game, the server and the API.

### Minor Changes

- Breakthrough: overtime when time runs out with attackers on the last point, with no more returns
- Garage: vehicle pictures are drawn ahead, so the row opens at once
- Network game: the garage says when the page needs a reload or the server is being updated
- Sign-in: only wrong passwords count against a name, so nobody can lock the owner out
- Battle history: a sign-in or sign-out never shows the previous player's history
- A vehicle back in the battle stands level at once, its hit boxes too
- Sector time reads correctly (never "+1:60")
- A round that fails to start returns to the garage instead of a black screen

## 0.11.1

### Patch Changes

- Statistics: the page is as wide as the main screen, with the same margins at the sides

## 0.11.0

A statistics page with a battle summary, player ranks and medals, tank destroyers as snipers, and finer armour.

### Minor Changes

- Statistics: one page with your totals, every vehicle's record and your medals
- Battle summary: the score counts up line by line, with records, medals and the exchange of hits
- Ranks: 8 ranks from Private to Colonel, 30 levels, earned with battle score; the badge stands by your name
- Medals have pictures, and career medals are given for totals: kills, wins, battles, damage
- Player pages: a registered player's statistics have an address, `/player/<name>`, open to anyone
- Accounts: a display name apart from the sign-in name
- Tank destroyers are snipers: only they step the sight's zoom, and standing still tightens the aim
- Every vehicle has its own sight magnification, shown in the garage
- Armour: new zones: turret ring, driver's hatch, bow machine gun, spare track links, engine deck
- Round turrets glance shells off near the edge; a shell on the barrel stops there and may damage the gun
- Bots aim at weak spots, and play a little better against a side with people when they have none
- The end of a battle shows only the outcome over the field; Enter goes on to the summary
- A new red star icon and a brass title

## 0.10.3

A map to choose where you come back, a railway with bridges and tunnels, and vehicles with shaded, worn paint.

### Patch Changes

- Knocked out: the camera rises high over the field, and you pick the point to come back at on the ground
- The camera glides between views: up to the map, down to an ally, back to your tank
- Vehicles look deeper: shade in the corners and under the hull, worn edges, a warmer picture
- Lend-Lease vehicles (Sherman, Valentine, SU-57) wear their own olive paint
- Railway: it crosses the whole map into tunnels, with girder bridges to drive under and signals
- Goods trains: boxcars, open wagons with coal, logs or crates, and tank wagons
- Fog: nobody sees farther than the haze lets you, bots included
- Breakthrough: the defenders start on the first point and choose a point to come back at
- Breakthrough: the attacking bots gather by the point and go in together; the clock never passes 5:00
- Network battles: the room shows the map, the mode, your task, the round's length and team size
- The battle screen stays clear until the count is over and the camera is down at your tank
- Garage scene: a wooden tent church, trees on the far bank
- Accounts: sign-ins on one name are limited, and you stay signed in on up to 10 browsers

## 0.10.2

### Patch Changes

- Network battles now count in your statistics: their results were never saved before

## 0.10.1

Network battles play smoothly on a slow connection, and the garage has a livelier scene and clearer buttons.

### Patch Changes

- Network battles: your tank no longer jerks on a slow connection, a long frame or a switched tab
- Network battles: a shell hits the enemy where you saw it when you fired, up to about 400 ms of ping
- Garage: "Network game" comes first, "Local game" under it, each with an icon and a line
- Garage scene: a large village with a church, a stone bridge, tall smoke over the fires, clouds
- The Soviet flag has its hammer and sickle and hangs from its pole; red stars are outlined in yellow
- Rocket launchers hit harder: BM-13 Katyusha 155 a rocket, Panzerwerfer 42 240
- The game opens faster: the battle's sounds load after the garage is shown
- Network battles: the camera waits high over the field while players get ready
- iPhone on its side: panels reach the screen's edge on the side without the notch

## 0.10.0

Every sound remade from real recordings, a battlefield that sounds alive, and phones played on their side.

### Minor Changes

- Guns, ricochets, hits and engines remade from real recordings: each gun and chassis sounds its own
- Heavy shells whistle in before they land: howitzers, rocket launchers and the Sturmtiger
- A shell going through armour, striking a house, landing in water or felling a tree each has its sound
- A tank going up booms, louder for a heavy one, with a second blast when its ammunition goes
- Rain on rainy maps, winter wind on winter ones, birds singing in the warm seasons
- Rocket launchers fire their salvo over 5–6 seconds, one rocket after another
- Burning wrecks crackle, the turret hums as it turns, and a click tells you the gun is loaded
- The radio crackles when a teammate or you give a quick command
- Phones: played held on their side, with a screen asking to turn the phone when held upright
- Touch controls: the stick drives in eight directions, buttons light up while pressed
- The kill feed speaks of you as "you": "You destroyed…" and "… destroyed you"

## 0.9.0

The game speaks English, installs as an app, opens on a sunset battlefield with music, and six new vehicles join.

### Minor Changes

- The game is in Russian and English: the browser's language by default, a switch in the garage
- The game can be installed as an app and played against bots offline; those battles count once back online
- The garage is a battlefield at sunset: your tank on a hill above a valley, a river and a village
- Music: a theme in the garage and a short piece over the count before a battle
- A battle opens with the camera flying in over the field during a 9-second count, and ends with it rising
- Six new vehicles: BT-7, T-28, Valentine, Pz. 38(t), Pz. IV J and StuG III F (38 in all)
- Every vehicle remodelled from drawings: hulls, turrets, tracks and guns closer to the real ones
- Side skirts barely stop AP shells, but still soften HE and protect the tracks
- Grass and undergrowth around you, and the ground shaded by the map's relief
- The sound reworked: heavier engines, a different voice for each gun and shell, thuds instead of rings
- Far-off guns with flashes on the sky, machine guns, wind and aircraft: a war goes on beyond the map
- Telegraph poles, birds, trenches, sandbags, wire, abandoned guns and crates on the maps
- The artillery view looks along the shell's way in: a house really hides a tank from it now
- Breakthrough: a front through the map's centre and corners on the ordinary map, no battle edge
- Assault and Breakthrough: the attack comes back nearer and faster, and wins far more often
- Bots: battle plans (rush, ambush, flank, pincer), temperaments, focus fire; no more milling in woods
- Self-propelled guns elevate as far as the real ones, with flatter arcs at the limit

## 0.8.1

The view follows the turret, guns elevate at their own pace, and supply stations are harder to knock out by chance.

### Patch Changes

- Your crew now watches where the turret points, not where the camera looks
- Guns elevate at a speed set by class: quick on light tanks, slow on heavies and artillery
- A damaged gun also elevates at half speed
- Supply stations fall only to a shot aimed at them or to an artillery shell, not to a stray burst
- Stations repair a little faster
- Bots top up at a nearby station when no enemy is in sight
- The reticle and the artillery sight are bolder lines with an outline, easy to read on snow and grass
- The artillery sight shows where the shell would land right now
- The reticle is hidden once the battle is over
- Statistics: "Survived" is gone (with returns it meant little), the average score is shown instead

## 0.8.0

Supply stations to fight over, destructible buildings and bridges, returns in waves, capture points on natural ground, and a tank that answers at once online.

### Minor Changes

- Buildings can be destroyed: each takes damage in stages down to its foundation, high explosive and artillery most
- A destroyed building no longer hides tanks or stops shells; town buildings leave a heap of rubble that still does
- Bridges can be destroyed too, with any tank on them; a fallen bridge can't be crossed; artillery may shell one
- Online: your own tank drives and fires at once, even with a high ping
- Every river now has at least one ford, its shallow water seen in the battle and on the minimap
- Supply stations by every capture point and base: the only place to restock shells, consumables and repair
- A station serves the side holding its point; any hit destroys it, it burns and is rebuilt in 2 minutes
- Stations also repair hit points, slowly, after a few seconds standing still without taking damage
- Knocked-out tanks come back in waves, each side on its own clock
- Rocket launchers reload at full speed only standing still, as the Sturmtiger does
- Assault and Breakthrough: the attack's waves come more often than the defence's
- A lost heavy tank costs more reserves than a light one; artillery costs as much as an average tank
- Capture points are larger and on natural ground: hills, groves with a clearing, town squares
- Artillery opens every battle with bases with a few blind shots at the enemy base
- Shells now burst on trees (the tree falls), rocks and buildings with a visible explosion
- Bots: scouts go for free points, fewer defenders crowd one point in Frontline
- Bots: drive round lakes, go to a station to restock and repair, and shell enemy stations
- Bots: no shots into trees or through teammates

## 0.7.0

Touch controls for tablets and phones, a battle score with support points, and capture decided by the weight of the vehicles.

### Minor Changes

- Touch controls on tablets and phones: a stick, swipe to aim, buttons for fire, the sight and team signals
- Full screen button in the garage and in battle
- New battle score: damage, spotting damage, penetrations and kills, plus "Support" points
- Support points for kill assists, capturing, knocking a capture down and artillery called onto a target
- The Tab table is shorter and sorted by score; the battle report and the statistics show the detail
- Capture: sides are weighed by their vehicles, one heavy tank outweighs two light ones
- Capture: a heavier side in the circle pushes the capture back gradually instead of only freezing it
- Breakthrough: 4 minutes on the clock at the start, every sector taken adds 3 more
- Assault and Breakthrough: the attack comes back sooner than the defence
- Bots: scouts keep off a point under fire and watch it from the flank; defenders are sent by weight
- Bots: no more driving through their own base and back when falling back, or reversing after a return
- Network battles: your ping in the corner, one seat per player, the server check shown in the garage
- Joining a battle under way shows what the battle is and how long is left
- A new round and the way back to the garage start without the long first frame

## 0.6.0

Battle modes reworked around reserves and returns, optional accounts, team signals, and woods that hide tanks.

### Minor Changes

- Every mode but Skirmish now has reserves that run down, and knocked-out tanks come back
- An enemy inside a base or point (or past half its capture) stops your side coming back there
- New Skirmish mode: elimination with no bases, repair or returns, in local battles only
- "Line" replaces Standard: each side has a base that cannot be taken, reserves decide the battle
- Encounter: no bases, one point in a town in the middle, woods screen the way in from each side
- Assault: either side may defend; the attack has more reserves, the defence the base and the clock
- Optional account: a name and a password keep your progress; a guest's battles stay with it
- Profile page with the account and your statistics; sign in on another browser to carry on there
- Team signals on a Q ring menu: six signals with marks on tanks and the ground; bots answer and call
- Woods hide what is behind them; shells bring down the trees they pass
- An artillery shell flattens every tree, haystack and fence inside its blast circle
- HE fragments break tracks, wound crew and jam turrets by gun type; rockets nearly always hit tracks
- Scouts drive past lone targets firing at the tracks and weak spots, and keep away from groups
- Resupply on a held point now restores consumables too, at half the base's rate
- New season, mode and weather pickers with pictures from the game itself

## 0.5.0

Network battles against people on our own server, and statistics kept on the site instead of the browser.

### Minor Changes

- New "Network battle" button in the garage, beside "To battle!": play with other people and bots
- Network battles: every mode; the first player picks the season, the mode and the weather
- Network battles: a room with a "Ready" mark before the start, a minute at most after the first
- Network battles: join a battle already on, on your own vehicle, in place of a bot of your nation
- Network battles: a leaver is replaced by a bot; once knocked out you may leave without a loss
- Statistics are kept on the site, for local and network battles alike; no sign-in needed
- Battle history from earlier versions stays in the browser and is not carried over

## 0.4.0

A 3D hangar for a garage, a new look of the maps, heavier-feeling tanks and a prototype of the Breakthrough mode.

### Minor Changes

- Garage: a 3D hangar of your nation with the selected vehicle on a turntable; drag to look around it
- No named maps any more: pick a season (spring is new), a weather and a mode; the country is new every battle
- Maps: a low-poly look with softer light, a light haze and cartoon clouds
- Maps: many kinds of houses, trees and rocks, a few of them on each map; villages, towns and factories differ
- Maps: roads are the country's own and leave the map through tunnels; smoother hills; ways round on the flanks
- Trees: a tank fells a tree at speed and loses speed; light tanks fell none
- New mode "Breakthrough" (a prototype, picked in the garage): take three sectors one after another, or hold them
- Breakthrough: a larger map, tanks come back, the attackers have limited reserves, 8-minute battles
- Tanks rock on their suspension: from their own shot, a hit, a blast nearby, pulling away, braking and turning
- The camera is knocked by shots, hits and blasts from the side they come from
- Explosions, shell bursts and hits are bigger and brighter: fire, smoke, flying earth, a flash of light
- The top of the battle screen is the same in every mode: bars from the clock and the circles by their letters
- Bots keep away from the map's edge and from woods, and go back for shells

## 0.3.0

A new battle mode, Frontline, and sneakier scouts.

### Minor Changes

- New mode "Frontline": five points to hold, both bases and three across the middle
- Frontline: each side has reserves, shown as two bars at the top; out of reserves means defeat
- Frontline: a knocked-out tank is back at its base in 15 seconds
- Frontline: shells are topped up on any point your side holds, not only at the base
- The USSR is red and Germany blue everywhere in battle; the "spotted" lamp is a bulb on the vehicle panel
- Bots: each side picks one of several tactics for a Frontline battle, so no two play alike
- Bots: scouts go round the edge of the map into the enemy rear, for the artillery first
- Bots: scouts fire on the move almost without a pause and take points nobody guards

## 0.2.6

Garage polish.

### Patch Changes

- Garage: the selected vehicle turns smoothly
- Garage: a still background instead of the battlefield behind the menu, less load on the GPU

## 0.2.5

### Patch Changes

- Bug fixes and optimisation: tidier maps, hit boxes on slopes, smarter bots, faster scenery

## 0.2.4

### Patch Changes

- Bug fixes and optimisation: bots shoot from short halts, more accurate shells, smoother sound and shadows

## 0.2.3

### Patch Changes

- Bug fixes and optimisation: smarter bots, splash damage, base capture draws, smoother frame rate

## 0.2.2

### Patch Changes

- Bug fixes and optimisation: point-blank shots, bot driving and orders, camera, sound, site loading

## 0.2.1

### Patch Changes

- Garage: copyright line with the game version and a GitHub link in the bottom-left corner

## 0.2.0

Two Lend-Lease vehicles, detailed tank models, a voice for every engine and gun, and battle statistics.

### Minor Changes

- New vehicles: M4A2 Sherman medium tank and SU-57 tank destroyer (Lend-Lease, USSR)
- Tanks look new: weathered paint and camouflage, hatches, grilles, tools and tracks that run
- Winter whitewash on vehicles; dust, mud or slush on the lower plates by season
- Sound: every engine and gun has its own voice; nearby tanks are heard, far shots arrive late
- Aiming: a dispersion circle on the gun's line of fire shows where the shell may land
- Light tanks can fire on the move; tank destroyers and SPGs have to stop to aim
- Battle statistics per vehicle in the garage: battles, wins, kills, damage, medals
- Garage: map, mode and weather are picked from cards with a shot of each map
- Weather is a choice of its own: any map can be played in any weather, or a random one
- Garage: vehicles are sorted by class; the last battle report opens as a dialog
- Vehicle panel: a top-down diagram shows broken modules, wounded crew and where hits landed
- Shell tiles show a drawing and the rounds left; the minimap shows only the battlefield
- Leave the battle from the pause screen, or with Enter once knocked out (counts as a defeat)
- The camera stays on your wreck for 4 s before it goes to a teammate
- Small crews: in the T-60, T-70 and Pz II F the commander also lays or loads the gun
- The strike plane (V) is switched off for now

## 0.1.3

Two new tank destroyers, a lake country map and a cleaner battle screen.

### Patch Changes

- New vehicles: ISU-152 and Sturmtiger with a 380 mm rocket mortar that loads only at a halt
- New terrain type, lake country, and the map "Karelia": conifer forests, lakes and rocks
- Every terrain type has its own trees and house style: steppe acacia, mountain larch, coast cypress
- Status panel lists only broken modules and wounded crew; ribbons fade out 7 s after their last event
- Starting places in the line-up are dealt at random every battle
- Bots: a retreating tank drives all the way to cover and fights from there
- Bots: scouts shoot back when spotted up close; a target one shot from death goes first
- Bots do not fire into rocks and hedgehogs, or a rocket mortar round next to a friend
- Small obstacles no longer let a fast shell slip through
- Guns recoil when fired; the sound mute setting is remembered

## 0.1.2

Smarter bots, a round of combat fixes and smoother frames.

### Patch Changes

- Bots: a badly hurt tank falls back to cover once and fights from there instead of running to its base
- Bots: a hull-down target is no longer safe — they shoot at the turret showing over the crest
- Shells no longer pass through a rock to a tank right behind it
- HE bursting on the ground or a wall in front of a tank now damages it with the splash
- Ramming: the double damage and the ribbon go to whoever actually rammed
- Artillery lands where the marker shows at any frame rate
- Shots stay inside the reticle circle
- A tank destroyer with a broken track no longer turns its hull
- Both teams destroyed at the same moment is a draw
- No more frame drops from gun smoke in the sniper view, or a freeze when the result screen appears
- Shadows in the artillery view are drawn where you are looking

## 0.1.1

### Patch Changes

- Links to the game now show a title, a description and a preview picture in chats and social networks

## 0.1.0

First public release: the prototype is live at [tanks.miksoft.pro](https://tanks.miksoft.pro).

### Minor Changes

- Team battles 7 vs 7, USSR vs Germany, 1943: Standard, Encounter and Assault modes with base capture
- A new procedural 900 × 900 m map every battle: five terrain types, eight named maps, weather, seasons
- 28 vehicles in five classes, each with its own armour, gun, speed, view range and camouflage
- World of Tanks style armour: impact angle, normalisation, ricochet, weak zones, AP / APCR / HE shells
- Modules, crew, consumables, fire, ammo rack detonation and ramming
- Spotting with camouflage, bushes, line of sight and shared team vision
- Team bots with roles: scouts, strike groups, tank destroyers and SPGs
- Arcade, sniper and artillery views, penetration-coloured reticle, gun marker, reload ring
- Ribbons, medals, hit log, scoreboard, minimap, post-battle report, team signals
- Procedural sound with stereo panning
- Added this changelog
