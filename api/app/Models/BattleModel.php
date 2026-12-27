<?php

namespace App\Models;

use App\Enums\BattleSource;
use App\Libraries\BattleFacts;
use CodeIgniter\Database\Exceptions\DatabaseException;
use CodeIgniter\Model;
use Config\Game;

/**
 * Battles: one row for each battle of each player. `source` says who counted it (`BattleSource`): `local` (the
 * player's browser, which can be made to say anything), `offline` (the browser too, a battle fought with no network
 * and reported later: its times are the browser's word as well) or `server` (the ranked server). A row with no
 * `ended_at` is a battle opened in a browser and not reported yet. `mode` and `outcome` are words of `BattleMode`
 * and `BattleOutcome`, or null for one the API does not know.
 */
class BattleModel extends Model
{
    protected $table         = 'battles';
    protected $returnType    = 'array';
    protected $allowedFields = [
        'battle_id', 'player_id', 'source', 'vehicle', 'mode', 'started_at', 'ended_at', 'result', 'outcome',
        'kills', 'damage', 'taken', 'assist', 'blocked', 'spots', 'shots', 'hits', 'pens', 'score',
        'support', 'medals',
    ];

    /**
     * A battle in the player's browser begins. One they left open (a closed tab, a reloaded page) is a loss by
     * leaving if it had lasted long enough to count, and forgotten otherwise. When it was left nobody knows, so it takes
     * up no time (as in `abandon`): stretched to now it would refuse the battles fought offline meanwhile.
     *
     * @return string the id the battle is reported with
     */
    public function open(string $player, string $vehicle, ?string $mode, int $now, Game $config): string
    {
        $unfinished = ['player_id' => $player, 'ended_at' => null];
        $this->where($unfinished)->where('started_at >', $now - $config->minBattle)->delete();
        $this->where($unfinished)->set('ended_at', 'started_at', false)->update();

        $id = bin2hex(random_bytes(16));
        $this->insert([
            'battle_id'  => $id,
            'player_id'  => $player,
            'source'     => BattleSource::Local->value,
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
            ->where(['player_id' => $player, 'battle_id' => $battle, 'source' => BattleSource::Local->value, 'ended_at' => null])
            ->first();

        return $row === null ? null : (int) $row['started_at'];
    }

    /**
     * The open battle has ended with these numbers. False: it is not open (any more): two reports of one battle in
     * the same moment, only the first counts.
     *
     * @param array<string, int|string|null> $facts
     */
    public function close(string $player, string $battle, int $now, array $facts): bool
    {
        $this->where(['player_id' => $player, 'battle_id' => $battle, 'source' => BattleSource::Local->value, 'ended_at' => null])
            ->set($facts + ['ended_at' => $now])
            ->update();

        return $this->db->affectedRows() === 1;
    }

    /**
     * The time the player's finished battles take up between `$from` and `$now`: [began, ended] of each, Unix s.
     *
     * @return list<array{0: int, 1: int}>
     */
    public function spans(string $player, int $from, int $now): array
    {
        $rows = $this->select('started_at, ended_at')
            ->where('player_id', $player)
            ->where('started_at <', $now)
            ->where('ended_at >', $from)
            ->findAll();

        return array_map(static fn (array $row): array => [(int) $row['started_at'], (int) $row['ended_at']], $rows);
    }

    /**
     * Close every battle of the player still open that began before `$before` as left at its start: it takes up no
     * time and counts as a loss by leaving (its numbers are `BattleFacts::none`), so it can no longer be reported. One
     * begun since may still be fought (the same account in another browser).
     */
    public function abandon(string $player, int $before): void
    {
        $this->where(['player_id' => $player, 'source' => BattleSource::Local->value, 'ended_at' => null])
            ->where('started_at <', $before)
            ->set('ended_at', 'started_at', false)
            ->update();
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
        if ($this->has((string) $row['player_id'], (string) $row['battle_id'])) {
            return false;
        }

        try {
            return $this->insert($row) !== false;
        } catch (DatabaseException $e) {
            // Stored by another request in the same moment: the unique index refused this one. Anything else is a
            // failure the caller must hear of, or the battle would pass for stored and never be sent again
            if ($this->has((string) $row['player_id'], (string) $row['battle_id'])) {
                return false;
            }

            throw $e;
        }
    }

    /** The experience of the player's rank: the scores of their finished battles, summed (`game/match/rank.ts`). */
    public function experience(string $player): int
    {
        $row = $this->builder()->selectSum('score', 'xp')->where(['player_id' => $player, 'ended_at !=' => null])->get()->getRowArray();

        return (int) ($row['xp'] ?? 0);
    }

    /**
     * The player's totals on each vehicle, in the shape the game shows (`TankRecord` in client/src/records.ts).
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
