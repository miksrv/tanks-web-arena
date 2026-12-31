<?php

namespace App\Filters;

use CodeIgniter\HTTP\RequestInterface;
use Config\Game;

/** No request says more than the longest report can (`Game::$maxBody`): a longer body is refused unread. */
class BodyFilter extends BeforeFilter
{
    public function before(RequestInterface $request, $arguments = null)
    {
        $max = config(Game::class)->maxBody;

        if ((int) $request->getHeaderLine('Content-Length') > $max || strlen((string) $request->getBody()) > $max) {
            return $this->refuse(413, 'too large');
        }

        return null;
    }
}
