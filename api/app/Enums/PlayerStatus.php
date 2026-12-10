<?php

namespace App\Enums;

/**
 * Whether a player may use the API (`players.status`, an ENUM of these). A banned one is refused everywhere a player
 * is asked for (`banned`, 403): no battle of theirs is stored, and with no ticket the ranked server takes them for a
 * guest. Set by hand in the database.
 */
enum PlayerStatus: string
{
    case Active = 'active';
    case Banned = 'banned';
}
