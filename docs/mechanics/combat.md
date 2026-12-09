# Combat

Code: `game/combat/armor.ts`, `game/combat/shells.ts`, `game/combat/ballistics.ts`, `Tank.fire`; numbers: `COMBAT`, `AMMO`, guns in `TANKS` (`game/config/`)

## Firing

- The shell leaves the muzzle along the barrel direction and lands somewhere inside the dispersion circle: radius (m per 100 m) = `dispersion · (1 + bloom)`, Gaussian with the circle = 2σ, clipped at 2σ (more shells near the centre than at the rim).
- `bloom` is the larger of what the movement gives and what is left from before. Movement gives `aimSpread · (speed / top speed + 0.33 · hull turn rate + 0.14 · (turret traverse rate + gun laying rate))`, rates in rad/s. Firing adds 2.5 (autocannons 0.35). It decays exponentially with the time constant `aimTime / 3` and never exceeds 16.
- `aimSpread` is the bloom at top speed, by class (`DRIVE.aimSpread`): light 4, medium 9, heavy 10, TD 12, SPG 14; a vehicle may set its own (`TankDef.aimSpread`). So a light tank at full speed has a circle 5 times the aimed one and can fire on the move, a tank destroyer 13 times and has to stop.
- The two numbers a vehicle converges by, `gun.aimTime` (how fast the circle closes) and `aimSpread` (how wide it opens), are the ones upgrades will change (`Tank.aimSpread` is the place to apply them).
- Damaged gun: dispersion ×1.5 and elevation speed ×0.5 for 12 s.
- Elevation is solved analytically (`solveElevation`) from the range and the height difference to the aim point: low trajectory for tanks, high for howitzers. The resulting world direction is converted into the turret frame, so hull pitch and roll on a slope are compensated. The shell flies with gravity 9.8.

## Shells (keys 1/2/3)

| Type | Penetration | Damage | Velocity | Normalisation | Ricochet | Special                           |
| ---- | ----------- | ------ | -------- | ------------- | -------- | --------------------------------- |
| AP   | ×1.0        | ×1.0   | ×1.0     | 5°            | > 70°    | standard                          |
| APCR | ×1.32       | ×0.88  | ×1.25    | 2°            | > 70°    | up to 12 rounds                   |
| HE   | ×0.3        | ×1.45  | ×0.85    | 0°            | none     | splash, damage on non-penetration |

- Switching the type on a loaded gun costs up to 2.5 s of reload.
- A click during the last 0.3 s of the reload is remembered: the shot goes off the moment the gun is loaded (switching the shell cancels it). The end of the reload for guns with a reload of 2 s or more is marked by a short beep.
- Howitzers (SU-122, Hummel) are loaded with HE by default, splash 6–7.5 m.
- A tree stops a shell: the first tree whose trunk it passes within 0.7 m × the tree's scale, below the tree's top, falls the way the shell flies and the shell bursts on it (`COMBAT.treeTrunk`, `Props.shellTree`). A shell that bursts on a building, a rock, a tree or a supply station shows a burst with a flash, even an AP one (`Impact.solid`). A shell into a building or onto a bridge's deck damages it, and an HE blast damages the buildings and bridges round it (`Buildings.shellHit`, `deckHit`, `blast`; numbers in `world.md`, Destruction). An artillery HE shell (any SPG's) brings down every tree, haystack and fence inside its blast circle, the ring drawn on the ground; a rocket mortar's shock wave does it within 1.3 × its blast (`fellRadius` in `game/combat/shells.ts`).

## Hit (`testShell`)

- The flight segment for the frame is tested against the hull and turret boxes (OBB), houses, rocks and terrain. The first along the path wins (a rock, a wall or the ground in front of a tank stops the shell; an HE burst there still catches the tank with its splash). A box inside which the segment starts does not count as a hit: a barrel pushed into a wall fires through it outward. Destroyed tanks are cover: the shell is absorbed without damage.
- The face is chosen by the normal: front / side / rear / roof; the turret has its own values. Hull side below the top of the running gear = **track**.
- Impact angle θ between the shell and the plate normal. If calibre ≥ 3 × thickness — no ricochet, normalisation ×1.4. Otherwise AP/APCR ricochet at θ > 70°.
- Effective armour = nominal / cos(θ − normalisation). Penetration = `pen · (1 ± 25 %)` ≥ effective → damage `dmg · (1 ± 25 %)`.
- HE on non-penetration: `dmg · 0.5 − armour · 1.1` (not less than 0).

