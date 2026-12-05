<?php

namespace App\Libraries;

use App\Models\SessionModel;
use CodeIgniter\HTTP\RequestInterface;

/**
 * Who the request is from, once a filter has checked it: a player (a guest or a registered one, the same record
 * either way) in one of their browsers.
 */
class Identity
{
    /** The player's id; null while nobody is recognised. */
    public ?string $playerId = null;

    /** The browser's session (its token) the request came with. */
    public ?int $sessionId = null;

    /**
     * Recognise the caller by `Authorization: Bearer <player>.<token>`. False when the header names nobody known.
     */
    public function recognise(RequestInterface $request): bool
    {
        $header = $request->getHeaderLine('Authorization');
        $parts  = str_starts_with($header, 'Bearer ') ? explode('.', substr($header, 7)) : [];
        $id     = count($parts) === 2 ? model(SessionModel::class)->opens($parts[0], $parts[1]) : null;

        if ($id === null) {
            return false;
        }
        $this->playerId  = $parts[0];
        $this->sessionId = $id;

        return true;
    }
}
