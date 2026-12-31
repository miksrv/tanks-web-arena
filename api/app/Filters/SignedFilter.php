<?php

namespace App\Filters;

use App\Libraries\Signer;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\I18n\Time;
use Config\Game;

/**
 * The request must come from the ranked server: signed with the secret the two share (`X-Signature`: the
 * HMAC-SHA256 of its body) and recent (its `at`, Unix s), so a captured one cannot be sent again later.
 */
class SignedFilter extends BeforeFilter
{
    public function before(RequestInterface $request, $arguments = null)
    {
        /** @var Game $config */
        $config = config(Game::class);
        $body   = (string) $request->getBody();

        if (! Signer::valid($body, $request->getHeaderLine('X-Signature'), $config->secret)) {
            return $this->refuse(403, 'bad signature');
        }

        $sent = json_decode($body, true);
        $at   = is_array($sent) ? (int) ($sent['at'] ?? 0) : 0;

        if (abs(Time::now()->getTimestamp() - $at) > $config->signedWindow) {
            return $this->refuse(403, 'stale');
        }

        return null;
    }
}
