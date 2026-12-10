<?php

namespace App\Filters;

use App\Libraries\Identity;
use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;

/**
 * The request must come from a known player: `Authorization: Bearer <id>.<token>`. The player is then in the
 * `identity` service for the controller. A banned one (`players.status`) is known and refused.
 */
class PlayerFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Identity $identity */
        $identity = service('identity');

        if (! $identity->recognise($request)) {
            return service('response')->setStatusCode(401)->setJSON(['error' => 'unknown player']);
        }
        if ($identity->banned) {
            return service('response')->setStatusCode(403)->setJSON(['error' => 'banned']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
