<?php

namespace App\Filters;

use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Game;

/** No request says more than the longest report can (`Game::$maxBody`): a longer body is refused unread. */
class BodyFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        $max = config(Game::class)->maxBody;

        if ((int) $request->getHeaderLine('Content-Length') > $max || strlen((string) $request->getBody()) > $max) {
            return service('response')->setStatusCode(413)->setJSON(['error' => 'too large']);
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }
}
