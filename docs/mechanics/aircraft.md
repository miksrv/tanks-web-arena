# Aircraft (prototype, parked)

## Parked (2026-12-20)

The prototype worked and is put aside for now: no battle has aircraft, the bots never fly, and no bot is given an anti-aircraft vehicle (the Wirbelwind and the M17 stay in the garage as the player's pick). The aircraft flying high over the field now and then (`AMBIENCE.flight`) are scenery and stay.

The code is kept, out of the build:

- the aircraft's own files are whole but out of the type check, the lint and the bundle (nothing imports them): `game/air/`, `game/ai/pilot.ts`, `game/ai/airGunner.ts`, `game/config/air.ts`, `game/config/vehicles/air/`, `game/tank/model/plane.ts`, `client/src/fx/planeEngines.ts`, `client/src/hud/planeSight.ts` (the excludes are in `game/tsconfig.json`, `client/tsconfig.json` and `eslint.config.js`);
- where they plug into the rest, the lines are commented out with `// [air]`, and what stands in for them meanwhile sits between `// [no-air] begin` and `// [no-air] end`; the sight's markup in `client/index.html` and its styles in `client/src/styles/sight.css` are inside `[air] begin` … `[air] end` comments;
- the texts (`battle.air.*`, `hud.air.*`, the names `il2` and `ju87`) stay in the translations.

To bring it back: `node scripts/aviation-on.mjs` (drops the `[no-air]` blocks, uncomments the `[air]` lines and the excludes, formats), then `npm run check`, and fix what the code beside it changed meanwhile. The rules below are those of the prototype as it was.

A side's aircraft is taken for one life, in place of the vehicle a player or a bot came in with. Offline battles only for now: the ranked server turns it off (`Match.aircraft`), and a touch screen is not offered it.

## Which battles, which aircraft (`game/config/air.ts`, `AIR`)

- Battles with aircraft: every mode but the skirmish (`AIR.modes`).
- One aircraft per side: the Il-2 for the USSR, the Ju 87 for Germany (`game/config/vehicles/air/`, `PLANES`). At most one of each side is up at a time, so two at most over the field.
- In those battles one medium of each side is its anti-aircraft vehicle (`TankDef.aa`: Wirbelwind, M17 MGMC), the player's own if they came in one. Anywhere else an anti-aircraft vehicle comes only as the player's pick.

## Taking it

- Never at the start: only when coming back after being knocked out.
- The player: V on the screen of the wait (the wreck, the map of places, a teammate's view) asks for the aircraft or for the own vehicle again (`Tank.wantsAir`). The panel says what the player will come back in, or that the side's aircraft is up with someone else.
- A bot asks for it with a chance of 0.4 each time it comes back (`AIR.botChance`); an anti-aircraft crew never does.
- If the aircraft is free at the moment of the return, it takes off over the side's base, 140 m up at 0.9 of its cruise speed, the bomb aboard. Otherwise the own vehicle comes back.
- The battle is recorded for the vehicle brought into it (`Tank.homeDef`), whatever was flown.

## Flight (`game/air/flight.ts`)

- The mouse turns the view; the aircraft flies where the view looks, as fast as it turns (`AirDef.turn`, rad/s), banking into the turn. W and S open and close the throttle, which stays where it was put.
- The throttle sets the speed between `min` and `cruise`; a climb costs speed and a dive gives it, up to `dive`. Speeds are low for the map (Il-2: 32 to 50 m/s, 75 in a dive; Ju 87: 30 to 52, 82).
- Near the map's edge (70 m) it turns back toward the middle by itself; over 320 m it puts its nose down.
- It strikes the ground or water, trees below 11 m over the ground, and buildings taller than its height: down, and gone from the field.
- Shot down, it falls on with its speed, trailing smoke, and blows up where it strikes.

## Arms (`game/air/arms.ts`)

- Wing guns (LMB, held): Il-2 two VYa-23 (300 rounds, 8 a second), Ju 87 two MG 151/20 (360, 10 a second). Fired along the nose with the aircraft's speed added. No reload in the air.
- One bomb (RMB or Space): Il-2 250 kg, Ju 87 500 kg, an HE blast (splash 14 and 16 m). It falls from under the fuselage with the aircraft's velocity.
- The sight (War Thunder's way, `client/src/hud/planeSight.ts`): the circle at the centre is the course, the cross is where the nose and the guns point (at 350 m), the dashed circle is where a bomb dropped now would land. Bombing is bringing that circle onto the target and letting go. Under the centre: height, speed, the bomb.
- Rearming: low over the own base (within 110 m of it, under 90 m over the ground) for a few seconds (Il-2 4 s): the bomb back and the guns full.

## Being hit

- Its hit box is the airframe, flat and level along the heading; nothing of a turret. Bushes and woods never hide it.
- Il-2 560 hit points, 12 mm; Ju 87 440, 8 mm. Any gun can hit it; the bots shoot at it only with an anti-aircraft vehicle.

## Bots (`game/ai/antiAir.ts`, `game/ai/pilot.ts`)

- Anti-aircraft vehicles keep back like a tank destroyer. An enemy aircraft in sight within 550 m (`AIR.aaRange`) comes before any target on the ground: led by its velocity (less by a greener crew) and the shell's drop, an aim error of up to 9 m at 100 m (`AIR.aaError`, less with skill), bursts while the turret is on the lead point.
- Pilots: the enemy aircraft first when it is within 600 m (on its tail, guns when the nose is on it); else with the bomb aboard a bomb run on the nearest enemy vehicle seen (the enemy base when none is), high at 130 m toward it, then down, the aim moved on until the bomb's point is on the target (led by its speed), and the bomb let go; without it, home over the base to rearm. They pull out of a dive early enough for the way they are sinking.
