# Steel Front — browser tank battles

[![Checks](https://github.com/miksrv/tanks-web-arena/actions/workflows/checks.yml/badge.svg)](https://github.com/miksrv/tanks-web-arena/actions/workflows/checks.yml)
[![Deploy](https://github.com/miksrv/tanks-web-arena/actions/workflows/deploy.yml/badge.svg)](https://github.com/miksrv/tanks-web-arena/actions/workflows/deploy.yml)
[![Release](https://img.shields.io/github/v/release/miksrv/tanks-web-arena)](https://github.com/miksrv/tanks-web-arena/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**Steel Front** (Стальной фронт) is a free 3D tank game that runs in the browser: team battles 7 vs 7 in the spirit of World of Tanks, **USSR vs Germany, 1943**. Built with **Three.js, TypeScript and Vite**, no external assets: every map, village, ruined town, tank and sound is generated procedurally. Single player against bots, nothing to install.

**Play now:** [tanks.miksoft.pro](https://tanks.miksoft.pro) (desktop browser, mouse and keyboard; the game UI is in Russian)

![Steel Front: a T-34-85 advancing across the steppe](docs/screenshots/battle.jpg)

|                                                                   |                                                                   |
| ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![Garage with the vehicle roster](docs/screenshots/garage.jpg)    | ![Tiger I in a winter mountain pass](docs/screenshots/winter.jpg) |
| ![SU-100 near a village in the fog](docs/screenshots/village.jpg) | ![Artillery top-down view](docs/screenshots/artillery.jpg)        |

## Features

- **Six game modes**: Skirmish (elimination, no returns, offline only), «Рубеж» (Line: a base on each side that cannot be taken), Encounter (one point in the middle), Assault (one side defends its base), Frontline (five points to hold) and Breakthrough, a prototype (one side takes three sectors one after another, the other holds them). In every mode but Skirmish knocked-out tanks come back and each side's reserves run down; an enemy in a base or point closes it to the other side's returns. Two teams of 7, 6-minute rounds (8 in a Breakthrough), WoT-style capture.
- **A new map every battle**: 900 × 900 m (1120 × 1120 m in a Breakthrough), six terrain types (central Russia, steppe, swamps, mountain pass, coast, lake country), the player picks only the season (spring, summer, autumn, winter), the weather and the mode; seven kinds of weather and time of day. Rivers with bridges and fords, railways, villages, a ruined town or a factory district, pillboxes, Czech hedgehogs, forests where trees fall under your tank.
- **32 historical vehicles** in five classes: light, medium and heavy tanks, tank destroyers and SPGs. T-34, KV-1, IS-2, SU-152, Katyusha; Pz. IV, Panther, Tiger I, StuG III, Ferdinand, Sturmtiger, Nebelwerfer and more. Each has its own armour layout, gun, speed, view range and camouflage.
- **World of Tanks style armour model**: hull and turret plates by projection, impact angle, normalisation, ricochet, the three-calibre rule, weak zones (lower glacis, cupola, mantlet), side skirts against HE. Three shell types: AP, APCR, HE with splash.
- **Modules and crew**: tracks, engine, turret ring, gun, ammo rack (with detonation), fire; wounded commander, gunner, driver and loader. Repair kit, first aid kit and fire extinguisher. Ramming.
- **Spotting**: view range vs camouflage, line of sight through terrain and buildings, bushes and forests, shared team vision, sixth sense. Unspotted enemies are not drawn.
- **Team bots with roles**: scouts sneak round the edge of the map into the enemy rear, strike groups push lanes together, tank destroyers cover from high ground, SPGs fire from the rear at spotted targets. Each side picks a tactic for the battle, from a list of its own for every mode. Bots pick shells by target armour, angle their hull and retreat when low.
- **Arcade, sniper and artillery views**, a reticle coloured by penetration chance, a reload ring, a dispersion circle on the gun's line of fire that shows where the shell may really land, an artillery trajectory and dispersion ellipse.
- **Battle feedback**: ribbons, medals, hit log, scoreboard, minimap, hit direction indicator, a post-battle report and per-vehicle battle statistics in the garage, team signals to bots, procedural sound with stereo panning: every engine and gun has its own voice.

## Controls

| Key             | Action                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| W / S, A / D    | throttle / reverse, hull turn                                                                                               |
| Mouse, LMB      | aim (the turret follows the camera), fire                                                                                   |
| RMB (hold)      | look around without disturbing the aim                                                                                      |
| Shift / wheel   | sniper mode (SPG: top-down artillery view) / zoom and camera distance                                                       |
| 1 / 2 / 3       | AP / APCR / HE                                                                                                              |
| R / E / F       | repair kit / first aid kit / fire extinguisher                                                                              |
| Q (hold)        | team signal ring: Attack, Artillery here, Need help, Defend the base, Affirmative, Negative; pick with the mouse, release Q |
| Tab / H / M / P | scoreboard / help / sound / fps                                                                                             |
| Space / Enter   | after death: next ally / leave the battle (a defeat)                                                                        |
| Esc             | pause and release the mouse; click to continue, or leave the battle (a defeat)                                              |

On a tablet or a phone held on its side the battle is played by touch: a stick under the left thumb, a swipe on the right to aim, buttons for fire, the sight and team signals, the shells and consumables tapped on their icons (the help in the game lists them).

## Tech stack

- [Three.js](https://threejs.org/) for rendering, [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/)
- No game engine, no models, textures or audio files: terrain, buildings, vehicles, particles and sound are generated in code
- The game is a static site (one `index.html` and its bundles) on plain shared hosting; beside it, a small PHP API ([CodeIgniter 4](https://codeigniter.com/)) keeps players' battle history, and a Node server runs online battles
- ESLint, Prettier and GitHub Actions for checks and deployment

## Getting started

```bash
git clone https://github.com/miksrv/tanks-web-arena.git
cd tanks-web-arena
npm install
npm run dev      # http://localhost:5181
npm run build    # tsc + vite build → dist/
```

Useful URL parameters for testing: `?autostart&seed=N&tank=t34_85&map=steppe&mode=encounter&weather=fog&speed=2&debug` (see `client/src/app/testHooks.ts` for the full list).

## Project structure

```
game/             the simulation the browser and the ranked server share (no DOM, no Node)
  config/         all game numbers: vehicles (one file per vehicle), guns, shells, combat, bots, match, world and map generation, HUD, effects, rendering
  core/           math, noise, spatial grid, mesh building
  world/          procedural terrain, rivers, roads, railways, villages, towns, props
  tank/           tank state, movement, suspension, crew, modules, ammo, hit boxes, procedural models
  combat/         armour model, shells, ballistics, tracing
  ai/             bot core, team tactics, per-class roles (roles/) and per-mode tactics and behaviour (modes/<mode>/)
  match/          match flow, capture, reserves and returns, breakthrough, spotting, medals, a battle's numbers for the statistics
  protocol.ts     what the browser and the ranked server say to each other
client/           the browser game (Vite)
  index.html      the page and the styles of the HUD and the garage
  public/         files copied to the site as they are
  src/
    main.ts       entry point
    app/          game loop, rounds, player controller, battle report, battle history, map loading
    net/          the ranked server's lobby and session, the API's calls
    render/       renderer, environment, adaptive resolution
    hud/          garage and its hangar, reticle, minimap, ribbons, scoreboard
    fx/           particles, ground marks, precipitation, procedural audio
server/           the ranked server (Node): runs whole battles with the simulation and reports their results
api/              the API (PHP, CodeIgniter 4): players and accounts, battle history, results of the ranked server; see api/README.md
docs/mechanics/   the rules and numbers behind combat, tanks, the world, spotting and bots
docs/online.md    online battles and statistics: requirements and how the parts fit
docs/design-system.md  the look of the interface: colours, type, panels, modals, buttons
scripts/          map-previews.mjs (the shots of the garage's season, weather and mode dialogs), heatmap.mjs (where bot battles happen on the map)
docs/TODO-*.md    deferred plans: progression, gameplay, the server
```

## Development

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint (typescript-eslint, type-aware)
npm run format      # Prettier
npm run check       # typecheck + lint + format:check, run before committing
```

The battle history needs the API: PHP 8.3+ and [Composer](https://getcomposer.org/), then `npm run api:install` once. `npm run dev` starts it beside the game (an SQLite file, no settings). Without it the game still plays, with no history.

Every pull request runs `npm run check`, a build and the API's tests in GitHub Actions. A push to `main` deploys the game and the API to the hosting over FTP (`.github/workflows/deploy.yml`, secrets `FTP_HOSTNAME`, `FTP_USERNAME`, `FTP_PASSWORD`); the API's migrations are run by hand on the hosting (`php spark migrate`).

Releases follow [CHANGELOG.md](CHANGELOG.md): every version bump gets a section there and a `vX.Y.Z` tag with a [GitHub release](https://github.com/miksrv/tanks-web-arena/releases).

## License

[MIT](LICENSE).
