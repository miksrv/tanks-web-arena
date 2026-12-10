<?php

namespace App\Enums;

/**
 * The battle modes (`BattleMode` in game/config/match.ts). The column `battles.mode` is an ENUM of these: a new mode
 * is a case here and a migration that widens the column. Until then its battles are kept with no mode (null).
 */
enum BattleMode: string
{
    case Skirmish     = 'skirmish';
    case Standard     = 'standard';
    case Encounter    = 'encounter';
    case Assault      = 'assault';
    case Frontline    = 'frontline';
    case Breakthrough = 'breakthrough';

    /** The mode a report names, as it is stored; null for anything that is not one. */
    public static function of(mixed $value): ?string
    {
        return is_string($value) ? self::tryFrom($value)?->value : null;
    }
}
