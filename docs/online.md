# Online play and statistics: requirements

Requirements for battles on the ranked server and for the player's statistics (discussions of 2026-12-03). The earlier design notes are in [TODO-server.md](TODO-server.md); where the two differ, this file wins. How the parts fit and what is built are at the end.

## Terms

- **Ranked server**: our own game server. It runs whole battles and reports their results.
- **Hosting**: where the game is served from (`tanks.miksoft.pro`, or the developer's machine). Beside the static files it has the **API** (`api/`, PHP, CodeIgniter 4) with a database (MySQL or MariaDB on the hosting, SQLite locally). The API may move to a host of its own later (`api.tanks.miksoft.pro`): the game is built with its address, nothing else changes.
- **Local battle**: a battle simulated in the browser against bots.
- **Network battle**: a battle simulated on the ranked server; every vehicle is driven by a person or by a server bot.
- **Player**: an anonymous record in the database, made on the first visit; the browser keeps its id and a secret token. Signing in comes later, is never needed to play or to keep statistics, and attaches an account to the same record; what needs an account (progression, see below) is decided then.

## 1. Statistics

1. Every battle counts, local or network: the player progresses the same way against bots and against people.
2. Statistics live in the API's database, not in the browser. The browser keeps only who the player is.
3. Each instance of the game has its own database: a local run saves to the local one, `tanks.miksoft.pro` to the hosting's.
4. With the API out of reach the game still plays; nothing is recorded and no history is shown.
5. A player who leaves a battle before its end gets it as a loss, with the numbers earned so far. This holds for a closed tab too. One exception, in a network battle: a player whose vehicle is knocked out in a mode without returns has nothing left to do, so leaving costs nothing: the battle is counted for them with their side's result when it ends.
6. Every battle is stored as its own row with its source (`local` or `server`), so later rules (ratings, ranks) can weigh the two differently.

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
18. What this does not stop: a player who edits the game can still report a won battle every few minutes. Anything that must be fair between players (ratings, leaderboards) should be made from `server` rows only, or bot battles should move to the server too (see the open questions).

## 3. The garage

19. «В бой!» (To battle) is always there and always starts a local battle.
20. Under it is its twin of the same size and look: «Сетевой бой» (Network battle). Its second line says what a click will do: «Сервер свободен» (Server free): start a battle there; «Идёт бой · …» (Battle on): join it. While the server is in reach, «В бой!» has a second line too: «Локальная игра с ботами» (Local game with bots). With the server out of reach the network button is disabled («Сервер недоступен», Server unavailable) and «В бой!» has no second line.
21. The server's address comes from the API, so the game finds it by itself and the server may move.
22. The first player sets a network battle up: the season, the mode and the weather picked in their garage (a «Случайная» (Random) pick is rolled by the server) and their vehicle. Every mode of the game can be played on the server.

## 4. The life of a network battle

23. The server simulates everything: driving, shots, hits, damage, modules, spotting, capture, bots and each vehicle's statistics. The client sends the player's controls and draws what the server sends.
24. A player who joins takes the map, the season, the weather and the mode from the server and arrives on the vehicle selected in their garage: it stands at their side's base, whole, in place of one of that side's bots (one of the same class if there is one, the nearest to the base), whose vehicle leaves the battle.
25. A side with no bot left in the battle takes nobody else. Watching as a spectator comes later.
26. A player who leaves or loses the connection is replaced by a bot at once, in the same vehicle. This holds for the player who started the battle too. A connection that went silent without closing (a lost network, a sleeping machine) is found by the server's check within half a minute; until then the vehicle stands still: controls hold only for half a second without news from the player.
27. The battle goes on while at least one person is connected, whether their vehicle is still alive or not. When the last one leaves, it is stopped and the server is free again. If somebody who left is owed its result (requirement 5), the bots play it out first, as fast as the machine goes (about a second).
28. A battle that ends by its rules sends the result to everyone in it; then the server is free.
29. An enemy nobody on the player's side sees is not sent to that player.
30. One battle at a time on the server.

## 5. The room before the battle

31. A new network battle begins with a room: the map is loaded and everyone stands at their base, with a panel over it listing the people in the battle, their vehicles and who is ready. «Готов» (Ready, also Enter) marks the player ready; «Выйти» (Leave) goes back to the garage at no cost.
32. The battle's own countdown starts when everyone in the room is ready.
33. The first «Готов» starts a minute: when it runs out the battle begins whoever is not ready, so nobody can hold the others up. A room lasts five minutes at most even with nobody ready.
34. While the room is open the garage's network button says «Сбор игроков · …» (Gathering); a player who joins comes into the room. After the start, joining works as before (requirement 24).

## 6. Later, not now

- Votes for the season, the mode and the weather in the room.
- Spectators.
- Accounts: signing in is optional. Playing and keeping statistics never need it; progression (experience, upgrades, ranks, seasonal rewards, tasks) will. An account attaches to the player record the browser already has, so nothing earned before is lost.
- Several battles at once.
- Client-side prediction and lag compensation (needed over the internet, not on a local network).
- The API on a host of its own.

## Open questions

1. Bot battles on the server when it is in reach (one private battle per player) would make them as trustworthy as network battles; the browser would simulate a battle only when the server is out of reach. Worth doing before ratings and ranks?
2. History made before this change is in the players' browsers (`localStorage`) and is not carried into the database. Import it once, or start clean?
3. A person who joins late and a person who played the whole battle: the same weight in the statistics?

## How it is built

| Part          | Where     | What it does                                                                                                                   |
| ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Simulation    | `game/`   | The battle itself: the same code in the browser and on the ranked server. `protocol.ts` is what the two say to each other.     |
| Game          | `client/` | Draws a battle and sends the player's controls. `src/net/`: the lobby, the session, the API's calls.                           |
| Ranked server | `server/` | Node, one WebSocket port. Runs a battle 30 times a second, sends each player what their side sees, reports results to the API. |
| API           | `api/`    | PHP (CodeIgniter 4). Players, battles, the ranked server's address. Its calls are listed in [api/README.md](../api/README.md). |

The database changes only through migrations (`api/app/Database/Migrations/`). Today it has `players` (id, the hash of the token) and `battles` (one row per player and battle, with its source).

Trust between the parts:

- A browser proves who it is to the API with its token (`Authorization: Bearer <id>.<token>`).
- The API tells the ranked server who a player is with a ticket signed with the shared secret; the browser only carries it.
- The ranked server signs every result it reports with the same secret.

## State

| Requirements | State                                                                   |
| ------------ | ----------------------------------------------------------------------- |
| 1–17, 19–34  | built                                                                   |
| 12           | results wait in the server's memory: a restart of the server loses them |
| 29           | built for vehicles; shots of unseen enemies are still sent              |

What keeps the server up: nothing a browser sends is trusted to be a message at all (anything else closes that connection), a fault inside a battle stops that battle and frees the server, a connection that asks for no seat is closed after 10 s. A result the hosting refuses (a wrong secret, a clock five minutes off) is written to the server's log.

Known limits:

- No prediction: the player's own vehicle answers a few server steps late. Fine on a local network.
- Team signals (T, G, B) do nothing online.
- Trees felled by other vehicles and by blasts are not shown to a player who joins later.
- Players are named «Игрок N» (Player N).
- A frontline's map of places to come back on is drawn from what the browser knows: an enemy out of sight near a point is not counted there. The server decides where the vehicle really comes back.
- A vehicle that comes back is drawn at its base for a moment before it jumps to its real place.
- Not on the hosting yet: the API needs its settings there first (see [api/README.md](../api/README.md)), and the ranked server needs a public address with a certificate (`wss://`).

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