## Weak zones (`ZONES`, `plateAt` in `game/combat/armor.ts`)

The hitboxes are the hull and the turret (or casemate) plus a small commander's cupola box and, behind a casemate with a low open bay (Marder III), a box for the bay that counts as the casemate. The hull box runs out to the ends of the tracks (`ShapeDef.hullZ` sets its ends by hand for a lorry or a half-track) and is cut to the hull's side silhouette (`game/tank/model/silhouette.ts`): a shell that enters the box over a low nose, a glacis or a stepped front deck flies on through that air to the plate it really meets, or out again. A glacis or a superstructure's front plate found this way is the front, a deck the roof; a lorry's or a half-track's box stays plain. the zone is determined by the hit point inside the box, so the shell test gets hardly any more expensive.

| Zone               | Where                                                                                                                                                                                                                               | Armour                                                                                                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lower glacis       | hull front, lower 45 % of the height                                                                                                                                                                                                | `armor.lowerFront` or front × 0.75 (100 mm on the Tiger)                                                                                                                   |
| Gun mantlet        | turret (casemate) front, across the mantlet width (`gunLook.mantletW`, otherwise 35 %) round the gun (off the centre line on a casemate whose mount is: ISU-152, StuG III, Sturmtiger) and ±30 % of the height around the trunnions | turret front × 1.3; a penetration damages the gun with a 50 % chance                                                                                                       |
| Commander's cupola | a 0.6 × 0.6 × 0.3 m box on the roof where `turretLook.cupola` is (none on open casemates)                                                                                                                                           | turret side × 0.7, from above — roof; a penetration wounds the commander with a 60 % chance                                                                                |
| Side skirts        | hull side when `hullLook.skirts`, turret side and rear when `turretLook.skirts`                                                                                                                                                     | +4 mm against AP and APCR; HE bursts on the skirt: no penetration, non-penetration damage × 0.35; a shell through it wounds the crew or hits the ammo rack × 0.55 as often |

- A vehicle with skirts (Pz. IV H, StuG III G; the Pz. IV J and StuG III F have none) also takes HE fragments better: their chance to wound the crew or jam the ring × 0.55, to break the track (a direct hit low on the side or fragments) × 0.5 with skirts on the hull (`ZONES.screenTrack`), blast damage from a burst beside it × 0.8 (`ZONES.screenGuard`, `ZONES.screenSplash`).
- The reticle is coloured by the plate under it: a line from the muzzle to the aim point on the tank; the line under the reticle shows the effective armour of that plate and the zone («нижний лист» (lower glacis), «маска» (mantlet), «башенка» (cupola), «экран» (skirt)) or «рикошет» (ricochet). Howitzers keep the old estimate by projection.

## Modules

| What        | Condition                                                                        | Effect                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Track       | hit on the running gear, 60 %                                                    | 45 s without driving or turning; hull damage ×0.5                                                                      |
| Fire        | penetration of the engine compartment (rear or rear 30 % of the hull side), 25 % | 25 HP/s for 8 s; fire extinguisher (F), 1 pc.                                                                          |
| Engine      | the same penetration without fire, 40 %                                          | speed and acceleration ×0.5, 15 s                                                                                      |
| Gun         | penetration of the turret front, 15 % (through the mantlet 50 %)                 | dispersion ×1.5, elevation speed ×0.5, 12 s                                                                            |
| Turret ring | penetration of the lower 30 % of the turret (not casemate), 35 %                 | turret rotation ×0.4, 15 s                                                                                             |
| Ammo rack   | penetration of the hull side, turret side or rear                                | 4.5 % — detonation: tank destroyed, the turret is torn off and thrown up; another 18 % — damage: reload ×1.35 for 15 s |

