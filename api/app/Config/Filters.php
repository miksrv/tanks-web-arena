<?php

namespace Config;

use App\Filters\PlayerFilter;
use App\Filters\SignedFilter;
use App\Filters\ThrottleFilter;
use CodeIgniter\Config\Filters as BaseFilters;
use CodeIgniter\Filters\Cors;
use CodeIgniter\Filters\ForceHTTPS;
use CodeIgniter\Filters\PageCache;
use CodeIgniter\Filters\PerformanceMetrics;

class Filters extends BaseFilters
{
    /**
     * @var array<string, class-string|list<class-string>>
     */
    public array $aliases = [
        'cors'        => Cors::class,
        'forcehttps'  => ForceHTTPS::class,
        'pagecache'   => PageCache::class,
        'performance' => PerformanceMetrics::class,
        // A known player: `Authorization: Bearer <id>.<token>`
        'player'      => PlayerFilter::class,
        // The ranked server: signed with the shared secret
        'signed'      => SignedFilter::class,
        // At a human pace: `throttle:signUps` (new players), `throttle:signIns` (passwords tried)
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
     * The game may be served from another host than the API: every call answers that host's preflight.
     *
     * @var array<string, array<string, array<string, string>>>|array<string, list<string>>
     */
    public array $globals = [
        'before' => ['cors'],
        'after'  => ['cors'],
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
