<?php

namespace App\Filters;

use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Game;

/** New players are made at a human pace: one address gets only so many in a while. */
class SignUpsFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Game $config */
        $config = config(Game::class);
        $key    = 'signups_' . md5($request->getIPAddress());

        if (! service('throttler')->check($key, $config->signUps, $config->signUpsWindow)) {
            return service('response')->setStatusCode(429)->setJSON(['error' => 'too many']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
