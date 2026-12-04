<?php

namespace App\Filters;

use App\Libraries\Signer;
use CodeIgniter\Filters\FilterInterface;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\HTTP\ResponseInterface;
use CodeIgniter\I18n\Time;
use Config\Game;

/**
 * The request must come from the ranked server: signed with the secret the two share (`X-Signature`: the
 * HMAC-SHA256 of its body) and recent (its `at`, Unix s), so a captured one cannot be sent again later.
 */
class SignedFilter implements FilterInterface
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Game $config */
        $config = config(Game::class);
        $body   = (string) $request->getBody();

        if (! Signer::valid($body, $request->getHeaderLine('X-Signature'), $config->secret)) {
            return $this->refuse('bad signature');
        }

        $sent = json_decode($body, true);
        $at   = is_array($sent) ? (int) ($sent['at'] ?? 0) : 0;

        if (abs(Time::now()->getTimestamp() - $at) > $config->signedWindow) {
            return $this->refuse('stale');
        }

        return null;
    }

    public function after(RequestInterface $request, ResponseInterface $response, $arguments = null)
    {
        return null;
    }

    private function refuse(string $error): ResponseInterface
    {
        return service('response')->setStatusCode(403)->setJSON(['error' => $error]);
    }
}
