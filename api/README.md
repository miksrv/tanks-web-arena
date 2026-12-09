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
| `POST tickets` | a player | `{ticket}`: proof of who the player is, for the ranked server |
| `GET account` | a player | `{account}`: `{name, email, registeredAt}`, null for a guest |
| `POST account` `{name, password, email?}` | a guest | Register: the same player gets a name and a password, so its battles stay |
| `PATCH account` `{current, password?, email?}` | a registered player | A new password or email; `current` is the password in use. A new password signs every other browser out |
| `DELETE sessions` | a registered player | Sign this browser out (its token stops working); it plays as a new guest |
| `POST results` | the ranked server | A network battle's results, one row per person |

A player sends `Authorization: Bearer <id>.<token>`: the player's id and the token of this browser (a player has one per browser it is signed in on, in `sessions`). The ranked server signs the request's body with the secret it shares with the API (`X-Signature`: HMAC-SHA256, hex) and put the time in it (`at`, Unix s): a request older than five minutes is refused.

A battle's numbers are those of `BattleFacts` (`game/match/facts.ts`): result, kills, damage, spotting damage, shots, the score and its support part (`score`, `support`, since the `AddScore` migration), medals (by id: `kolobanov`, `sniper`, …; the page names them in the player's language, and a Russian name an older page sends is stored as its id: `legacyMedals` in `app/Config/Game.php`, the `MedalIds` migration did the same to the battles kept before) and the rest. A battle reported by a browser can be made up, so it is limited (opened before it is reported, no shorter than 20 s, one at a time per player, every number capped) and stored as `local`. Battles fought offline and reported later are held to the time that has passed: each report claims the time since the player's last one, no two battles share time, none is older than 7 days (`docs/online.md`, section 2); they are stored as `offline`. Rows stored as `server` come only from the ranked server. The limits are in `app/Config/Game.php`.

Accounts: a name of 3 to 20 letters, digits, `_` or `-`, unique regardless of case; a password of 6 to 72 characters (bcrypt); an optional email, unique, kept for restoring a password later (no mail is sent yet). Sign-ins are limited per address (10 a minute). Refusals: `bad name`, `bad password`, `bad email` (422), `name taken`, `email taken`, `registered`, `guest` (409), `wrong name or password`, `wrong password` (403), `too many` (429).

## Layout

```
app/Config/Routes.php        every call
app/Config/Game.php          the game's settings and limits
app/Controllers/             one class per resource
app/Filters/                 who may call: a player, a signed request, the pace of sign-ups and sign-ins
app/Models/                  players and their accounts, sessions (a token per browser), battles and their totals
app/Libraries/               signatures, a battle's numbers, the identity of the caller, errors as JSON
app/Database/Migrations/     the database's history
tests/                       the calls end to end
```

## Changing the database

Only through a migration: `php spark make:migration <Name>`, then `php spark migrate`. Never edit a migration that has been deployed; add a new one.

## On the hosting

The deploy workflow uploads `app/`, `vendor/`, `public/` and `spark` into `/api` of the site. It never touches `/api/.env` or `/api/writable/`, and it does not run migrations.

Once, by hand:

1. Create the database and a user for it.
2. Put `/api/.env` on the hosting (from `env`): `CI_ENVIRONMENT = production`, `app.baseURL`, `database.default.*`, `game.server`, `game.secret`.
3. Give the ranked server `API_URL` and `API_SECRET` (the value of `game.secret`) in `server/.env`.

After every deploy that adds a migration, in the hosting's console: `php spark migrate` in `/api`.

The hosting must run PHP 8.3 or newer (it runs 8.4) with `intl`, `mbstring`, `json` and `mysqli`, and Apache with `mod_rewrite` (`.htaccess` here sends every request to `public/`).

## Later

Restoring a forgotten password by email; progression (experience, upgrades of vehicles and crews, modules, ranks, seasonal rewards, tasks), which will need an account, gets tables of its own through migrations. The `identity` service is what controllers ask who the caller is.
