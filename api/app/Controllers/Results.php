<?php

namespace App\Controllers;

use App\Libraries\BattleFacts;
use App\Models\BattleModel;
use App\Models\PlayerModel;
use CodeIgniter\HTTP\ResponseInterface;

class Results extends BaseController
{
    /**
     * POST v1/results {at, battle, mode, started, rows: [{player, vehicle, result, …}]}: the ranked server's result
     * of a battle (the `signed` filter has checked the signature and the time). A battle is stored once per player,
     * so a result sent twice changes nothing.
     */
    public function create(): ResponseInterface
    {
        $in      = $this->input();
        $battle  = BattleFacts::word($in['battle'] ?? '', 40);
        $rows    = is_array($in['rows'] ?? null) ? $in['rows'] : [];
        $players = model(PlayerModel::class);
        $battles = model(BattleModel::class);
        $now     = $this->now();
        $stored  = 0;

        foreach ($rows as $row) {
            if (! is_array($row)) {
                continue;
            }

            $player  = BattleFacts::word($row['player'] ?? '');
            $vehicle = BattleFacts::word($row['vehicle'] ?? '');

            if ($battle === '' || $vehicle === '' || $players->find($player) === null) {
                continue;
            }

            $stored += (int) $battles->record([
                'battle_id'  => $battle,
                'player_id'  => $player,
                'source'     => BattleModel::SERVER,
                'vehicle'    => $vehicle,
                'mode'       => BattleFacts::word($in['mode'] ?? '', 16),
                'started_at' => min($now, max(0, (int) ($in['started'] ?? $now))),
                'ended_at'   => $now,
            ] + BattleFacts::from($row, $this->game()));
        }

        return $this->answer(['stored' => $stored]);
    }
}
