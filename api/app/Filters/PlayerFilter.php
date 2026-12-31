<?php

namespace App\Filters;

use App\Libraries\Identity;
use CodeIgniter\HTTP\RequestInterface;

/**
 * The request must come from a known player: `Authorization: Bearer <id>.<token>`. The player is then in the
 * `identity` service for the controller. A banned one (`players.status`) is known and refused.
 */
class PlayerFilter extends BeforeFilter
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Identity $identity */
        $identity = service('identity');

        if (! $identity->recognise($request)) {
            return $this->refuse(401, 'unknown player');
        }
        if ($identity->banned) {
            return $this->refuse(403, 'banned');
        }

        return null;
    }
}
