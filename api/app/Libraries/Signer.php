<?php

namespace App\Libraries;

/**
 * HMAC-SHA256 signatures with a secret two parties share: the requests of the ranked server, and the
 * tickets that tell the ranked server who a player is.
 */
class Signer
{
    public static function sign(string $text, string $secret): string
    {
        return hash_hmac('sha256', $text, $secret);
    }

    /** True when `$signature` is `$text` signed with `$secret`. With no secret nothing is ever valid. */
    public static function valid(string $text, string $signature, string $secret): bool
    {
        return $secret !== '' && hash_equals(self::sign($text, $secret), $signature);
    }

    /**
     * A ticket naming `$playerId`, good until `$expires` (Unix s): `<player>.<expires>.<name>.<xp>.<signature>`. `$name`:
     * the account's name, shown to the others in the battle ('' for a guest; a name has no dots, `Names::problem`); `$xp`: the
     * experience of the player's rank, for the badge the others see.
     */
    public static function ticket(string $playerId, int $expires, string $name, int $xp, string $secret): string
    {
        $claim = $playerId . '.' . $expires . '.' . $name . '.' . $xp;

        return $claim . '.' . self::sign($claim, $secret);
    }
}