- Repair kit (R), 1 pc., repairs everything at once: track, engine, turret ring and gun. Bots use it when a track is knocked off or the engine is damaged.
- New crits go to the «Крит» (Crit) ribbon and into the crit statistics.

## Ammunition (`AMMO_LOAD`, `game/tank/ammo.ts`)

- Shells are finite. The whole load is enough for 240 s of continuous fire (`240 / reload`, from 8 to 250 rounds, or `gun.rounds`): T-34-85 43, Tiger 33, IS-2 21, KV-2 12, autocannons 250.
- Layout: APCR 20 % (no more than 12), the second running shell 25 % (HE on guns, AP on howitzers), the rest is the standard one. Howitzers and "derp guns" have no APCR; rocket artillery and the rocket mortar carry only HE (the Sturmtiger 10 rounds).
- When the selected shell runs out, the gun switches to the standard one, and if there is none — to the one with the most rounds. Completely empty — the gun is silent.
- Supply stations (`game/match/stations.ts`, `STATION`): a field depot (shell crates, drums, a sandbag breastwork) beside the flag of every circle that can be taken, a base's too (6 m from a point's centre on its pad, 24 m to the side at a base; a Breakthrough's start bases also have one; Skirmish has none). Their places are fixed by the map (`depotSites`: one by each base as the map was made and each point, never where a Breakthrough's front has moved the spawns) and a place never holds more than one station. It works for the side holding its circle: a base's from the start, a point's from when it is first taken, with no wait; when the circle changes hands it stays standing and serves the new holder at once. It is the only place to restock and to be repaired. The enemy can destroy it: it has no armour and no hit points, so a shell that strikes its small core (1.2 × 1.1 × 1.2 m of fuel and shells in the middle of the depot, `STATION.hitSize`) destroys it at once, and so does an artillery shell bursting within its blast and 2 m more (`spgReach`); the blast of any other HE shell does nothing to it. A shot past it or across it rarely takes it down: it has to be aimed at. Only the side it does not work for can destroy it. A destroyed one is rebuilt after 120 s on its own clock, whoever holds the circle meanwhile; while it is rebuilt it stands charred and burning with a progress bar above it and gives nothing. Its destruction is a blast and a line in the feed for both sides: «Наша станция снабжения уничтожена» (Our supply station destroyed) or «Станция снабжения противника уничтожена» (Enemy supply station destroyed).
- Resupply: within 15 m of a working station of the own side, no faster than 2 m/s, every 0.5 s adds 5 % of the full stock of each type (from zero to full takes about 10 s). Repair: once it has stood still there (up to 0.5 m/s) for 5 s without taking damage, 1.2 % of the full hit points a second. The shell panel shows counters, an empty type is red, plus the line «боекомплект на исходе» (ammunition running low) (below 15 %).
- Used consumables are returned there too: repair kit, first aid kit and fire extinguisher — all together after 5 s at the station (`kitTime`). The panel line is «пополнение: снаряды и расходники» (resupply: shells and consumables), «ремонт и пополнение: снаряды и расходники» (repair and resupply) while repaired too; the low-ammo line adds «пополнение у своей станции снабжения» (resupply at your supply station); on completion the log says «Пополнение завершено» (Resupply complete).
- Bots with less than 15 % of the stock or 35 % of their hit points (unless hunting the last enemy, on an objective or an order) drive to the nearest working station of their side they can reach, stay until both are back to 90 % and re-plan the battle from there. With no enemy tank in sight and no errand, a bot below 85 % of its shells or hit points drives to a working station of its side within 150 m and stands there up to 20 s (or until full), then re-plans; an enemy in sight ends it, and it tops up no more than once a minute (`topUpBelow`, `topUpReach`, `topUpStay`, `topUpRetry`). Stocked up but kept from the repair by enemy fire for 10 s (`repairGiveUp`), a bot fights on and does not go back for a repair for 40 s (`repairRetry`). With no enemy tank in sight a bot (not a scout, and only with 40 % of its shells or more) shells the nearest working enemy station in reach with no teammate near it: in view of its gun and not through a teammate, artillery one a teammate sees (`stationTarget`, looked for every 0.75 s). A side's own shells pass through its own stations.

