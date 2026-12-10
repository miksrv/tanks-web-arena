<?php

namespace App\Enums;

/**
 * Who counted a battle: the player's browser (`local`, which can be made to say anything; `offline`, the same for a
 * battle fought with no network and reported later) or the ranked server (`server`, the only rows to be trusted).
 * The column `battles.source` is an ENUM of these: a new one needs a migration that widens it.
 */
enum BattleSource: string
{
    case Local   = 'local';
    case Offline = 'offline';
    case Server  = 'server';
}
