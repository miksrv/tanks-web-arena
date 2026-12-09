<?php

namespace App\Models;

use App\Libraries\BattleFacts;
use CodeIgniter\Model;
use Config\Game;

/**
 * Battles: one row for each battle of each player. `source` says who counted it: `local` (the player's browser,
 * which can be made to say anything), `offline` (the browser too, a battle fought with no network and reported
 * later: its times are the browser's word as well) or `server` (the ranked server). A row with no `ended_at` is a
 * battle opened in a browser and not reported yet.
 */
class BattleModel extends Model
{
    public const LOCAL   = 'local';
    public const SERVER  = 'server';
    public const OFFLINE = 'offline';

    protected $table         = 'battles';
    protected $returnType    = 'array';
    protected $allowedFields = [
        'battle_id', 'player_id', 'source', 'vehicle', 'mode', 'started_at', 'ended_at', 'result', 'outcome',
        'kills', 'damage', 'taken', 'assist', 'blocked', 'spots', 'shots', 'hits', 'pens', 'score',
        'support', 'medals',
    ];

    /**
     * A battle in the player's browser begins. One they left open (a closed tab, a reloaded page) is a loss by
     * leaving if it had lasted long enough to count, and forgotten otherwise.
     *
     * @return string the id the battle is reported with
     */
    public function open(string $player, string $vehicle, string $mode, int $now, Game $config): string
    {
        $unfinished = ['player_id' => $player, 'ended_at' => null];
        $this->where($unfinished)->where('started_at >', $now - $config->minBattle)->delete();
        $this->where($unfinished)->set('ended_at', $now)->update();

        $id = bin2hex(random_bytes(16));
        $this->insert([
            'battle_id'  => $id,
            'player_id'  => $player,
            'source'     => self::LOCAL,
            'vehicle'    => $vehicle,
            'mode'       => $mode,
            'started_at' => $now,
            'ended_at'   => null,
        ] + BattleFacts::none($config));

        return $id;
    }

    /** When the player's open battle `$battle` began (Unix s); null if there is no such open battle. */
    public function openedAt(string $player, string $battle): ?int
    {
        $row = $this->select('started_at')
            ->where(['player_id' => $player, 'battle_id' => $battle, 'source' => self::LOCAL, 'ended_at' => null])
            ->first();

        return $row === null ? null : (int) $row['started_at'];
    }

    /**
     * The open battle has ended with these numbers.
     *
     * @param array<string, int|string> $facts
     */
    public function close(string $player, string $battle, int $now, array $facts): void
    {
        $this->where(['player_id' => $player, 'battle_id' => $battle])->set($facts + ['ended_at' => $now])->update();
    }

    /**
     * The time the player's battles take up between `$from` and `$now`: [began, ended] of each, Unix s; a battle
     * still open takes up all the time since it began. The battles `$except` (ids) are left out.
     *
     * @param list<string> $except
     *
     * @return list<array{0: int, 1: int}>
     */
    public function spans(string $player, int $from, int $now, array $except = []): array
    {
        $query = $this->select('battle_id, started_at, ended_at')
            ->where('player_id', $player)
            ->where('started_at <', $now)
            ->groupStart()->where('ended_at >', $from)->orWhere('ended_at', null)->groupEnd();
        $spans = [];

        foreach ($query->findAll() as $row) {
            if (! in_array($row['battle_id'], $except, true)) {
                $spans[] = [(int) $row['started_at'], $row['ended_at'] === null ? $now : (int) $row['ended_at']];
            }
        }

        return $spans;
    }

    public function has(string $player, string $battle): bool
    {
        return $this->where(['player_id' => $player, 'battle_id' => $battle])->countAllResults() > 0;
    }

    public function forget(string $player, string $battle): void
    {
        $this->where(['player_id' => $player, 'battle_id' => $battle])->delete();
    }

    /**
     * Store a finished battle, unless the player already has this one.
     *
     * @param array<string, int|string|null> $row
     */
    public function record(array $row): bool
    {
        $known = $this->where(['player_id' => $row['player_id'], 'battle_id' => $row['battle_id']])->countAllResults();

        return $known === 0 && $this->insert($row) !== false;
    }

    /**
     * The player's totals on each vehicle, in the shape the game shows (`TankRecord` in client/src/app/records.ts).
     *
     * @return array<string, array<string, mixed>>|object vehicle id → its totals (an empty object when there are none)
     */
    public function records(string $player): array|object
    {
        $finished = ['player_id' => $player, 'ended_at !=' => null];
        $sums     = [
            'kills', 'damage', 'taken', 'assist', 'blocked', 'spots', 'shots', 'hits', 'pens', 'score', 'support',
        ];
        $select   = 'vehicle, COUNT(*) AS battles'
            . ', SUM(CASE WHEN result = 1 THEN 1 ELSE 0 END) AS wins'
            . ', SUM(CASE WHEN result = 0 THEN 1 ELSE 0 END) AS draws'
            . ', MAX(damage) AS bestDamage, MAX(kills) AS bestKills, MAX(score) AS bestScore, MAX(ended_at) AS lastPlayed';

        foreach ($sums as $column) {
            $select .= ", SUM({$column}) AS {$column}";
        }

        $records = [];

        foreach ($this->builder()->select($select, false)->where($finished)->groupBy('vehicle')->get()->getResultArray() as $row) {
            $record = ['medals' => []];

            foreach ($row as $key => $value) {
                if ($key !== 'vehicle') {
                    $record[$key] = (int) $value;
                }
            }
            // The game counts time in milliseconds
            $record['lastPlayed'] *= 1000;
            $records[$row['vehicle']] = $record;
        }

        $decorated = $this->builder()->select('vehicle, medals')->where($finished)->where('medals !=', '[]')->get();

        foreach ($decorated->getResultArray() as $row) {
            foreach (json_decode($row['medals'], true) ?: [] as $name) {
                $medals        = &$records[$row['vehicle']]['medals'];
                $medals[$name] = ($medals[$name] ?? 0) + 1;
                unset($medals);
            }
        }

        // JSON objects, not lists, when they are empty
        foreach ($records as &$record) {
            $record['medals'] = (object) $record['medals'];
        }

        return $records === [] ? (object) [] : $records;
    }
}