## Crew (`CREW`, `game/tank/crew.ts`)

- A penetration wounds, with a 30 % chance, one crew member from the compartment behind the penetrated plate: turret — commander, gunner, loader; hull front — driver; hull side — driver or loader; roof — anyone; rear (engine) and running gear — nobody. HE fragments may wound one or two men (see HE fragments below; ×2.5 on open casemates).
- A wounded member (until a first aid kit) degrades the vehicle: commander — view range ×0.85, gunner — dispersion and aim time ×1.25, driver — speed, acceleration and hull rotation ×0.85, loader — reload ×1.25.
- First aid kit (E), 1 pc., heals everyone. Bots use it on their own after 3–8 s × (1.3 − skill).
- Small crews (`TankDef.crew`): with three men (Pz II C) the commander also lays the gun, with two (T-60, T-70) he loads it as well. A wound to any of his roles wounds him, so every penalty of those roles applies at once; the panel and the log name him as the commander.
- The status lists only what is damaged: broken modules and wounded crew members (a healthy vehicle shows neither line); crit counts are kept for ribbons: wound, ammo rack, gun.

- Ramming: closing speed > 3 m/s → damage `1.4 · speed · mass ratio` (mass = hit points), doubled for the rammed vehicle. The rammer is the one that brought more of the closing speed; it gets the ram ribbon. A pair is resolved once per frame, both vehicles lose speed.
- Rocket artillery (`gun.salvo`): a shot launches a salvo, the remaining rockets leave on their own at `salvoInterval` intervals (`Tank.salvoTick`, polled by the game loop), each along the current position of the rails with its own dispersion; the reload counts from the first rocket. HE only, an attempt to switch the shell is rejected.
- Empty rack: no shot happens, the gun switches to another shell on its own with the switch delay (see "Ammunition").
- HE splash: everyone within the radius takes `0.6 · dmg · (1 − d/r)` minus `roof · 1.1`.
- HE fragments (`HE_FRAG` in `game/config/combat.ts`): a burst beside a tank, or a direct HE hit that did not go through, may knock a track off, wound one man (and maybe a second) and jam the turret ring. Chances are full at the centre and fall to `edge ×` at the blast's edge:

| Kind (who fires it)                              | Track | Crew | 2nd man | Ring | At the edge | Needs damage through the roof |
| ------------------------------------------------ | ----- | ---- | ------- | ---- | ----------- | ----------------------------- |
| Gun (direct fire under 100 mm; splash only)      | 30 %  | 12 % | —       | —    | ×0          | yes                           |
| Heavy (direct fire 100 mm and more: KV-2, IS-2…) | 65 %  | 35 % | 30 %    | 12 % | ×0.3        | no                            |
| Howitzer (SU-76, SU-122, Wespe, Hummel)          | 85 %  | 45 % | 35 %    | 15 % | ×0.5        | no                            |
| Rockets (BM-13, Panzerwerfer; each rocket rolls) | 50 %  | 20 % | 25 %    | 5 %  | ×0.6        | no                            |
| Rocket mortar (Sturmtiger)                       | 90 %  | 60 % | 50 %    | 25 % | ×0          | no                            |

A direct hit on the turret breaks a track at ×0.4 of the chance. Rockets do little damage but cover a wide patch (6–7 m blasts), so a salvo nearby nearly always breaks a track.

- The kill is credited to whoever dealt the last damage (including fire and ramming). A destroyed tank becomes a wreck: dark, turret askew, smoking. After an ammo rack detonation the turret flies off (9–13 m/s upward, 1.5–4 m/s sideways, tumbling) and lands on the hull roof or on the ground nearby — also cover only by the hull (the turret box stays in place).

## Artillery view (SPG, Shift)

Code: `client/src/fx/artyView.ts`, `client/src/fx/groundMarks.ts` (`splashRing`), `client/src/app/combatFeedback.ts` (the «Мимо» (Miss) marker)

