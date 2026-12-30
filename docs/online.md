# Online play and statistics: requirements

Requirements for battles on the ranked server and for the player's statistics (discussions of 2026-12-03). How the parts fit and what is built are at the end.

## Terms

- **Ranked server**: our own game server. It runs whole battles and reports their results.
- **Hosting**: where the game is served from (`tanks.miksoft.pro`, or the developer's machine). Beside the static files it has the **API** (`api/`, PHP, CodeIgniter 4) with a database (MySQL or MariaDB on the hosting, SQLite locally). The API may move to a host of its own later (`api.tanks.miksoft.pro`): the game is built with its address, nothing else changes.
- **Local battle**: a battle simulated in the browser against bots.
- **Network battle**: a battle simulated on the ranked server; every vehicle is driven by a person or by a server bot.
- **Player**: a record in the database, made on the first visit as a **guest**; the browser keeps its id and a secret token. A guest may register (section 6): the same record gets a name and a password.

## 1. Statistics

1. Every battle counts, local or network: the player progresses the same way against bots and against people.
2. Statistics live in the API's database, not in the browser. The browser keeps only who the player is.
3. Each instance of the game has its own database: a local run saves to the local one, `tanks.miksoft.pro` to the hosting's.
4. With the API out of reach the game still plays (the installed game with no network too) and no history is shown. Battles fought then wait in the browser and are reported when the API answers again (section 2, «Offline battles»).
5. A player who leaves a battle before its end gets it as a loss, with the numbers earned so far. This holds for a closed tab too. One exception, in a network battle: a player whose vehicle is knocked out in a mode without returns has nothing left to do, so leaving costs nothing: the battle is counted for them with their side's result when it ends.
6. Every battle is stored as its own row with its source (`local`, `offline` or `server`), so later rules (ratings, ranks) can weigh the two differently.

## 2. Statistics that cannot be forged

A network battle is counted by the server, so its result can be trusted. A local battle is counted by the browser, which the player controls: it can be limited, not made trustworthy.

**Network battles**

7. The result (winner, each person's damage, kills, spotting, medals and so on) is made on the server from its own simulation.
8. The server sends it straight to the API. It never passes through a browser.
9. Every result is signed (HMAC-SHA256) with a secret known only to the server and the API. The API drops anything unsigned or altered.
10. A result carries the battle's id and a timestamp: each battle is stored once per player, and a request older than five minutes is refused, so a captured one cannot be sent again.
11. The secret is never in the client's code or in anything sent to a browser.
12. If the API is out of reach, the server keeps the result and sends it again later.
13. The API tells the server who a player is with a signed ticket the browser only carries. A player without a valid ticket plays as a guest: nothing is recorded.

**Local battles**

14. The browser opens a battle on the API when it begins and reports it when it ends. A report for a battle that was not opened is refused.
15. A battle cannot be reported sooner than it could have been fought (20 s), and its damage is capped by how long it lasted.
16. One open battle per player: farming is limited to real time. A battle left open is closed as a loss when the next one begins.
17. Every number is capped by the API.

**Offline battles**

18. A local battle that could not be opened (the API out of reach), or whose report did not get through, waits in the browser: at most 20, the newest, none older than 7 days. They are reported in one call when the API answers again: when the game starts, when the network comes back, before the next battle. One opened on the API keeps the time it was opened there.
19. Their times are the browser's word, sent as seconds before the report (a device's clock may be set wrong; the time between two of its readings is still right). So they are held to the time that has really passed:
    - each report claims the time from the player's last one (or from when the player was made) up to now; a battle that began before that is refused, so each moment can be claimed once;
    - none began more than 7 days ago;
    - no two battles share time, nor with the player's other finished battles; every battle of the player still open when the report is taken (one it names and could not keep, or one whose opening answer never reached the browser) is closed as left at its start, so its time is never claimed twice;
    - each lasted at least 20 s and at most two hours, and its numbers are capped by how long it says it lasted, as above;
    - the claim and the battles kept are stored together or not at all, so a report that fails halfway is sent again whole.
20. So a player can claim no more battle time offline than has passed, the same limit as online. A battle the API refuses is dropped from the browser; a report it did not answer (or one sent while another was being taken) is sent again later. A new browser's first battles, fought before the API ever answered, are refused: the player did not exist then.
21. They are stored as `offline`.

22. What this does not stop: a player who edits the game can still report a won battle every few minutes. Nor several guests made to fight (or claim offline battles) side by side and then signed in to one account. Anything that must be fair between players (ratings, leaderboards) should be made from `server` rows only, or bot battles should move to the server too (see the open questions).

## 3. The garage

23. «Сетевая игра» (Network game) is the first of the garage's two buttons, each an icon, a name and a second line. Its second line says what a click will do: «Сервер свободен» (Server free): start a battle there; «Идёт бой · …» (Battle on): join it. With the server out of reach it is disabled («Сервер недоступен», Server unavailable).
24. Under it is «Локальная игра» (Local game), with the line «Бой с ботами» (Battle with bots): it is always there and always starts a local battle. It is the smaller, outlined one of the two; with the network button disabled it takes the main button's fill.
25. The server's address comes from the API, so the game finds it by itself and the server may move.
26. The first player sets a network battle up: the season, the mode and the weather picked in their garage (a «Случайная» (Random) pick is rolled by the server) and their vehicle. Every mode of the game but Skirmish can be played on the server: a mode without returns would leave a knocked-out player nothing to do (`OFFLINE_MODES`; a Skirmish picked in the garage becomes «Случайная» (Random), which never rolls it).

## 4. The life of a network battle

27. The server simulates everything: driving, shots, hits, damage, modules, spotting, capture, bots and each vehicle's statistics. The client sends the player's controls and draws what the server sends.
28. A player who joins takes the map, the season, the weather and the mode from the server and arrives on the vehicle selected in their garage: it stands where their side comes back (its base; behind the point for the defenders of an Assault or a Breakthrough), whole, in place of one of that side's bots (one of the same class if there is one, the nearest to the base), whose vehicle leaves the battle.
29. A side with no bot left in the battle takes nobody else. Watching as a spectator comes later.
30. A player who leaves or loses the connection is replaced by a bot at once, in the same vehicle. This holds for the player who started the battle too. A connection that went silent without closing (a lost network, a sleeping machine) is found by the server's check within half a minute; until then the vehicle stands still: controls hold only for half a second without news from the player. A player has one seat in a battle: a second connection of the same player is refused («Вы уже в этом бою», You are already in this battle). Someone who left a battle under way and comes back plays on, but the loss already recorded stays their result of it.
31. The battle goes on while at least one person is connected, whether their vehicle is still alive or not. When the last one leaves, it is stopped and the server is free again. If somebody who left is owed its result (requirement 5), the bots play it out first, as fast as the machine goes (about a second).
32. A battle that ends by its rules sends the result to everyone in it; then the server is free.
33. An enemy nobody on the player's side sees is not sent to that player.
34. One battle at a time on the server.

## 5. The room before the battle

35. A new network battle begins with a room: the map is loaded and everyone stands at their base, with a panel over it listing the people in the battle, their vehicles and who is ready. «Готов» (Ready, also Enter) marks the player ready; «Выйти» (Leave) goes back to the garage at no cost.
36. The battle's own countdown starts when everyone in the room is ready.
37. The first «Готов» starts a minute: when it runs out the battle begins whoever is not ready, so nobody can hold the others up. A room lasts five minutes at most even with nobody ready.
38. While the room is open the garage's network button says «Сбор игроков · …» (Gathering); a player who joins comes into the room. After the start, joining works as before (requirement 28).

## 6. Accounts

Discussed on 2026-12-04. Today an account keeps the player's progress; later, progression will need one.

39. Playing never needs an account: a guest plays and keeps statistics as before.
40. The account button in the garage's top bar: for a guest it says «Войти» (Sign in) and opens a dialog to register or sign in. For a registered player it shows their name in the game and opens their own page (`/player/<sign-in name>`): beside the battle history their name, since when, «Скопировать ссылку» (Copy link) and the account: «Настройки» (Settings: the name in the game, email and password in one form; the password in use is asked only for the email or password) and «Выход» (Sign out). A guest's statistics (the selected vehicle's record line in the garage) open the history alone, over the garage, with no address of its own. Registering or signing in goes on to the player's own page.
41. Registering: a name (3 to 20 letters, digits, `_` or `-`; unique regardless of case), a password (at least 6 characters) and, if the player wants, an email. The guest's record becomes the account, so every battle played in this browser stays the player's. The name is what the player signs in with and the address of their page; it never changes.
42. The name in the game: what others see in a battle and on the player's page. It starts as the sign-in name and may be changed once in 30 days (the first change at once), without the password. It follows the same rules and is unique too: no name may be another player's sign-in name or name in the game, in any case.
43. Reserved names: words of the game and of the people who run it (admin, moderator, support, the game's name, …; `api/app/Config/ReservedNames.php`) cannot be taken as either name, whole or (the worst of them) inside a name, however they are dressed (case, `_` and `-`, Cyrillic letters or digits that look like Latin ones).
44. Every registered player has a page, `/player/<sign-in name>`, open to anyone: their name in the game, since when, and their statistics. The settings are there only for the player themselves, signed in; anyone else (a guest, another player, the player signed out) sees the name and the date alone. A guest or a banned player has no page.
45. The game's addresses: `/` the garage, `/player/<name>`; any other is the game's own «Страница не найдена» (Page not found). The hosting and the service worker answer each with the game's page. These pages are the API's: offline (the installed game keeps nothing of them) each is «Нет подключения» (No connection), while battles can still be played and are reported later.
46. Signing in from another browser: its guest's battles move to the account and the guest is deleted, so nothing is lost there either. A battle both had (one network battle in two browsers) is kept once.
47. A player may be signed in on several browsers at once. Signing out forgets only this browser, which then plays as a new guest.
48. A registered player may change their email or password beside their own page (with the password in use). A new password signs every other browser out.
49. Passwords are stored only as bcrypt hashes; sign-ins are limited to 10 a minute per address, and wrong passwords (at a sign-in or when changing the account) to 10 in 15 minutes on one name from one address and 100 from all of them.
50. A player is signed in on at most 10 browsers: one more signs the longest unseen out.
51. The API keeps where a player and each of their browsers were last seen from (the address, the browser's name, the time), to tell one's own guest from a stranger's. A player can be banned by hand in the database: the API then refuses them, and none of their battles is stored.
52. Nobody floods the API: every call counts against its address's pace (240 a minute, fewer for sign-ups, sign-ins and battle reports; `api/README.md`, Limits). A report refused for that waits in the browser and is sent again, like one the API did not answer.

## 7. Later, not now

- Votes for the season, the mode and the weather in the room.
- Spectators.
- Progression (upgrades of vehicles and crews, modules, seasonal rewards, tasks): it will need an account. The rank is there already, for guests too; its experience counts battles the browser reported (local and offline) with the server's, so a made-up report raises it, no faster than the limits on a report let it. Should a rank ever open anything, count the server's battles alone.
- Vehicle builds and locks online: a build (`docs/mechanics/match.md`, Tuning) is kept in the browser and sent to the ranked server with the vehicle's level (protocol 20); the server cuts it to what that level allows, but takes the browser's word for the level, and for the vehicle too, without checking that the player has opened it. Both go to the API with the account, and to the server with the player's ticket.
- Names that differ only by a look-alike letter («Іvan» with a Ukrainian «І», «lvan») are different names: only the reserved words are compared by what they look like. Keeping each name's skeleton (`App\Libraries\Names::skeleton`) under a unique index would close that.
- Restoring a forgotten password by email.
- Several battles at once.
- Lag compensation takes the browser's word for how far behind it was (up to 0.5 s, `REWIND_MAX`): a changed browser with a short ping could always claim the most. Cap it by the round trip the server measures itself.
- Shots are sent to both sides with where they were fired from, so a changed browser could find an enemy nobody sees. Leave the origin out for a shooter the side does not see.
- Connections are limited only in all (200): one address could take them all. Limit them per address too.
- **One step of the simulation for local and network battles** (its own task, not in a release with other changes). Today the order is written twice, in `Battle.step` (`server/src/battle.ts`) and `simulate` (`client/src/app/gameRounds.ts`): team tactics, bots, signals, tanks, resupply, salvoes, shells, spotting. The two match, but a change to one alone would make local and network battles differ. To do: one class in `game/match/` that runs the step, with hooks for what each side adds (the server: rewind and events; the browser: sound, effects, the HUD). Done when both call it, `npm run check` passes, and bot battles before and after give the same share of wins and damage by class.
- Snapshots are tuples read by index on both ends (`snap.ts`, `session.ts`): named indexes or an encode/decode pair in `game/protocol.ts` would keep a new field from shifting the others.
- `Tank.onDestroyed` is one hook for the whole process, set by the server for each battle step: a hook of the world would do.
- The API on a host of its own.
- The vehicles' models are built on the ranked server too, though nothing is drawn there (`Tank` owns its `view`; the map's ground, props and buildings are made there without meshes): it costs memory and start-up time. Separate the view from the simulation, so `game/` holds only what a battle needs and `client/` builds the models.

## Open questions

1. Bot battles on the server when it is in reach (one private battle per player) would make them as trustworthy as network battles; the browser would simulate a battle only when the server is out of reach. Worth doing before ratings and ranks?
2. A person who joins late and a person who played the whole battle: the same weight in the statistics?

## How it is built

| Part          | Where     | What it does                                                                                                                   |
| ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Simulation    | `game/`   | The battle itself: the same code in the browser and on the ranked server. `protocol.ts` is what the two say to each other.     |
| Game          | `client/` | Draws a battle and sends the player's controls. `src/net/`: the lobby, the session, the API's calls.                           |
| Ranked server | `server/` | Node, one WebSocket port. Runs a battle 30 times a second, sends each player what their side sees, reports results to the API. |
| API           | `api/`    | PHP (CodeIgniter 4). Players, battles, the ranked server's address. Its calls are listed in [api/README.md](../api/README.md). |

The database changes only through migrations (`api/app/Database/Migrations/`). Today it has `players` (id; for a registered one the name, email, password hash; how far its offline battles have been reported; its status; where it was last seen from), `sessions` (a token hash per browser the player is in, and where that browser was last seen from) and `battles` (one row per player and battle, with its source). Sessions and battles go with their player (foreign keys); a battle's source, mode and outcome and a player's status are ENUMs (`api/app/Enums/`).

Trust between the parts:

- A browser proves who it is to the API with its token (`Authorization: Bearer <id>.<token>`). A guest's browser got the token when the guest was made, a registered player's browser when it signed in.
- The API tells the ranked server who a player is with a ticket signed with the shared secret; the browser only carries it. The ticket also carries the name in the game and the experience of the player's rank: the server turns it into a level (`standingAt`) and sends it with the seat (`SeatInfo.level`, the `seat` event; 0 for a bot or a person without a ticket), so everyone sees the badge.
- The ranked server signs every result it reports with the same secret.

## State

| Requirements | State                                                                           |
| ------------ | ------------------------------------------------------------------------------- |
| 1–52         | built, with two exceptions below                                                |
| 12           | results wait in the server's memory: a stop hands them over, a crash loses them |
| 33           | built for vehicles; shots of unseen enemies are still sent                      |

The messages of the two sides must match: a change to `game/protocol.ts` raises `PROTOCOL` there, and the site and the ranked server are then deployed together (they deploy apart: the site by a push to `main`, the server by `npm run server:deploy`). A browser of another version is told so and plays local battles.

What keeps the server up: nothing a browser sends is trusted to be a message at all (anything else closes that connection), a fault inside a battle stops that battle and frees the server, a connection that asks for no seat is closed after 10 s, one that sends more than 120 messages a second (beyond the half-minute's worth that may arrive at once when a lost network is back) or takes nothing in (a megabyte waiting to be sent) is closed too. A server told to stop (a deploy) takes no new battle and no new player, and gives the hosting up to 10 s, asked again every second, to take the results it still holds. A result the hosting refuses for its signature (a wrong secret, a clock five minutes off) is written to the server's log and kept to be sent again; the same 10 s are given to the results held when the process fails.

Team signals (the Q ring): the browser sends the signal and what the reticle was on (the vehicle under it counts only if the player's side sees it). The server gives it by the same rules as a battle with bots (`game/ai/comms.ts`): its bots answer and make their own calls. Each side is told only its own signals (the `signal` event), the bots' answers already counted.

Trees fall only on the server (rammed, shot through, blown over): woods hide what is behind them, so every browser must see the wood the server's spotting sees. The server sends the felled trees with each step, and all of them to a player who joins a battle already on. Buildings and bridges are brought down only on the server too, for the same reason: it sends each structure's new state (`ruin`, its number and state 1–4) in the step it changes, and the state of every one not whole to a player who joins.

Supply stations are destroyed and rebuilt only on the server: every snapshot carries each station's rebuilding time left and whether it has been put up (`stations`). The browser shows a station destroyed when its rebuilding starts, not on the first snapshot after joining (a station already being rebuilt then was not destroyed just now). Restocking and repair are counted on the server; the player's own snapshot says which of the two is going on (`resupply`).

The player's own vehicle answers the controls at once, whatever the ping (client-side prediction, `client/src/net/predict.ts`). The browser sends its controls once a server step (30 a second), numbered; the server drives the vehicle on them one a step, in order (at most 8 wait: a longer queue would hold the controls back), and every snapshot says which one it has acted on last (`OwnSnap.ack`). When none has come in time for a step (the network delivers them in bursts), the server drives the step on the last one again and counts it as the late one's: that one is acknowledged then and not driven on again when it comes (`nextInput`, `server/src/seat.ts`), or the server's vehicle would run a step ahead of the browser's and every snapshot would pull it back and forth. At most half a second of steps are repeated so (then the vehicle stops), and what has not cleared after a second of inputs coming is written off (`settle`): steps still owed (the browser took fewer steps than the server, or its link got slower) are forgiven and no longer acknowledged, inputs still waiting (its link got faster) are skipped to the newest. The browser counts its steps by the real clock, making up to half a second of them after a long frame, so it takes as many as the server does. The browser drives its own vehicle a step on each input as it sends it, by the simulation's own rules (`Tank.predict`: the engine, the tracks, walls, other vehicles and the turret; no damage, nothing else moved). On a snapshot it puts the vehicle where the server has it and drives it again on the inputs sent since; what differs (a ram, a tree the server felled, a lost input) is eased in over about 0.15 s, or taken at once beyond 4 m (a return). The vehicle is drawn between its last two steps, so it moves smoothly at any frame rate. Everything else (the other vehicles, shells, hits) is drawn from the snapshots as before, about 70 ms behind the newest.

The player's own shot goes off at the click (`OnlineSession.fire`; not a rocket salvo, whose rockets the server sends one by one): the flash, the sound, the recoil, the reload and the shell spent, and a tracer that ends at the first thing it meets and does nothing there (a ghost shell). The server fires the gun when the click reaches it; its shell for that shot comes back quiet (no second flash) and unseen, and its burst and hit are shown as the server reports them, as for anyone else's shot. Until the server's shot comes back, its snapshots do not overwrite the reload, the bloom and the rack the click left; a shot the server never fires (refused) is forgotten after the ping and 0.5 s.

The server judges a player's shell against the vehicles where that player saw them when they fired (lag compensation, `server/src/rewind.ts`): the click says which moment of the battle the browser was drawing (`fire.view`), and every step of that shell's flight is tested against the vehicles put back by the difference (the places of the last half second are kept; a vehicle that has just come back is not put back). So a shot aimed at a moving vehicle hits where the player saw it, up to a ping of about 400 ms; beyond that the player has to lead the target by the rest. Only the hit itself is judged in the past: the damage, the blast and everything else happen as things are.

Known limits:

- What a shot did (the burst, the hit, the damage) comes a round trip after the click: only the shot itself is shown at once.
- A person who plays without a ticket (the API out of reach) is named «Игрок N» (Player N).
- The map of places to come back on is drawn from what the browser knows: an enemy out of sight near a point is not counted there. The server decides where the vehicle really comes back.
- A vehicle that comes back is drawn at its base for a moment before it jumps to its real place.

### Running it

```bash
npm run api:install      # once: the API's PHP libraries (needs PHP 8.3+ and Composer)
npm run dev              # the game on :5181, and the API beside it (an SQLite file in api/writable/)
npm run dev:lan          # the same, reachable from the local network
npm run server           # build the ranked server and run it here on :3100
npm run server:deploy    # build it, copy it to the server machine and restart it there in Docker
```

Settings, all outside the repository:

- `api/.env` (see `api/env`): `game.server`, the ranked server's `host:port` the game is told to use, and `game.secret`.
- `server/.env`, read by `server:deploy`: `API_URL` (the API as the server reaches it, e.g. `http://<this machine>:5181/api/`) and `API_SECRET` (the same value as `game.secret`).

The `?server=host:port` URL parameter names another server for one page.
