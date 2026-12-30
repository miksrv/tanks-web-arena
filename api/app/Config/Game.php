<?php

namespace Config;

use CodeIgniter\Config\BaseConfig;

/**
 * The game's own settings. What differs between installations comes from `.env` (`game.server`, `game.secret`,
 * `game.origins`, `game.proxies`); the limits are the same everywhere.
 */
class Game extends BaseConfig
{
    /** `host:port` of the ranked server the game should play on ('' = none: local battles only). */
    public string $server = '';

    /** Shared with the ranked server, never sent to a browser. '' = none of its results are taken. */
    public string $secret = '';

    /** Sites that may call the API from a browser, comma-separated (the game served from another host). */
    public string $origins = '';

    /**
     * Addresses of the proxies the API stands behind, comma-separated ('' = none: a request comes straight from its
     * browser). A request from one of them is taken to come from the last address of its `X-Forwarded-For` (`Identity::address`). Without it
     * every player behind the proxy would share one address, and one pace limit.
     */
    public string $proxies = '';

    /** The longest request body taken, bytes (an offline report of 20 battles is about 8 KB). */
    public int $maxBody = 65536;

    /** Calls of any kind one address may make, and in how many seconds (the ranked server's results are not counted). */
    public int $calls = 240;

    public int $callsWindow = 60;

    /** The counts of past calls are swept out of the cache once in this many calls (`ThrottleFilter::sweep`). */
    public int $sweepEvery = 500;

    /** Battles one address may open or report (an offline report is one), and in how many seconds. */
    public int $reports = 30;

    public int $reportsWindow = 60;

    /** The shortest battle that is recorded, s (a shorter one is dropped: nothing can be decided that fast). */
    public int $minBattle = 20;

    /** A battle opened in a browser and reported later than this, s, is not a battle. */
    public int $maxBattle = 7200;

    /**
     * Battles fought offline and reported in one call later (`POST v1/battles/offline`): at most this many in a call,
     * and none that began more than `offlineWindow` s before it.
     */
    public int $offlineMax = 20;

    public int $offlineWindow = 7 * 24 * 3600;

    /** A signed request, and a player's ticket for the ranked server, are good for this long, s. */
    public int $signedWindow = 300;

    /** The damage a battle reported by a browser may claim: this much, plus `damagePerSecond` for every second it lasted. */
    public int $damageBase = 500;

    public int $damagePerSecond = 100;

    /** The support points such a battle may claim, the same way (kill assists, then what a circle and a call give in time). */
    public int $supportBase = 2000;

    public int $supportPerSecond = 50;

    /** New players one address may make, and in how many seconds. */
    public int $signUps = 30;

    public int $signUpsWindow = 3600;

    /** An account's name: this many characters (letters, digits, `_` and `-`). */
    public int $nameMin = 3;

    public int $nameMax = 20;

    /** The name in the game may be changed once in this many seconds (the first change after registering at once). */
    public int $displayNameEvery = 30 * 86400;

    /** An account's password, characters (bcrypt reads no further than 72 bytes). */
    public int $passwordMin = 6;

    public int $passwordMax = 72;

    /** Sign-in attempts one address may make, and in how many seconds. */
    public int $signIns = 10;

    public int $signInsWindow = 60;

    /**
     * Wrong passwords one account's name may be given from any address (`nameTries`) and from one address
     * (`nameTriesFrom`), and in how many seconds. Only wrong ones count, so the owner signs in whatever others try.
     */
    public int $nameTries = 100;

    public int $nameTriesFrom = 10;

    public int $nameTriesWindow = 900;

    /** Browsers a player may be signed in on at once: one more signs the longest unseen one out. */
    public int $maxSessions = 10;

    /** Where and when a player was last seen is written down no more often than this, s (or when it changes). */
    public int $seenEvery = 600;

    /**
     * The numbers of a battle and the most each may be.
     *
     * @var array<string, int>
     */
    public array $caps = [
        'kills'   => 40,
        'damage'  => 40000,
        'taken'   => 20000,
        'assist'  => 40000,
        'blocked' => 40000,
        'spots'   => 40,
        'shots'   => 600,
        'hits'    => 600,
        'pens'    => 600,
        // A battle brings 3000 to 12 000 (`game/config/ranks.ts`), and up to 1.4 times that with what a battle adds
        // (a victory, a battle with people: `SCORE.bonus`): the rank others see is the sum of these
        'score'   => 28000,
        'support' => 40000,
    ];

    /**
     * The share a victory adds to the score of a battle fought in the browser (`SCORE.bonus.win`,
     * `game/config/score.ts`; such a battle has no other people in it).
     */
    public float $winBonus = 0.2;

    /** Medals a battle may bring, and the longest id of one. */
    public int $maxMedals = 16;

    public int $maxMedalName = 48;

    /**
     * Medals were kept by their Russian names before the game had languages: the id each one has now. A battle
     * reported by an older page (or fought offline before it) still names them so.
     *
     * @var array<string, string>
     */
    public array $legacyMedals = [
        'Медаль Колобанова' => 'kolobanov',
        'Воин'              => 'warrior',
        'Основной калибр'   => 'mainCaliber',
        'Снайпер'           => 'sniper',
        'Разведчик'         => 'scout',
        'Поддержка'         => 'support',
        'Стальная стена'    => 'steelWall',
        'Захватчик'         => 'invader',
        'Защитник'          => 'defender',
        'Мастер критов'     => 'critMaster',
        'Несокрушимый'      => 'unbreakable',
    ];
}
