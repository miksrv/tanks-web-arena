<?php

namespace App\Libraries;

/**
 * Who the request is from, once a filter has checked it. Today that is an anonymous player; an account a player
 * signs in to later attaches to the same player record, so nothing that reads this changes.
 */
class Identity
{
    /** The player's id; null while nobody is recognised. */
    public ?string $playerId = null;
}
