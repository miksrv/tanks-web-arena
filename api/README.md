# Steel Front: API

Players, their accounts, their battle history and the results of the ranked server. PHP 8.3+, [CodeIgniter 4](https://codeigniter.com/), SQLite locally and MySQL or MariaDB on the hosting. Requirements and how it fits the game: [docs/online.md](../docs/online.md).

## Running it

```bash
composer install        # once (or `npm run api:install` from the repository's root)
php spark migrate       # bring the database up to date
php spark serve         # the API alone on :8080
composer test           # the tests (an SQLite database in memory)
```

`npm run dev` in the repository's root does the middle two by itself and serves the API at `/api` beside the game.

A local run needs no settings: the database is `writable/game.sqlite`. Everything that differs between installations is in `.env` (copy `env`, which lists every setting); it is never in the repository and the deploy never touches it.

## Calls

All under `v1/`, JSON in and out. An error is `{"error": "<what>"}` with a fitting status.

| Call | From | What it does |
| --- | --- | --- |
| `GET server` | anyone | `{address}`: the ranked server's `host:port` ('' = none) |
| `POST players` | anyone | A new guest: `{id, token}` for the browser to keep |
| `POST sessions` `{name, password}` | anyone | Sign in: `{id, token, account}` in place of what the browser had. Sent with the browser's guest (`Authorization`), the guest's battles become the account's and the guest is deleted |
| `GET records` | a player | `{records}`: the player's totals on each vehicle |
| `POST battles` `{vehicle, mode}` | a player | A battle in the browser begins: `{battle}`, the id to report it with |
| `PUT battles/<id>` `{result, outcome, kills, …}` | a player | The battle has ended: `{records}` with it added |
| `POST battles/offline` `{battles: [{id \| battle, vehicle, mode, startedAgo, endedAgo, result, …}]}` | a player | Battles fought while the API was out of reach (at most 20): `{kept, records}`. Those that break a rule are left out; `busy` (409) while another such report of the player's is being taken |
| `POST tickets` | a player | `{ticket}`: proof of who the player is, for the ranked server; it carries the name in the game and the experience of the player's rank (the summed score of their battles) |
| `GET players/<name>` | anyone | A registered player's page, by their sign-in name in any case: `{player: {name, displayName, registeredAt}, records}`; `no player` (404) for a guest, a banned player or nobody |
| `GET account` | a player | `{account}`: `{name, displayName, email, registeredAt, renameAt}` (`renameAt`: when the name in the game may change again, Unix s, 0 = now), null for a guest |
| `POST account` `{name, password, email?}` | a guest | Register: the same player gets a name and a password, so its battles stay |
| `PATCH account` `{displayName?, current?, password?, email?}` | a registered player | A new name in the game (no password; once in 30 days, else `too soon` (429) with `renameAt`), and/or a new password or email with `current`, the password in use. A new password signs every other browser out |
| `DELETE sessions` | a registered player | Sign this browser out (its token stops working); it plays as a new guest |
| `POST results` | the ranked server | A network battle's results, one row per person |

A player sends `Authorization: Bearer <id>.<token>`: the player's id and the token of this browser (a player has one per browser it is signed in on, in `sessions`; at most 10, one more signs the longest unseen out). A banned player (`players.status`, set by hand in the database) is refused wherever a player is asked for and cannot sign in: `banned` (403); the ranked server's rows about them are left out. The ranked server signs the request's body with the secret it shares with the API (`X-Signature`: HMAC-SHA256, hex) and puts the time in it (`at`, Unix s): a request older than five minutes is refused.

## Limits

Every call but `POST results` counts against the pace of the address it comes from (the framework's throttler, kept in the cache); one over the limit is answered `too many` (429) with `Retry-After`, and the game sends a battle's report again later.

| What | Limit per address |
| --- | --- |
| Any call | 240 a minute |
| `POST players` | 30 an hour |
| `POST sessions`, `POST account`, `PATCH account` | 10 a minute |
| `POST battles`, `PUT battles/<id>`, `POST battles/offline` | 30 a minute |

Wrong passwords are also counted per name, at a sign-in and in `PATCH account` together: 10 in 15 minutes on one account's name from one address, 100 from all of them (a right one uses nothing up, so nobody locks the owner out). A request body longer than 64 KB is refused unread: `too large` (413). The numbers are in `app/Config/Game.php`.

The address is the one the request comes from. If the hosting puts a proxy in front of PHP, every player would share the proxy's address (and one limit): name the proxy in `game.proxies` and the address is read from its `X-Forwarded-For`: the last one in it that is not a proxy's (what the proxy saw itself; the rest of the header is the caller's word). An IPv6 address is paced by its /64. The dev server does that by itself.

The framework's debug toolbar is not wired in at all (no filter, no event, in any environment), a production answer never says what went wrong inside (`{"error": "server error"}`; the details are in `writable/logs/`), and answers carry the framework's security headers.

## Who a player is

`players` and `sessions` keep where each was last seen from: `ip`, `user_agent` and `seen_at` (Unix s), written when a player is made or signs in, and then on a change of address or browser or every 10 minutes at most. A session's row is one browser; the player's row is the last of them. They tell one's own guest from a stranger's and show which guests are long gone:

```sql
SELECT id, name, ip, user_agent, FROM_UNIXTIME(seen_at) FROM players ORDER BY seen_at DESC LIMIT 50;
```

## Battles

A battle's numbers are those of `BattleFacts` (`game/match/facts.ts`): result, kills, damage, spotting damage, shots, the score and its support part (`score`, `support`, since the `AddScore` migration), medals (by id: `kolobanov`, `sniper`, …; the page names them in the player's language, and a Russian name an older page sends is stored as its id: `legacyMedals` in `app/Config/Game.php`, the `MedalIds` migration did the same to the battles kept before) and the rest. A battle reported by a browser can be made up, so it is limited (opened before it is reported, no shorter than 20 s, one at a time per player, every number capped) and stored as `local`. Battles fought offline and reported later are held to the time that has passed: each report claims the time since the player's last one, no two battles share time, none is older than 7 days (`docs/online.md`, section 2); they are stored as `offline`. Rows stored as `server` come only from the ranked server. The limits are in `app/Config/Game.php`.

The words of a row are ENUMs in the database and enums in the code (`app/Enums/`): `source` (`local`, `offline`, `server`), `mode` (`BattleMode` of the game), `outcome` (`Outcome` of the game) and the player's `status`. A mode or an outcome the API does not know is stored as none (null) and the battle is kept. **A new mode or outcome in the game** is a case in the enum and a migration that widens the column (`modifyColumn` with the longer list; on SQLite the column is a text with a check, see `StricterTables`); the test `testEveryModeAndOutcomeOfTheGameIsKeptAndAnUnknownOneIsNone` fails while the two differ.

Accounts: a name of 3 to 20 Latin (the plain 26) or Cyrillic letters, digits, `_` or `-`, unique regardless of case; it is the sign-in name and the page's address and never changes. The name in the game (`display_name`: what others see, what the ticket carries to the ranked server) follows the same rules; no name may be another player's sign-in name or name in the game. Neither may be a reserved word (`app/Config/ReservedNames.php`, checked by `App\Libraries\Names`: compared without case, `_` and `-`, with look-alike Cyrillic letters and digits made Latin): `reserved name` (422). A password of 6 to 72 characters (bcrypt), with no control characters; an optional email, unique, kept for restoring a password later (no mail is sent yet). Refusals: `bad name`, `bad password`, `bad email` (422), `name taken`, `email taken`, `registered`, `guest` (409), `wrong name or password`, `wrong password`, `banned` (403), `too many`, `too soon` (429), `no player` (404).

## Layout

```
app/Config/Routes.php        every call
app/Config/Game.php          the game's settings and limits
app/Config/ReservedNames.php names nobody may take
app/Controllers/             one class per resource
app/Filters/                 who may call: a player, a signed request; the pace of calls, the size of a body
app/Enums/                   the words a row may hold: a battle's source, mode and outcome, a player's status
app/Models/                  players and their accounts, sessions (a token per browser), battles and their totals
app/Libraries/               signatures, a battle's numbers, names, the identity of the caller, errors as JSON
app/Database/Migrations/     the database's history
tests/                       the calls end to end
```

## Changing the database

Only through a migration: `php spark make:migration <Name>`, then `php spark migrate`. Never edit a migration that has been deployed; add a new one.

Two traps, both met already (`StricterTables` mends them):

- On MySQL a column added or changed is null-able unless the field says `'null' => false`.
- On SQLite the framework changes or drops a column by building the table anew, and loses what its foreign keys do on a delete. A migration that must do it to `sessions` or `battles` builds the table itself, as `StricterTables::rebuild` does.

## On the hosting

The deploy workflow uploads `app/`, `vendor/`, `public/` and `spark` into `/api` of the site. It never touches `/api/.env` or `/api/writable/`, and it does not run migrations.

Once, by hand:

1. Create the database and a user for it.
2. Put `/api/.env` on the hosting (from `env`): `CI_ENVIRONMENT = production`, `app.baseURL`, `database.default.*`, `game.server`, `game.secret` (and `game.proxies`, if players' addresses all come out the same; `game.origins`, if the game is served from another host than the API).
3. Give the ranked server `API_URL` and `API_SECRET` (the value of `game.secret`) in `server/.env`.

After every deploy that adds a migration, in the hosting's console: `php spark migrate` in `/api`.

The hosting must run PHP 8.3 or newer (it runs 8.4) with `intl`, `mbstring`, `json` and `mysqli`, and Apache with `mod_rewrite` (`.htaccess` here sends every request to `public/`).

## Later

Restoring a forgotten password by email; progression (experience per vehicle, currency, upgrades of vehicles and crews, tasks; the player's rank is there already, counted from the battles' scores), which will need an account, gets tables of its own through migrations. What it can stand on today: a battle is one row per player, stored once (the unique `player_id, battle_id`), so what it earns can be granted once; `source` says which rows to trust (`server` only, for anything compared between players); a player deleted takes their sessions and battles along (foreign keys), so will the tables to come; `status` bans a cheat. The `identity` service is what controllers ask who the caller is.

Guests that never came back and sessions long unseen are not cleaned up yet: `seen_at` is there for it.
