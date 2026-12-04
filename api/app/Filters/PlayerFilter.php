<?php

namespace App\Filters;

use App\Libraries\Identity;
use App\Models\PlayerModel;
use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;

/**
 * The request must come from a known player: `Authorization: Bearer <id>.<token>`. The player is then in the
 * `identity` service for the controller.
 */
class PlayerFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        $header = $request->getHeaderLine('Authorization');
        $parts  = str_starts_with($header, 'Bearer ') ? explode('.', substr($header, 7)) : [];

        if (count($parts) !== 2 || ! model(PlayerModel::class)->authentic($parts[0], $parts[1])) {
            return service('response')->setStatusCode(401)->setJSON(['error' => 'unknown player']);
        }

        /** @var Identity $identity */
        $identity           = service('identity');
        $identity->playerId = $parts[0];

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
