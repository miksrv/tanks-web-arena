<?php

namespace Config;

use CodeIgniter\Config\BaseConfig;

/**
 * Names nobody may take, as a sign-in name or a name in the game: the game's own words and those of the people who run
 * it, so nobody passes for them. A name is compared by its skeleton (`App\Libraries\Names::skeleton`): lower case,
 * without `_` and `-`, with letters and digits that look alike made one (`Аdm1n` is `admin`), so a reserved word
 * cannot be dressed up. Words are written plainly here, in any case; their skeletons are made the same way.
 */
class ReservedNames extends BaseConfig
{
    /**
     * Refused when the whole name is one of these.
     *
     * @var list<string>
     */
    public array $whole = [
        'mod', 'mods', 'dev', 'devs', 'bot', 'bots', 'api', 'root', 'sys', 'system', 'server', 'host',
        'null', 'undefined', 'nan', 'none', 'nobody', 'anonymous', 'unknown', 'guest', 'player', 'players', 'you',
        'everyone', 'all', 'test', 'tester', 'team', 'help', 'info', 'news', 'press', 'security', 'abuse',
        'webmaster', 'postmaster', 'hostmaster', 'noreply', 'settings', 'stats', 'profile', 'account', 'login',
        'logout', 'register', 'signin', 'signup',
        'мод', 'бот', 'боты', 'гость', 'игрок', 'все', 'система', 'сервер', 'никто', 'аноним',
        'тест', 'помощь', 'команда', 'новости',
    ];

    /**
     * Refused when the name holds one of these anywhere.
     *
     * @var list<string>
     */
    public array $parts = [
        'admin', 'moderat', 'support', 'staff', 'official', 'developer', 'owner', 'operator', 'gamemaster',
        'superuser', 'sysop', 'steelfront', 'miksoft',
        'админ', 'модерат', 'поддержк', 'техподдерж', 'разработчик', 'официальн', 'владелец', 'оператор',
        'стальнойфронт', 'сотрудник',
    ];
}
