<div align="center">

<a href="https://tanks.miksoft.pro"><img src="docs/screenshots/cover.jpg" alt="Steel Front: a free 3D browser tank game, 7v7 tank battles, USSR vs Germany, 1943" width="100%"></a>

# Steel Front: free 3D tank battles in your browser

**7 vs 7 WWII tank battles, USSR vs Germany, 1943. No download, no registration, no pay-to-win.**

### [▶ Play now at tanks.miksoft.pro](https://tanks.miksoft.pro)

[![Play now](https://img.shields.io/badge/play-tanks.miksoft.pro-e8d48a?style=for-the-badge)](https://tanks.miksoft.pro)
[![Release](https://img.shields.io/github/v/release/miksrv/tanks-web-arena?style=for-the-badge)](https://github.com/miksrv/tanks-web-arena/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg?style=for-the-badge)](LICENSE)

[![Checks](https://github.com/miksrv/tanks-web-arena/actions/workflows/checks.yml/badge.svg)](https://github.com/miksrv/tanks-web-arena/actions/workflows/checks.yml)
[![Deploy](https://github.com/miksrv/tanks-web-arena/actions/workflows/deploy.yml/badge.svg)](https://github.com/miksrv/tanks-web-arena/actions/workflows/deploy.yml)
![Three.js](https://img.shields.io/badge/Three.js-black?logo=threedotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)

[Features](#features) · [Screenshots](#screenshots) · [Controls](#controls) · [Tech](#how-it-is-made) · [Run it locally](#run-it-locally) · [Changelog](CHANGELOG.md)

</div>

---

**Steel Front** (Стальной фронт) is a free online tank game that runs right in the browser. Pick a T-34, a KV-1, a Tiger or a Ferdinand, roll out with six allies and fight a team of seven on a battlefield of the Eastern Front in 1943. A battle takes a few minutes, a new map is made for every one, and the armour model, spotting and crew work the way fans of World of Tanks expect.

Everything you see and hear is generated in code: the maps, the villages and ruined towns, all 42 vehicles, the explosions and the sound. Only the music is recorded. The game speaks English and Russian, runs on a desktop, a tablet or a phone on its side, and installs as an app to play against bots offline.

## Features

- 🪖 **42 historical vehicles** in five classes: light, medium and heavy tanks, tank destroyers and self-propelled guns. T-34, KV-1, KV-2, IS-2, SU-152, BT-7, T-28, Katyusha; Pz. IV, Panther, Tiger I, StuG III, Ferdinand, Sturmtiger, Nebelwerfer and more, each modelled from drawings with its own armour, gun, speed, view range and camouflage.
- 🗺️ **A new map every battle**: 900 × 900 m of central Russia, steppe, swamps, a mountain pass, a coast or lake country, in four seasons and seven kinds of weather and light. Rivers with bridges and fords, railways, villages, ruined towns, factory districts, trenches and telegraph poles; trees fall under your tracks and houses collapse under fire.
- ⚔️ **Six battle modes**: Skirmish, «Рубеж» (Line), Encounter, Assault, Frontline and Breakthrough. Capture points, supply stations, reserves and returns in waves.
- 🎯 **A real armour model**: plates by projection and impact angle, normalisation, ricochets, the three-calibre rule, weak zones, side skirts. AP, APCR and HE shells.
- 🔧 **Modules and crew**: tracks, engine, turret ring, gun, ammo rack (it can blow), fire; a wounded commander, gunner, driver or loader. Repair kits, first aid kits and extinguishers. Ramming.
- 👁️ **Spotting**: view range against camouflage, line of sight through hills, houses, bushes and woods, shared team vision, a sixth sense. You see only what your team sees.
- 🤖 **Bots that play as a team**: scouts slip round the flanks, strike groups push together, tank destroyers hold high ground, artillery shells what is spotted. Each side picks a battle plan (a rush, an ambush, a flank, a pincer) and every bot has a temperament.
- 🎥 **Arcade, sniper and artillery views**: a reticle coloured by the chance to penetrate, a dispersion circle where the shell may really land, an artillery view along the shell's path, so a house really hides a tank from it.
- 🌅 **Atmosphere**: the garage is a battlefield at sunset, the camera flies in over the field before a battle, far-off guns flash on the sky, birds rise from the fields, every engine and gun has its own voice.
- ⭐ **Vehicles that grow with you**: every vehicle earns its own levels; its fifth level opens the next vehicle of its line, and every level gives a point of tuning: a bold gain in one strength for a smaller price in another.
- 🌐 **Online and statistics**: ranked battles on a server, battle history, medals and per-vehicle statistics for guests and registered players.
- 📱 **Anywhere**: keyboard and mouse or touch controls, English or Russian, installable as an app (PWA) with offline battles against bots.

## Screenshots

<p align="center">
  <img src="docs/screenshots/battle.jpg" alt="A Panzer IV's ammunition goes up, its turret thrown into the air, in front of a Soviet column at dusk" width="100%">
</p>

|                                                                                          |                                                                                            |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![A Soviet column on the road through a factory district](docs/screenshots/column.jpg)   | ![German tanks crossing an icy river into a winter town](docs/screenshots/winter.jpg)      |
| ![A line of Soviet tanks fires a volley on a foggy morning](docs/screenshots/volley.jpg) | ![The garage: a T-34-85 on a hill above the valley at sunset](docs/screenshots/sunset.jpg) |
| ![The garage with the vehicle roster](docs/screenshots/garage.jpg)                       | ![In battle: the reticle on a Panther](docs/screenshots/hud.jpg)                           |

## Battle modes

| Mode           | What you do                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| Skirmish       | Destroy the other team. No returns. Offline only.                                                     |
| «Рубеж» (Line) | Each side has a base that cannot be taken; the battle is won on reserves.                             |
| Encounter      | One capture point in the middle of the map.                                                           |
| Assault        | One side defends its base, the other storms it.                                                       |
| Frontline      | Five points along the front to take and hold.                                                         |
| Breakthrough   | The attack takes three sectors one after another, from a corner through the centre and along an edge. |

Everywhere but Skirmish knocked-out tanks come back in waves while their side's reserves last, and an enemy in a base or a point closes it to the other side's returns. Two teams of 7, rounds of about 6 minutes.

## Controls

| Key             | Action                                                                                  |
| --------------- | --------------------------------------------------------------------------------------- |
| W / S, A / D    | throttle / reverse, turn the hull                                                       |
| Mouse, LMB      | aim (the turret follows the camera), fire                                               |
| RMB (hold)      | look around without disturbing the aim                                                  |
| Shift / wheel   | sniper view (an SPG: artillery view) / camera distance, a tank destroyer's zoom         |
| 1 / 2 / 3       | AP / APCR / HE                                                                          |
| R / E / F       | repair kit / first aid kit / fire extinguisher                                          |
| Q (hold)        | team signals: Attack, Artillery here, Need help, Defend the base, Affirmative, Negative |
| Tab / H / M / P | scoreboard / help / sound / fps                                                         |
| Space           | after your tank is lost: next ally                                                      |
| 1 … 5, click    | after your tank is lost: the place to come back at                                      |
| Esc             | pause and release the mouse; click to continue, or leave the battle (a defeat)          |

On a tablet or a phone held on its side (held upright, a phone asks to be turned): a stick under the left thumb, a swipe on the right to aim, buttons for fire, the sight and team signals; shells and consumables are tapped on their icons.

## How it is made

- [Three.js](https://threejs.org/), [TypeScript](https://www.typescriptlang.org/) and [Vite](https://vite.dev/); no game engine.
- **No models, textures or sound files**: terrain, buildings, vehicles, particles and sound are generated in code. The only recordings are two pieces of music; the cover above is promotional art, not part of the game.
- A static site on plain shared hosting, a small PHP API ([CodeIgniter 4](https://codeigniter.com/)) for players and battle history, and a Node server that runs ranked online battles with the same simulation as the browser.
- [i18next](https://www.i18next.com/) for English and Russian, a service worker of its own for the installed app.
- ESLint, Prettier, PHPUnit and GitHub Actions for checks and deployment.

## Run it locally

```bash
git clone https://github.com/miksrv/tanks-web-arena.git
cd tanks-web-arena
npm install
npm run dev      # http://localhost:5181
npm run build    # typecheck + vite build → dist/
```

Battle history needs the API: PHP 8.3+ and [Composer](https://getcomposer.org/), then `npm run api:install` once; `npm run dev` starts it beside the game (an SQLite file, no settings). Without it the game still plays, with no history.

URL parameters for testing: `?autostart&seed=N&tank=t34_85&map=steppe&mode=encounter&weather=fog&speed=2&lang=en&debug` (the full list in `client/src/app/testHooks.ts`); `?debrief` shows the battle summary of a made-up battle, `?profile` prints frame timings ([docs/performance.md](docs/performance.md)). Dev server only: the build ignores them.

A generated map without a battle: `/map.html` on the dev server (`?mode=assault&place=village&season=summer&seed=N`, everything also in its panel; `place` is any of ruins, village, factory, airfield, station, quarry, fort, and the map is made to have it; `client/src/dev/mapBoard.ts`).

<details>
<summary><b>Project structure</b></summary>

```
game/             the simulation the browser and the ranked server share (no DOM, no Node)
  config/         all game numbers: vehicles (one file per vehicle), guns, shells, combat, bots, match, world and map generation, HUD, effects, rendering
  core/           math, noise, spatial grid, mesh building
  world/          procedural terrain, rivers, roads, railways, villages, towns, props
  tank/           tank state, movement, suspension, crew, modules, ammo, hit boxes, procedural models
  combat/         armour model, shells, ballistics, tracing
  ai/             bot core, team tactics, per-class roles (roles/) and per-mode tactics and behaviour (modes/<mode>/)
  match/          match flow, capture, reserves and returns, breakthrough, spotting, medals, a battle's numbers for the statistics
  simulation.ts   one battle's step and its order: the browser's battles with bots and the ranked server's run on it
  protocol.ts     what the browser and the ranked server say to each other
client/           the browser game (Vite)
  index.html      the page: the markup of the HUD and the garage, the loading screen
  public/         files copied to the site as they are: the app manifest and icons among them
  src/
    main.ts       entry point
    router.ts     the game's addresses: /player/<name>, «not found»
    app/          game loop, rounds, player controller, battle report and summary, battle history, map loading
    net/          the ranked server's lobby and session, the API's calls
    render/       renderer, environment, adaptive resolution, grass, ground shade, field works
    styles/       the styles of every screen, a file each, joined in order by index.css
    hud/          garage and its scene, the tuning screen and its hangar, the pages over it (statistics, a player's page), reticle, minimap, ribbons, scoreboard
    i18n/         the game's text in Russian and English (i18next; one JSON per area and language in locales/)
    pwa/          the installed game: its service worker (built to /sw.js) and the «Установить» (Install) button
    fx/           particles, ground marks, precipitation, birds, procedural audio, music, the war beyond the map
server/           the ranked server (Node): runs whole battles with the simulation and reports their results
api/              the API (PHP, CodeIgniter 4): players and accounts, battle history, results of the ranked server; see api/README.md
docs/mechanics/   the rules and numbers behind combat, tanks, aircraft, the world, spotting, bots, the match and its screens
docs/online.md    online battles and statistics: requirements and how the parts fit
docs/performance.md    how to profile a battle
docs/design-system.md  the look of the interface: colours, type, panels, modals, buttons
scripts/          map-previews.mjs (the garage's dialog shots), screenshots.mjs (the README's pictures), app-icons.mjs (the app icons), medal-icons.mjs (the medals' pictures), i18n-check.mjs (the translations), heatmap.mjs (where bot battles happen on the map), bot-check.mjs, network-check.mjs and map-check.mjs (`npm test`), vehicle-portraits.mjs (the garage's vehicle row), aviation-on.mjs (brings the parked aircraft back), the sound tools (sound-*, shot-*, squeak-*: see sound-recipes.md); lib/ holds what they share
TODO.md           deferred plans in one file: gameplay, career and progression, online play
```

</details>

<details>
<summary><b>Development</b></summary>

```bash
npm run typecheck   # tsc for game/, client/ and server/
npm run lint        # ESLint (typescript-eslint, type-aware)
npm run format      # Prettier
npm run i18n:check  # the same keys in every language, none unused, no player text left in the code
npm test            # checks of the bots, of a network battle and of the maps
npm run check       # all of the above, run before committing
npm run api:test    # the API's tests (PHPUnit)
```

Every pull request runs `npm run check`, a build and the API's tests in GitHub Actions. A push to `main` deploys the game and the API to the hosting over FTP (`.github/workflows/deploy.yml`, secrets `FTP_HOSTNAME`, `FTP_USERNAME`, `FTP_PASSWORD`); the API's migrations are run by hand on the hosting (`php spark migrate`).

Releases follow [CHANGELOG.md](CHANGELOG.md): every version gets a section there and a `vX.Y.Z` tag with a [GitHub release](https://github.com/miksrv/tanks-web-arena/releases).

</details>

## License

[MIT](LICENSE). Made with love for the tank games of the past, free for good.
