<?php

namespace Config;

use App\Filters\BodyFilter;
use App\Filters\PlayerFilter;
use App\Filters\SignedFilter;
use App\Filters\ThrottleFilter;
use CodeIgniter\Config\Filters as BaseFilters;
use CodeIgniter\Filters\Cors;
use CodeIgniter\Filters\ForceHTTPS;
use CodeIgniter\Filters\PageCache;
use CodeIgniter\Filters\PerformanceMetrics;
use CodeIgniter\Filters\SecureHeaders;

class Filters extends BaseFilters
{
    /**
     * @var array<string, class-string|list<class-string>>
     */
    public array $aliases = [
        // No request body longer than `Game::$maxBody`
        'body'        => BodyFilter::class,
        'cors'        => Cors::class,
        'forcehttps'  => ForceHTTPS::class,
        'pagecache'   => PageCache::class,
        'performance' => PerformanceMetrics::class,
        // A known player: `Authorization: Bearer <id>.<token>`
        'player'      => PlayerFilter::class,
        'secureheaders' => SecureHeaders::class,
        // The ranked server: signed with the shared secret
        'signed'      => SignedFilter::class,
        // One address gets only so many calls in a while: `throttle` (calls of any kind), `throttle:signUps` (new
        // players), `throttle:signIns` (passwords tried), `throttle:reports` (battles opened and reported)
        'throttle'    => ThrottleFilter::class,
    ];

    /**
     * @var array{before: list<string>, after: list<string>}
     */
    public array $required = [
        'before' => ['forcehttps', 'pagecache'],
        'after'  => ['pagecache', 'performance'],
    ];

    /**
     * The game may be served from another host than the API: every call answers that host's preflight. No call is
     * longer than a report can be, and no address floods the API: every call but the ranked server's results (which
     * all come from one address, signed) counts against its pace.
     *
     * @var array<string, array<string, array<string, string>>>|array<string, list<string>>
     */
    public array $globals = [
        'before' => ['cors', 'body', 'throttle' => ['except' => 'v1/results']],
        'after'  => ['cors', 'secureheaders'],
    ];

    /**
     * @var array<string, list<string>>
     */
    public array $methods = [];

    /**
     * @var array<string, array<string, list<string>>>
     */
    public array $filters = [];
}
