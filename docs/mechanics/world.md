# World

Code: `game/world/terrain/`, `game/world/props/`, `game/world/buildings/`; numbers: `WORLD`, `WORLD_HALF`, `TERRAIN_RES`

## Terrain

- World ±450 m, heightmap 256 × 256 (≈ 3.5 m per cell), bilinear sampling; beyond the edge — a wall.
- The ground (`game/world/terrain/mesh.ts`) is lit smooth; its paint has a faint low-poly grain: every triangle's corners are half their own colour, half the mean of the three (`TERRAIN_GEN.facetShare`), ±2.5 % by the triangle (`facetTone`). Same triangle count as a plain grid, one draw call.
- The base terrain is baked into the grid: `17 · k · (0.8 · fbm(0.0038) + 0.4 · noise(0.0016)) + 1.3 · noise(0.03)` (k = 0.75–1.2 per map; the second term is a long swell of ~600 m under the hills), then thermal erosion: soil slides off any slope steeper than `maxSlope` = 0.3 (≈ 17°) until none remain, then three passes of a 1-2-1 blur (`smoothPasses`) that round the creases the erosion leaves at a hill's top and foot. High hills become rounded plateaus with passable slopes; the lowest ground is squeezed into a flat lowland just above the water (`RELIEF.floor`), so only lakes, bogs and the river hold water. Height = `8 + terrain`; along the perimeter (80 m) mountains up to +70 m with noise (outside erosion), snow above ~50 m. A road does not climb the rim: it runs level into it and ends at a closed tunnel (`ROADS.tunnel`): the mountains are cut away within 9–22 m of the road's last 34 m, and a stone portal with shut steel gates stands at its end (a collider; not built where the rim behind is under 7 m high, as at a coast's corner).
- Bases (r 70) and settlements (village r 50, city r 95) are flattened to their mean height; the transition to natural terrain is stretched over 0.55–1.7 r so there is no cliff at the boundary.
- Base bank (`BASE_BANK`, `bank.ts`; always in a Frontline, otherwise 50 % of maps): an earth arc 3.2 m high, 92 m from the base centre toward the enemy (±55° of the way to it, gone by ±75°), cut through within 7–17 m of a road or a lane. It hides the tanks standing at the base from level ground beyond it; a tank behind its crest is hull-down. The level ground of the base then reaches the bank's far foot (106 m instead of 70), so on a hillside the bank's face and the slope do not add up into a wall. It is terrain: no collider, no extra geometry.
- A river is present on roughly half the maps (`riverChance`); without a river — three open passages and a city in the centre, plus an outer lane on each flank (below). The crossings are spread over 600 m across the axis (430 m on a coast). Meander `x = 45·sin(0.011 z + φ) + 25·noise`, width 18 m, bed −3.9, water at −1.5; at the fords (z = 0, ±215) the bed is raised to −2 — passable with slowdown. The banks rise to the surrounding terrain over 60 m, mud strip ±16 m.

## Map archetypes (`ARCHETYPES`, `game/world/terrain/style.ts`)

First the terrain type is picked (randomly by weight); it sets the relief, seasons, number of forests, villages, lakes, swamps, bushes, rocks and haystacks, and the chance of a river and a railway (the archetype, its season, the flank revetments, the sea side and the railway are rolled from a separate RNG; weather and mode from their own):

| Archetype              | Weight | Relief                                     | Special                                                                                |
| ---------------------- | ------ | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| central Russia (mixed) | 34 %   | as before                                  | river 50 %, railway 30 % on dry maps                                                   |
| steppe                 | 16 %   | almost flat, gullies up to 6.5 m           | 1–4 forests, fields, 70 haystacks, river 30 %, railway 90 %                            |
| swamps                 | 14 %   | plain                                      | 11–16 forests, 5–8 swamps (water 0.5–1 m, passable slowly), corduroy roads; dark water |
| mountain pass          | 12 %   | ridge +24 m across the axis, three saddles | no river; crests rocky, snow-covered in winter                                         |
| coast                  | 14 %   | as central Russia                          | one flank runs into the sea with a beach (sand 0.85), no mountains on that side        |
| lake country           | 10 %   | as central Russia                          | 9–13 conifer forests, 3–4 lakes (2–3 with a river), 130 rocks, few fields, no railway  |

- Two more relief styles are rolled from a stream of their own (`rollLayoutExtras`) in place of the map's rolled one: **heights** (18 % of central Russia, coast and lake maps) — one broad hill of 12 m, 250 m out on a flank on the line between the sides (flat top r 45 m, gone by 190 m), the other flank 4 m lower; on a coast the hill is on the inland flank. **Knolls** (16 % of those maps, 35 % of steppe maps instead of the gullies) — a plain with rounded mounds 4.5–8 m high and 38–62 m in radius, at most one per 150 m cell (about three cells in five).
- Gullies: zeros of low-frequency noise, cut 6.5 m down; after erosion — gentle hollows ~45 m wide.
- Swamps: a shallow bowl with a flat boggy shore (mud up to 1.45 r); unlike lakes they can lie across a road — the road then runs on a corduroy-road embankment (`withCauseway`).
- Mountain pass: the ridge height falls off from 55 to 210 m from the centre line, saddles 28–85 m wide exactly on the lane lines (lane anchors have no lateral scatter).
- Coast: from 240 m from the axis towards the sea the ground drops to a seabed of −6.5 m by 330 m; the water plane is 6 times wider than the map, the sea runs to the horizon. Villages, forests, lakes and swamps keep away from the beach (centre no farther than 210 m − radius); river crossings are shifted away from the sea.

## Railway (`game/world/terrain/railway.ts`, `RAIL`)

- Straight along the line equidistant from the bases (across the axis, through the middle), from the foot of the mountains to the foot (on the coast — to the beach). Railhead = smoothed profile of the natural terrain (window ±80 m, three passes) + 1.8 m: an embankment over lowlands, a cutting through high ground; crest 7 m, slopes 0.45 (passable slowly), at the ends the embankment tapers to nothing.
- At roads (8–22 m) the embankment drops to ground level — level crossings; through the city (centre) it runs at street level, the ruins, church and workshops keep clear of the tracks. Villages, forests and lakes — farther than 18 m + radius.
- Sleepers every 1.6 m, rails in 6 m pieces following the terrain; 1–2 freight trains of 3–6 wagons stand on the tracks outside crossings and bases — hard cover (full-height collider).

## Revetments (`game/world/buildings/revetments.ts`, `STRUCTURES.revetment`)

- An earthwork "U" 1.25 m high with sandbags on top, open to the rear: a frontal bank of 8.5 m and two side banks of 6 m. On every map: 2–3 before each base, 112–145 m out (beyond the base bank), facing the enemy, and 1–2 on each side's approach to every neutral circle (38–58 m from its centre, 30–55 m to one side of the way in): cover for whoever comes to take it. With `features.revetments` (50 % of maps): one more on the highest open ground of each flank in each half (40–200 m from the middle line, 170–340 m out from the axis), overlooking the middle. Placed only on flat open ground no closer than 30 m to roads and lanes (so bots on the march do not drive into the "U"); they cover the hull, the turret fires over the top.

## Frontline points (`POINTS`, `game/world/terrain/points.ts`, `game/world/buildings/places.ts`)

- The layout is rolled from the flank stream (`flankRnd`): in line or staggered (50 %: the flank points 90 m off the middle line, one toward each base, by a coin which way; a pass keeps them in its saddles), and where the town stands (60 % the middle point, 40 % a flank one: the flank away from a sea, else by a coin). The highway follows the lane through the town, the road across goes through all three points.
- Every point without the town is a place (`NeutralPoint.place`), no kind twice on a map. The middle point, when the town is on a flank: a height or open ground. A flank point, one of:

| Place  | What stands there                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| hamlet | 4–6 houses and barns in the map's house style, three low stone walls along the circle's edge                                          |
| church | a shelled church with a three-sided yard wall, the shells of two houses                                                               |
| yard   | a kolkhoz yard: two warehouses (9–10 × 17–21 m) and a water tower, two stone walls                                                    |
| height | the ground of the point raised 6 m above what lies around it, two revetments on each side's approach (never within 90 m of a railway) |
| grove  | a wood of r 58 m around the point; the circle itself stays bare                                                                       |

- Buildings stand on a ring 39–57 m from the point's centre (the circle is 30 m), clear of the roads and the lanes, each try at a random bearing. The stone walls stand 35 m out, along the circle.
- The revetments on the approaches face across the point, whichever half of the map it lies in.

## Weather and time of day (`WEATHER`, `client/src/render/environment.ts`, `client/src/fx/precipitation.ts`)

- Rolled from a separate RNG by season: clear, overcast, dawn, dusk, fog, rain (summer, autumn), snowfall (winter). Changes the tint of the sky and fog, the light (at dawn and dusk a low sun from its own side and long shadows), the fog distance (fog — 22 % of normal; in clear weather a haze still starts at 100–130 m and closes at 720–840 m by season, `SKY.fogNear`/`fogFar`, so the far side of the map is never sharp; the satellite view has its own range) and the view range of all vehicles (see spotting).
- Clouds: in fair weather (clear, dawn, dusk) the sky has cartoon heaps (`client/src/render/puffs.ts`, `CLOUDS.puffs`): 22–26 faceted clouds with flat bottoms, 110–260 m long, drifting 240–420 m up across a 3 km square round the map; five shapes, instanced, unlit, hidden from the satellite view. Overcast and rain keep the flat noise layer of `client/src/render/clouds.ts`; fog and snowfall have no clouds.
- Rain and snow: 2600 / 2200 particles in a box around the camera, movement entirely in the shader (one draw call, no buffer uploads); hidden in the top-down view. Rain makes noise (looped filtered noise).

## The player's choice: season, weather, mode

There are no named maps. In the garage the player picks a season (`SeasonId`: spring, summer, autumn, winter, or «Случайное» (Random)), a weather and a battle mode; everything else is rolled anew for every battle from a random seed: the terrain type, the relief, whether there is a river, a railway, lakes, how many villages and woods, where they stand, the building and tree sets, the damage of each zone. A map has a town or a factory district in its middle unless the roll leaves it out (`TERRAIN_GEN.noTown`, 25 % of maps; a Frontline always has one, its middle point stands in it). With a random season each terrain type has its own odds (`ARCHETYPES[..].seasons`). A random weather is rolled for the season; a fixed choice is one of clear, overcast, dawn, dusk, fog or «Осадки» (Precipitation: snowfall in winter, rain otherwise).

Spring is the season of young leaves: lighter and yellower crowns than in summer, one leafy tree in ten in blossom (`CROWNS.blossomShare`), fresh green fields with ploughed plots, darker wet roads; it plays as summer does (full foliage for concealment, rain, the summer paint of the vehicles with mud on the lower plates).

## Terrain styles and seasons

- Style (`relief_`): hills (as above), plain (amplitude ×0.4, wider waves), ridges (ridged noise stretched 3:1 in a random direction: long crests and troughs), valley (a lowland along the base-to-base axis, rising towards the flanks by +16 m at 110–420 m from the axis). Erosion with slope ≤ 0.3 is applied to all of them.
- Season (`season`): spring, summer, autumn, winter (picked in the garage, or rolled by the terrain type's odds). The ground and minimap palette is in `GROUND_PALETTE`; sky, fog and light in `SKY` (`game/config/render.ts`). Tree crowns are coloured via instanceColor by species: in summer green with variation (birch and willow lighter, oak and spruce darker), in autumn deciduous trees from red to yellow (birch and poplar yellow, oak brown), in winter deciduous trees and the larch are leafless (the stem and forked boughs in the outline of the crown, `TWIGS`), the other conifers stay green; in autumn 30 % of the leafy trees (`TWIGS.autumnShare`) stand leafless already among the coloured ones. In winter the snow on the mountains sits lower, a bush is a tuft of bare rods (`TWIGS.bush`; it barely hides a tank: `SPOTTING.bareBushCamo`), haystacks are faded, water is dark and matte.
- The share of fields and meadows on the map is random (`zoneCut`). A field is a patchwork of 64 m plots (`TERRAIN_GEN.plots`): ripe grain, ploughed earth or a green crop, each plot one tone.
- Winter: snow on the roofs, snow caps on every tier of a conifer, snow on the top faces of the stones, ice floes on the river, the lakes and the sea (`ROCKS.floes`; a look only).

## Map features (`features`)

- Centre: the town (65 %) or a factory district (35 %): up to five brick workshops with piers and rows of windows under the map's roof (a gable, a saw-tooth or flat with a lantern: `kit.hallRoof`), a 24 m chimney, a brick yard wall with gaps. A workshop picks its position, shifting away from the river and roads.
- Damage by zone (`BUILDING_KIT.damage`, `zoneDamage` in `game/world/buildings/damage.ts`): every town, factory and village has its own damage, 0 (whole) to 1 (flattened), from its place on the map: town 0.3–0.9, factory 0.15–0.75, village 0–0.4. Each building rolls its state from it. A workshop is whole, gutted (the four walls stand open to the sky over bare trusses) or ruined (walls broken down in steps); in a village the damage is the share of log houses that burnt down to the bottom logs and the stove with its chimney.
- Villages: a church (70 %; on maps with chapels — a chapel) or a well; stone walls (50 %, OBB 1.1 m high, hull-down cover); an orchard (45 %, a 5×5 grid of low trees nearby).
- Farmsteads (65 % of maps, 1–3): a log house (or a brick house) and a barn facing each other, a fence, sometimes a wall and an orchard; terrain flattening as for villages (r 22).
- Windmill (45 %): the highest open point out of 60 candidates away from the river, roads, forests and lakes; tower, roof, four sails.
- Pillboxes (50 %): concrete boxes 7×5.5×2.4 m with an embrasure, one on each side of the lane halfway to the crossing, offset 17 m sideways from the road.
- Anti-tank obstacles (40 % Czech hedgehogs, 25 % dragon's teeth): rows on both sides of the road halfway to the crossing, the road itself stays clear; for collisions and shells they are "rocks" of r 1.1.
- Avenues (50 %): trees of the map's avenue species every 11 m on both sides of some roads, outside settlements and crossings.

## Biomes

Written into the grid: field (plots), meadow, forest, mountain, road, water, mud, village, city, base, sand (beach), railway (ballast). They determine the vertex colour and the speed factor. A wood, a settlement's ground and the trodden ground of a base or a neutral point are not discs: the outline is the patch's circle squeezed along an axis of its own and pulled in by a few waves round it (`patchReach` in `game/world/terrain/patch.ts`, `PATCH_SHAPE`: a wood by up to 46 % of its radius, a settlement 30 %, a base 26 %), so the minimap shows lobed blots. The outline never reaches past the circle: whatever keeps clear of the circle keeps clear of the patch; the trees of a wood grow only inside the outline.

## Roads and lanes

- Lanes (`terrain.lanes`, the bots' routes; not painted): one to every crossing, or to each of the three passages when there is no river: base → base gate → two intermediate points → crossing → two points → gate → base. The gates are spread 45 m apart across the axis and 40 m from the base centre; the intermediate points are shifted sideways by ±35–45 m.
- Outer lanes (`FLANKS`, `flanks.ts`; a map without a river, not in a Frontline, not over a pass, not on the flank a sea takes): one more lane on each flank, its middle 292–312 m out from the axis, leaving the base by the gate of the lane next to it. A wood of r 48–62 m stands at its middle: the way round is a hidden one. The teams' `pincer` and `fork` tactics take the outermost lanes, so these are used.
- Roads (`ROADS`, `roads.ts`) are the country's, not the battle's. The highway follows the lane through the town, passes each base 62 m to one side and leaves the map over both edges. A map without a river, a railway or a pass also has a road across: through the middle of every lane (in a Frontline, through «B», «C» and «D»), from one flank over the edge of the map to the other; on a coast it ends on the beach. On a river map every other bridge gets a road from the nearest road on one bank to the nearest on the other. A village within 300 m of a road gets a lane to it (not across the river, not past a base or a neutral circle).
- A road is drawn as a ribbon over the ground (`roadMesh.ts`, `ROAD_LOOK`): a verge 8.6 m wide and the roadway 5.8 m wide a few centimetres above it, in rows every 3 m that follow the ground mesh's own triangles; all roads are one mesh; a road that ends inside the map runs out to a point. The road biome under it still sets the speed.
- A road is a Catmull-Rom spline through its points with a 12 m step (`smoothPath`); the sections between fixed points (embankment and bridge deck) stay straight. Road biome width 9 m. The nearest-road lookup goes through a 48 m grid (exact within a 24 m radius), distant queries scan all segments. The lanes are kept in a second network (`terrain.tracks`): houses, trees, wagons, lakes and revetments keep clear of both (`routeDist`), the railway bank and the base bank come down at both, and a causeway carries both through a hollow.
- Lakes only in lowlands: centre below 13 m and the ring at 2.5 r below 15 m; a basin around the lake: the ground is held no higher than water level + 4 m out to 1.4 r and returns to natural terrain by 2.8 r. The river bank is stretched if the surrounding ground is high; the side slopes of bridge embankments widen in proportion to the height (gradient ≤ 0.33).

## Settlements

- 2 villages: a church (a nave with an apse, an onion dome on a drum, a bell tower with an open belfry under a tent roof; or a chapel, or a well) in the centre, 8–11 log houses and barns along two crossing streets, windows, chimneys, fences around. Depending on the map's building kit (see below) some of the log houses are two-storey brick houses, the barns are kolkhoz warehouses, and one village has a water tower.
- The town at the central ford (`game/world/buildings/ruins.ts`): a grid of 24 m blocks of houses two to four floors high (3 m a floor) on lots of 9–14 m, in five wall colours, under the roofs the map's kit holds (2–3 of: hipped, gabled, flat behind a parapet, with a corner turret); some have a shop on the ground floor or a balcony. A house stands whole or is hit, the worse the more damage the town has: half of it fallen, only the gable ends standing, a burnt-out shell, one corner over a heap of rubble. Every standing piece of wall is its own collider as tall as it is drawn. A half-ruined church with a tower, the main street along the ford.
- Every building is an OBB with height: cannot be driven through, shot through or seen through.

## Tree species and building kit (`FLORA`, `BUILDING_KIT`, `rollFlora`/`rollKit` in `game/world/terrain/style.ts`)

Each map takes only a limited set out of the thirteen species and four new buildings, so maps differ from one another. Both rolls come from their own seed-based RNGs (`terrain.flora`, `terrain.kit`) and do not shift the map layout.

| Species    | Where                                    | Look                                                  |
| ---------- | ---------------------------------------- | ----------------------------------------------------- |
| pine       | conifer                                  | cone, reddish trunk                                   |
| spruce     | conifer                                  | three tiered cones, dark                              |
| larch      | conifer (pass)                           | two open cones; gold in autumn, bare in winter        |
| stone pine | conifer (coast)                          | flat umbrella crown on a tall bare trunk              |
| cypress    | avenue (coast)                           | dark narrow column                                    |
| acacia     | deciduous, avenue (steppe, coast)        | wide flat-topped crown, short trunk                   |
| alder      | deciduous, avenue (swamps, lake country) | dark narrow egg                                       |
| linden     | deciduous, avenue                        | rounded crown (the former "deciduous")                |
| birch      | deciduous, avenue                        | narrow elongated crown, white trunk, yellow in autumn |
| oak        | deciduous                                | wide low crown, thick short trunk, brown in autumn    |
| poplar     | avenue                                   | tall column (≈ 14 m)                                  |
| willow     | by water                                 | dome with drooping branches, low thick trunk          |
| apple      | orchards                                 | low wide crown                                        |

- Roles: the conifer species (pine / spruce), deciduous (linden / birch / oak), avenue (linden / birch / poplar) and willow by water — by archetype weights (`FLORA`), and each archetype has species the others do not: steppe — acacia shelter belts, oak, poplars; swamps — alder and birch, often willow; mountain pass — larch or spruce; coast — stone pines, cypress or poplar avenues; lake country — spruce and pine (65–85 % of the forest) with birch. One species per role, so the extra species cost no draw calls. The share of conifers in forests is also specific to each map (`coniferShare`).
- Willow is rolled instead of a separate avenue species (avenues are then made of the map's deciduous species), so a map has 2–3 species plus apple trees in orchards. Willows grow in forests and among the lone trees within ~30 m of a river, lake or swamp; if there are fewer than 15 of them on the map, they become the map's deciduous species (a separate mesh is not worth a handful of trees).
- House style by archetype (`STRUCTURES.houseStyle`, colours only): log walls and red roofs in central Russia, whitewashed walls under thatch in the steppe, dark logs under thatch in the swamps, stone under slate on the pass, plaster and tiles on the coast, dark logs and plank roofs in the lake country.
- House and barn forms (`BUILDING_KIT.houseForms` / `barnForms`, `game/world/buildings/houses.ts`): six forms of house (plain gable, with a porch, hipped roof, L-shaped with a wing, with a lean-to store, with a garret) and four of barn (plain, with a cart shed, an open hay shed, a long cowshed); a map builds 2–3 of the house forms and 1–2 of the barn forms. Every house has a stone footing, windows framed in the map's trim colour (white, blue, green or ochre: `BUILDING_KIT.trims`) with sills, a door, a capped chimney, the wall running up into the gable ends and a roof tone of its own; a log house is laid in six courses whose ends cross at the corners. 70 % of the houses have something in the yard: the game has six kinds (woodpile, outhouse, root cellar, shed, cart, table and bench), a map 2–3 of them; all but the table are colliders. The main box is the same in every form; an added part has its own collider and is left out where it would stand on a road, in water or in another building. Looks are rolled from a stream of their own (`BuildContext.look`).
- Village public buildings (`game/world/buildings/public.ts`): the game has six (a school, a shop, a smithy, a granary on stilts, a fire watchtower, the village council), a map has 2–3 of them and a village builds up to two, before its houses. The village well is one of three per map (roofed, a sweep well, a windlass under a lid); on 45 % of maps the churches are wooden tent churches instead of stone ones.
- Buildings (`BUILDING_KIT`): a chapel instead of the village church (35 % of maps; whitewashed, with a bell tower and a spire); two-storey brick houses (50 % of maps, 15–40 % of village log houses and farmstead houses); kolkhoz warehouses instead of village barns (50 %; 9–10 × 17–21 m, placed only if all corners are on dry ground off the roads); a water tower at the edge of the first village (45 %; brick shaft, wooden tank, 15 m). All are OBBs with height, like the other houses: cannot be driven through, a shell hits the box, they block view.

## Props (InstancedMesh)

- Trees: in forests (`PROPS.forestTrees`: about one per 8 × 8 m) the map's conifer and deciduous species, 260 lone trees across the map, avenues, orchards. The trunks of all species — one InstancedMesh (scale and bark colour per instance), crowns — one mesh per species, and only for the species present on the map: usually 3–4 crown meshes + trunks. A crown is faceted and flat shaded: lumps of leaves (jittered icosahedra) or tiers of needles (six-sided cones), 40–80 triangles, with its shade baked into the vertices (`CROWNS`); every tree is a little taller or squatter than the next. In autumn 40 % of the leafy trees take a colour from the common reds and golds instead of their species' own.
- Trees against a hull (`DRIVE.tree`): a vehicle lighter than 500 (the light tanks and light self-propelled guns) fells none, a trunk stops it like a rock. A heavier one fells a tree it hits at 3 m/s or faster (× the tree's scale; 1.1 s fall in the direction of travel) and at once keeps only 8 % (at 500) to 30 % (at 1300 and above) of its speed: a wood is crossed by ramming, backing off and running up again. Shells do not stop at trees but bring down those they pass (see `combat.md`). Bots steer round trees and plan their way round the woods (see bots).
- Bushes: 60 shrub clusters of 3–8 at forest edges and in meadows; standing in a bush = +0.35 camouflage.
- Stones (`ROCKS`, `game/world/props/rocks.ts`): the game has ten kinds (boulder, slab, standing stone, split stone, spire, river-worn stone, block, wedge, heap, table); a map takes 3–4 of them and one of five colours of rock, from a stream of its own (`terrain.stone`). 30 % of the stones placed away from the mountains are outcrops: a big stone of r 3.4–4.8 m with 3–6 smaller ones against it, no two within 70 m, clear of roads and lanes.
- Rocks: by archetype (`rocks`: 70 central Russia and coast, 35 steppe, 45 swamps, 110 pass, 130 lake country), in the mountains and meadows; impassable, they stop shells flying below their top (0.5–1.8 r by the kind of stone, hedgehogs and dragon's teeth 1.5 m): a shell passing over a rock flies on. The check is against the whole flight segment, so a small obstacle cannot be skipped between two steps.
- Haystacks (35, in fields) get crushed; fences in villages get knocked down.

## Performance

- Frame cap: 60 in battle, 10 in the garage, where the battle scene is not drawn and only the hangar with the selected vehicle is, at 60 by a loop of its own (`RENDER` in `game/config/render.ts`); frames are scheduled with a 1/60 s step, so on 75–240 Hz displays the result is an even 60 fps (`client/src/render/framePacer.ts`). A paused battle redraws the picture only when the view changes (a shake settling, a resize).
- Render resolution is adaptive: scale 0.75–1.25 × devicePixelRatio (not above 1.25). If over a second the frames are on average 30 % longer than the target (1/60 s; on 60 Hz that is ≈ 30 % of vsyncs missed) — the scale drops by 0.125; if the overshoot is < 5 % — it rises after a pause (6 s, doubled on every rollback). The current scale is shown in the `P` overlay. Particle size accounts for the render scale and does not change along with it.
- Tone curve: Khronos PBR Neutral with exposure 1.6 (`GRADE`), which keeps the palette's hues; the sky light is strong (`SkyDef.hemiI`) so shadows stay light.
- Shadows PCF 2048², the terrain casts no shadows (only receives them). The next map is generated during the result screen, shaders are compiled at startup.
- The HUD writes only changed values to the DOM; the minimap updates 20 times a second, the scoreboard (Tab) — 4 times.
