<?php

namespace App\Libraries;

use Config\Game;
use Config\ReservedNames;

/**
 * A player's names: the one they sign in with (also their page's address) and the one in the game. Both follow the
 * same rules: 3 to 20 Latin or Cyrillic letters, digits, `_` and `-`, and none of the reserved words
 * (`Config\ReservedNames`). Latin letters are the plain 26: one with a mark over it, or a letter of another alphabet,
 * would pass for a plain one.
 */
final class Names
{
    /** Letters and digits that look like another, made that one (Cyrillic to Latin, digits to letters). */
    private const ALIKE = [
        'а' => 'a', 'в' => 'b', 'е' => 'e', 'ё' => 'e', 'к' => 'k', 'м' => 'm', 'н' => 'h', 'о' => 'o', 'р' => 'p',
        'с' => 'c', 'т' => 't', 'у' => 'y', 'х' => 'x', 'ь' => 'b', 'з' => '3', 'п' => 'n', 'и' => 'u', 'і' => 'i',
        '0' => 'o', '1' => 'i', 'l' => 'i', '!' => 'i', '3' => 'e', '4' => 'a', '5' => 's', '7' => 't', '8' => 'b',
        '6' => 'b', '9' => 'g', '$' => 's', '@' => 'a',
        'ї' => 'i', 'ј' => 'j', 'ѕ' => 's', 'ӏ' => 'i', 'һ' => 'h', 'ԁ' => 'd', 'ԛ' => 'q', 'ԝ' => 'w', 'ү' => 'y',
        'ґ' => 'r', 'г' => 'r',
    ];

    /** What a name is made of. */
    private const SHAPE = '/^[A-Za-z\p{Cyrillic}0-9_-]+$/u';

    /** How names are compared: case does not make a name another. */
    public static function key(string $name): string
    {
        return mb_strtolower($name, 'UTF-8');
    }

    /** What a name looks like, for the reserved words: lower case, no `_` or `-`, look-alikes made one. */
    public static function skeleton(string $name): string
    {
        $plain = str_replace(['_', '-', ' '], '', self::key($name));

        return strtr(strtr($plain, self::ALIKE), self::ALIKE);
    }

    /** The problem with a name a player chose ('bad name', 'reserved name'), or null when it may be taken. */
    public static function problem(string $name): ?string
    {
        $game   = config(Game::class);
        $length = mb_strlen($name, 'UTF-8');
        // Compared in lower case: a few letters grow there («İ» is two), and the key must fit its column too
        $key = mb_strlen(self::key($name), 'UTF-8');

        if ($length < $game->nameMin || $key > $game->nameMax || preg_match(self::SHAPE, $name) !== 1) {
            return 'bad name';
        }

        return self::reserved($name) ? 'reserved name' : null;
    }

    public static function reserved(string $name): bool
    {
        $words = config(ReservedNames::class);
        $look  = self::skeleton($name);

        foreach ($words->whole as $word) {
            if ($look === self::skeleton($word)) {
                return true;
            }
        }
        foreach ($words->parts as $word) {
            if (str_contains($look, self::skeleton($word))) {
                return true;
            }
        }

        return false;
    }
}
