<?php

namespace App\Filters;

use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Game;

/**
 * Things done at a human pace: one address gets only so many in a while. The argument names the limit in `Game`:
 * `throttle:signUps` (new players: `signUps` in `signUpsWindow` seconds), `throttle:signIns` (passwords tried).
 */
class ThrottleFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Game $config */
        $config = config(Game::class);
        $limit  = (string) ($arguments[0] ?? 'signIns');
        $key    = strtolower($limit) . '_' . md5($request->getIPAddress());

        if (! service('throttler')->check($key, $config->{$limit}, $config->{$limit . 'Window'})) {
            return service('response')->setStatusCode(429)->setJSON(['error' => 'too many']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
