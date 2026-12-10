<?php

namespace App\Enums;

/**
 * How a battle ended (`Outcome` in game/match/match.ts). The column `battles.outcome` is an ENUM of these: a new
 * outcome is a case here and a migration that widens the column. Until then it is kept as none (null).
 */
enum BattleOutcome: string
{
    case Destroyed = 'destroyed';
    case Capture   = 'capture';
    case Time      = 'time';
    case Defended  = 'defended';
    case Reserves  = 'reserves';
    case Points    = 'points';
    case Broken    = 'broken';
    /** The player left a battle under way: a loss whatever their side went on to do. */
    case Left = 'left';

    /** The outcome a report names, as it is stored; null for anything that is not one. */
    public static function of(mixed $value): ?string
    {
        return is_string($value) ? self::tryFrom($value)?->value : null;
    }
}
