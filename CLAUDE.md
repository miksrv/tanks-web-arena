# CLAUDE.md

**Steel Front** (`tanks-web-arena`) — a browser 7v7 tank battle game in the spirit of World of Tanks, USSR vs Germany 1943. Three.js + TypeScript + Vite, no external assets: maps, buildings, vehicles and sound are procedural (the only recordings are two pieces of music: `client/src/assets/music/`). Live at [tanks.miksoft.pro](https://tanks.miksoft.pro).

## Commands

```bash
npm run dev          # The game on :5181 and the API beside it (dev:lan opens both to the local network)
npm run build        # typecheck + vite build → dist/
npm run typecheck    # tsc for game/, client/ and server/
npm run lint         # / lint:fix
npm run format       # / format:check
npm run check        # typecheck + i18n:check + lint + format:check + test — before every commit
npm test             # bot gunnery and objectives (scripts/bot-check.mjs), a network battle in one process (network-check.mjs), the server's maps against the browser's (map-check.mjs)
npm run i18n:check   # the translations: same keys in every language, none unused, no player-facing text left in the code
npm run server       # build and run the ranked server here on :3100 (server:deploy puts it on the server machine)
npm run api:install  # the API's PHP libraries (composer install in api/): once, before the first npm run dev
npm run api:test     # the API's tests (PHPUnit)
```

Test URL parameters (`client/src/app/testHooks.ts`): `?autostart&seed=N&tank=id&map=classic|steppe|swamp|pass|coast|lakes&season=spring|summer|autumn|winter&mode=skirmish|standard|encounter|assault|frontline|breakthrough&weather=clear|overcast|dawn|dusk|fog|rain|snow&speed=K&view=top&debug&lang=ru|en`, `&round=N` (a battle of N seconds); `?profile` prints frame timings (`docs/performance.md`); `?debrief[=loss|draw]` opens the garage with a made-up battle's summary over it (`client/src/app/sampleBattle.ts`). They work on the dev server only (`import.meta.env.DEV`): the build ignores them, leaves the made-up battle out and puts no `window.__game` / `__tanks` handles (every script that uses them runs against `npm run dev`). A new test hook or test page follows the same rule; `?lang=` is the players' own and works everywhere.

## Architecture

The layout is described in `README.md` (Project structure); the rules and numbers of each area are in `docs/mechanics/`. Key points:

- Four parts, each in its own folder. `game/` is the simulation both the browser and the ranked server run: config, tanks, combat, bots, the world, the match, and `protocol.ts` (what the two say to each other). It knows neither the DOM nor Node (its `tsconfig.json` has no DOM library, and ESLint keeps `client/` and `server/` out of its imports). `client/` is the browser game (Vite; imports the simulation as `@game/...`), `server/` the ranked server (Node), `api/` the API (PHP). `client/` and `server/` never import each other; what both need lives in `game/`.
- `game/config/` holds every tunable number; one file per vehicle in `config/vehicles/{ussr,germany}`. Change balance there, not in the systems. What vehicles of one family share is defined once and spread into them: a chassis or hull (`t34Hull.ts`, `pz4Chassis.ts`, … beside the vehicles; the kinds of part in `config/vehicles/parts.ts`) and the gun's numbers (`GUNS` in `config/guns.ts`). A new vehicle on an existing chassis or with an existing gun takes them from there, never a copy.
- **A vehicle added, or its model, paint or markings changed: redraw the garage's pictures in the same change.** The garage's vehicle row shows pictures drawn ahead (`client/src/assets/vehicles/<vehicle id>.webp`), not models, and they do not follow the code by themselves. With `npm run dev` running: `node scripts/vehicle-portraits.mjs` (redraws all of them, removes those of vehicles gone; needs `playwright-core`: `npm i --no-save playwright-core`). Commit the changed pictures with the change.
- The map's size is `WORLD_HALF` (`game/config/world.ts`): 900 × 900 m in every mode.
- `client/src/app/game.ts` is the loop and the round lifecycle; systems (`tank/`, `combat/`, `ai/`, `world/`, `hud/`, `fx/`) are called from it and do not import each other's internals.
- Bots: `game/ai/roles/` holds the shared rules of each vehicle class; what a battle mode adds is in `game/ai/modes/<mode>/` (`tactics.ts`: the tactics a team picks from, `index.ts`: the team's brief and the mode's own class behaviour). A new tactic is a line in `tactics.ts`; a new mode is a folder there and a line in `MODE_AI` (`game/ai/modes/index.ts`).
- Online battles and statistics (requirements and limits in `docs/online.md`). The ranked server (`server/src/`: `main.ts` the sockets, `battle.ts` one battle, `api.ts` its link to the API) runs a battle with the systems of `game/`, without drawing it. The browser's side is `client/src/net/`: `lobby.ts` (the server's state for the garage), `session.ts` (snapshots laid onto ordinary `Tank` objects, events played through the hooks of `Shells` and `Tank.onDestroyed`), `api.ts` (the API's calls). A battle's numbers for the statistics are made in one place for both, `battleFacts` (`game/match/facts.ts`).
- The API (`api/`, CodeIgniter 4, PHP 8.3+; its calls and settings in `api/README.md`): players (guests, and accounts registered on the same record: `docs/online.md` section 6), battle history, results signed by the ranked server. SQLite locally with no settings, MySQL or MariaDB on the hosting (`api/.env`, never in the repository). The words a row may hold (a battle's source, mode and outcome, a player's status) are ENUMs in the database and enums in `api/app/Enums/`: a new battle mode or outcome is also a case there and a migration that widens the column (until then its battles are kept without it). The database changes only through migrations (`api/app/Database/Migrations/`, `php spark make:migration`); `npm run dev` runs them and starts the API beside Vite; on the hosting they are run by hand in its console (`php spark migrate` in `/api`), never by the deploy. The battle history is there, not in `localStorage` (which keeps only who the player is, the garage's last choices, the player's settings (one record, `client/src/settings.ts`: a new setting is a field there) and the battles fought offline until the API takes them: `client/src/app/offlineBattles.ts`, `POST v1/battles/offline`).
- Deploy (`.github/workflows/deploy.yml`): the API (`api/` with its `vendor/`) and the built game (`dist/`) go to the hosting; `server/` does not (it has its own machine, `npm run server:deploy`). A change to `game/protocol.ts` raises `PROTOCOL` in it, and then the site and the ranked server are deployed together.
- Everything visual is procedural: no files under `client/public/` except `.htaccess`, `og-image.jpg` (the link preview), `manifest.webmanifest`, `favicon.ico` and `icons/` (cut by `scripts/app-icons.mjs` from the two red star pictures in `scripts/app-icons/`); a new file there must also be added to the upload step in `.github/workflows/deploy.yml`.
- The pages over the garage have their own addresses (`client/src/router.ts`): `/player/<sign-in name>` (anyone may open it; the player's own, signed in, has the account's settings beside it), any other is the game's own «Страница не найдена» (Page not found); a guest's statistics have none. The hosting answers them all with the page (`client/public/.htaccess`), and so does the service worker; the pages are the API's and show «Нет подключения» (No connection) offline. A new page is a route there and a case in `StatsPage` (`client/src/hud/statsPage.ts`).
- The game is installable (PWA): `client/src/pwa/` has the service worker (`sw.ts`, built to `/sw.js` by the `serviceWorker` plugin in `client/vite.config.ts`, which writes the build's file list into it) and the garage's «Установить» (Install) button. Only the production build registers it. It keeps every file of the build, asks the network first for the page (at any of the game's addresses), and never touches `/api/` or the ranked server's socket.
- Sounds are built in the browser from recipes: numbers measured off reference recordings (`sound-refs/<set>/`, git-ignored, never shipped) by the scripts in `scripts/`, kept in `game/config/sounds/` and loaded with the sound bank (`bank.ts`) after the page, never in the first bundle; `client/src/fx/recipeSound.ts` builds a sound from its recipe, in a worker where it takes long. `/sounds.html` (dev) plays them. What is done, where each group is and how a set is made and checked: `scripts/sound-recipes.md`; read it before touching a set.
- Music (`client/src/fx/music.ts`, levels in `MUSIC`, `game/config/sound.ts`): a loop in the garage, streamed by a media element, and a 9-second piece for the count before a battle, under which the battle's own sounds stay silent until the last 2 s. AAC only, for Safari (how it is encoded: `scripts/sound-recipes.md`).
- The garage's background is a fixed scene (`client/src/hud/titleScene.ts` and `titleScene*.ts` beside it; numbers in `game/config/titleScene.ts`; described in `docs/mechanics/interface.md`) with its own canvas and renderer; only one vehicle model exists at a time. The 3D hangar (`client/src/hud/hangar.ts`, `hangarScene.ts`, `game/config/hangar.ts`) is kept, unused, for a later release: leave it.
- There are no named maps: the garage offers a season, a weather and a mode, and every battle is on a new map. The few pictures in the bundle (the dialogs' shots, the vehicle row, the medals, the star) are made by scripts and do not follow the code by themselves: `docs/design-system.md` (Pictures) says which script to run again after which change.
- The battle screen, the garage and the dialogs share one look (the rules above `#hud` and the `--hud-*` variables in `client/index.html`): the bundled Roboto typeface, a little narrowed (`@fontsource-variable/roboto`, its width in `--hud-stretch`; the only font in the bundle); dark slate panels with a hairline edge and a small rounding (`--hud-radius` 6px, `--hud-radius-s` 4px for the tiles inside); the khaki yellow `--khaki` as the only accent (the clock, keys, the selected tile's frame); the USSR `--team-red`, Germany `--team-blue`. A new HUD or garage element follows these, with no new colours or corner styles: `docs/design-system.md` lists the tokens and components. Every dialog is a modal (`client/src/hud/modal.ts`, `.modal` in the markup); do not build another.
- Touch devices (`touchDevice()` in `client/src/touch.ts`, or `?touch` on a desktop) get on-screen controls that feed the same `Input` the keyboard and mouse do; their layout is the `#touch` rules in `client/index.html` (a compact one for a phone on its side). A phone is played only on its side: held upright, `#rotate` (a CSS rule, `client/src/orientation.ts`) covers the page and asks to turn it, with how to install the game; Android in full screen is held on its side. A line that names a key is `<small class="keys">`, hidden there.
- `scripts/heatmap.mjs` plays bot battles on the dev server and prints where the tanks spend their time and are lost across the map: run it before and after a change to map generation or bot routes (the flanks must not be empty).
- Deferred plans live in `docs/TODO-progression.md` and `docs/TODO-gameplay.md`; what is left of online play is in `docs/online.md` (section 7).

## Language

Code, comments, docs, commit messages, the changelog and the README are in **English**. When a doc or comment quotes a UI string, keep it in Russian and gloss it in English once, e.g. «Мимо» (Miss).

The game speaks **Russian and English** (i18next, `client/src/i18n/`). The language: `?lang=` for one visit, else the player's choice (the language button in the garage's top bar, kept in `settings.lang`), else the browser's (Russian for ru/be/uk/kk, English for the rest). Switching reloads the page.

- Every text the player sees lives in `client/src/i18n/locales/<lang>/<area>.json` (Russian is the source; keys are semantic, `garage.toBattle`, not the Russian text) and is asked for with `t('area.key')`; static markup in `client/index.html` carries `data-i18n` / `data-i18n-title` / `data-i18n-aria-label`. Plurals use i18next's forms (`_one/_few/_many/_other` in Russian, `_one/_other` in English); whole phrases per case, never sentences glued from pieces.
- Only the client has text. `game/` and the ranked server name things by id or code (vehicle ids, `BattleMode`, `MedalId`, a signal's `say`, `RefusalCode`, the name codes `NAME_YOU` / `guestName`), and `client/src/i18n/names.ts` puts them into words from `game.json`. A new vehicle, mode, medal, signal or refusal is a key there in every language.
- Bot names are their own (Russian for the USSR, German for Germany) and are not translated.
- **Any change to the code that adds, changes or removes text for the player updates the translations in the same change: the key in every language, and keys nothing uses any more removed.** `npm run i18n:check` (part of `npm run check`) fails on a key missing in a language, a key nothing uses, a vehicle without a name, and a Cyrillic string literal left in `client/`, `game/` or `server/` code.

## Pull Request Checklist

Branches are named after the release they ship in: `release/X.Y.Z` (e.g. `release/0.2.1`). Work for an upcoming release goes into its branch; another PR meant for that release is merged into it, not into `main`.

Before opening a PR:

1. Bump `"version"` in `package.json` (`npm version X.Y.Z --no-git-tag-version` updates `package-lock.json` too): almost always **patch**; **minor** only for noticeable new features or gameplay changes; **major** practically never.
2. Add a section for that version to the top of `CHANGELOG.md` in the existing format: `## X.Y.Z`, a one-sentence summary for a release with several changes, then `### Patch Changes` or `### Minor Changes`, then short one-line bullets (under ~100 characters), e.g. `- Bots: scouts no longer drive into the enemy base`. It is written for players: only what they can see, the most important first, no files, functions or internals; small fixes of the same release are not listed. English only, UI labels translated ("Repair kit", not «Ремкомплект»).
3. `npm run check` passes.

## Release

Only after the version-bump PR is merged into `main`: tag the merge commit `v<version>` and create the GitHub release (title = tag, body = that version's `CHANGELOG.md` section without the `## X.Y.Z` heading, marked latest) in one command:
`gh release create v0.1.0 --target main --title v0.1.0 --notes-file <section.md> --latest`.

The push to `main` deploys the site by itself when `client/`, `game/`, `api/` or the packages changed (`.github/workflows/deploy.yml`, FTP), never the ranked server; `gh workflow run deploy.yml` re-deploys without a code change.
