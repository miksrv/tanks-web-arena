<?php

namespace App\Libraries;

use Config\Game;

/**
 * The numbers of one finished battle as they are stored: taken from a report (a browser's, or the ranked server's),
 * each within its cap. Nothing in a report is trusted to be of the right type or size.
 */
class BattleFacts
{
    /**
     * @param array<string, mixed> $report
     *
     * @return array<string, int|string> columns of `battles`
     */
    public static function from(array $report, Game $config): array
    {
        $facts = [];

        foreach ($config->caps as $key => $max) {
            $facts[$key] = self::capped($report[$key] ?? 0, $max);
        }
        $facts['hits'] = min($facts['hits'], $facts['shots']);
        $facts['pens'] = min($facts['pens'], $facts['hits']);

        $result            = (int) ($report['result'] ?? -1);
        $facts['result']   = $result === 1 || $result === 0 ? $result : -1;
        $facts['outcome']  = self::word($report['outcome'] ?? '', 16);
        $facts['survived'] = empty($report['survived']) ? 0 : 1;

        // Leaving a battle is a loss, whatever the side went on to do
        if ($facts['outcome'] === 'left') {
            $facts['result']   = -1;
            $facts['survived'] = 0;
        }

        $medals = [];
        $given  = is_array($report['medals'] ?? null) ? array_slice($report['medals'], 0, $config->maxMedals) : [];

        foreach ($given as $name) {
            if (is_string($name) && $name !== '' && mb_strlen($name) <= $config->maxMedalName) {
                $medals[] = $name;
            }
        }
        $facts['medals'] = json_encode($medals, JSON_UNESCAPED_UNICODE);

        return $facts;
    }

    /** A battle with nothing in it: how one stands while it is open, and what is left of one never reported. */
    public static function none(Game $config): array
    {
        return self::from(['outcome' => 'left'], $config);
    }

    /** A short name made of letters, digits, `_` and `-` (a vehicle id, a mode, an outcome, a battle id), or ''. */
    public static function word(mixed $value, int $max = 32): string
    {
        return is_string($value) && preg_match('/^[A-Za-z0-9_-]{1,' . $max . '}$/', $value) === 1 ? $value : '';
    }

    private static function capped(mixed $value, int $max): int
    {
        return is_numeric($value) ? max(0, min($max, (int) round((float) $value))) : 0;
    }
}
