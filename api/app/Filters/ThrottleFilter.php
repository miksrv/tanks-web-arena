<?php

namespace App\Filters;

use App\Libraries\Identity;
use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Cache;
use Config\Game;

/**
 * One address gets only so many calls in a while (the framework's throttler: a bucket of tokens kept in the cache).
 * The argument names the limit in `Game`: none (`calls` in `callsWindow` seconds: every call, so nobody floods the
 * API), `throttle:signUps` (new players), `throttle:signIns` (passwords tried), `throttle:reports` (battles opened
 * and reported). A call over the limit is answered 429 `too many`, with when to come back in `Retry-After`.
 */
class ThrottleFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Game $config */
        $config    = config(Game::class);
        $limit     = (string) ($arguments[0] ?? 'calls');
        $key       = strtolower($limit) . '_' . md5(self::paced(Identity::address($request)));
        $throttler = service('throttler');

        if (random_int(1, $config->sweepEvery) === 1) {
            self::sweep(max($config->callsWindow, $config->reportsWindow, $config->signUpsWindow, $config->signInsWindow, $config->nameTriesWindow));
        }

        if (! $throttler->check($key, $config->{$limit}, $config->{$limit . 'Window'})) {
            return service('response')
                ->setStatusCode(429)
                ->setHeader('Retry-After', (string) max(1, $throttler->getTokenTime()))
                ->setJSON(['error' => 'too many']);
        }

        return null;
    }

    /**
     * Delete the counts nobody has touched for `$window` seconds (the longest limit is over by then): the framework's
     * file cache drops an old file only when the same address comes back, so they would pile up for good.
     */
    private static function sweep(int $window): void
    {
        foreach (glob(config(Cache::class)->file['storePath'] . 'throttler_*') ?: [] as $file) {
            if ((int) @filemtime($file) < time() - $window) {
                @unlink($file); // gone already: another request swept it
            }
        }
    }

    /** Whose pace an address counts against: its own, or its /64 for IPv6 (a subscriber has all of that to call from). */
    public static function paced(string $address): string
    {
        $packed = (string) inet_pton($address);

        return strlen($packed) === 16 ? bin2hex(substr($packed, 0, 8)) : $address;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