- The camera looks at the aim point down the shell's way in: from the gun's side, at the angle the shell falls there (`howitzerSolve`: about 55° for a full arc, flatter for the SU-76M and SU-122 at their stop, never under `CAMERA.artyTilt.minElev`), so a house hides on screen what it shields from the shell. The heading and the angle ease after the aim point (`artyTilt.turnRate`); an aim point within `nearGun` of the gun keeps the last heading. Zoomed out past the default distance the view rises toward `topElev` for the overview (`?view=top` stays straight down).
- The on-screen reticle circle is hidden, instead the dispersion circle is drawn on the ground, over houses and hills (shells fall inside it, as round as it is): radius = `reticle · range / 100`, with a dark outline; the lines there are a steady width on screen (`ARTY_VIEW.lines`), whatever the pixel ratio or the adaptive resolution. Colour: white, by the penetration chance over a target (green / orange / red), red when out of range.
- Howitzer ballistics are gamey (`HOWITZER` in `game/config/combat.ts`): flight time = 2 s + range / 150 (300 m → 4 s, 900 m → 8 s), "gravity" 40 m/s², velocity and angle are computed for that time (angle 47–55°, apex 80–320 m, over any hills). That arc is steeper than any of our guns could rise, so a gun at its real elevation limit (`gun.elevMax`) fires a flatter, quicker arc from there instead (`howitzerSolve`): the SU-76M and SU-122 at +25° reach 900 m in 4.6 s with an apex of about 100 m, and need a clear line over close hills; the Wespe and Hummel at +42° in 6.4 s, apex 200 m. Range 1150 m — the whole map. Bots, the player, the artillery view and the dispersion circle use the same arc.
- The trajectory from the muzzle to the aim point is shown as an arc; `aimInfo` shows the flight time or «ВНЕ ДОСЯГАЕМОСТИ» (OUT OF RANGE).
- Camera: 90–520 m from the aim point (wheel), 260 by default; a flatter view comes closer, × sin(angle) / sin(55°) but not under ×0.5 (`artyTilt.fullElev`, `nearShare`): the SU-76M and SU-122 see the aim point from about half the distance; the mouse moves the aim point 1:1 over the ground at the screen centre (screen "right" = (−cos yaw, sin yaw); a pixel up covers 1 / sin(angle) of ground); leaving the view, the chase camera faces the way the artillery view looked; fog in this mode is pushed back (900–2400 m). Enter: Shift or wheel forward from the closest arcade distance; exit: Shift or wheel back from the maximum height.
- Own shells in flight are marked with a marker of constant screen size. Any HE shell with splash > 3 m draws an expanding ring of the splash radius on the ground (0.9 s).
- If the direct hit and the fragments dealt no damage, «Мимо» (Miss) pops up at the impact point; damage is shown by the usual floating numbers.

## Reticle and dispersion circle

Code: `game/combat/trace.ts` (`traceShot`), `client/src/hud/reticle.ts` (`updateGunCircle`), `artyView.ts` (`gunRing`)

- The reticle at the screen centre is a plain ring as wide as the dispersion circle once fully converged (not under `HUD.reticle.minPx`; it grows with the sniper zoom): where the player points. It is coloured by the armour under it, and the reload ring runs along the same circle.
- The turret traverses at `turretTurn`, the barrel elevates at its class's speed (light 24°/s … artillery 10°/s, no stabiliser), so the gun lags behind the reticle and behind the hull's pitching on rough ground. The shell always leaves along the real barrel (direction from the gun's world matrix in `Tank.fire`).
- The dispersion circle shows where the shell would land if fired right now: its centre is a parabola from the muzzle along the current direction with the real velocity and gravity (for howitzers — the `HOWITZER` law), in segments of ≈ 7 m against tanks, houses and terrain; its size is the dispersion now, never smaller than the reticle, so the shell lands inside it and converged the two rings are one. Its colour is the convergence: green once aimed (`bloom` ≤ 0.12), yellow while settling, red wide open (> 0.9). In arcade and sniper view it is drawn on screen (clamped to the edge if the point is off-frame). The artillery view keeps its own picture: the dispersion circle on the ground around the aim point and a ring at the gun's real impact point.
