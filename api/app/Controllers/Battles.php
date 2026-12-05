<?php

namespace App\Controllers;

use App\Libraries\BattleFacts;
use App\Models\BattleModel;
use CodeIgniter\HTTP\ResponseInterface;

/**
 * Battles fought in the browser. The browser reports them, so they can be made up; what limits that: a battle must
 * be opened before it is reported and cannot end sooner than it could have been fought, a player has one open
 * battle at a time, every number is capped, and the row is marked `local`.
 */
class Battles extends BaseController
{
    /** POST v1/battles {vehicle, mode}: a battle begins. Answers the id it must be reported with. */
    public function open(): ResponseInterface
    {
        $in      = $this->input();
        $vehicle = BattleFacts::word($in['vehicle'] ?? '');

        if ($vehicle === '') {
            return $this->refuse(400, 'no vehicle');
        }

        $battle = model(BattleModel::class)->open(
            $this->playerId(),
            $vehicle,
            BattleFacts::word($in['mode'] ?? '', 16),
            $this->now(),
            $this->game(),
        );

        return $this->answer(['battle' => $battle], 201);
    }

    /** PUT v1/battles/<id> {result, outcome, kills, …}: the battle has ended. Answers the player's totals with it. */
    public function report(string $battle): ResponseInterface
    {
        $battles = model(BattleModel::class);
        $player  = $this->playerId();
        $game    = $this->game();
        $started = $battles->openedAt($player, BattleFacts::word($battle, 40));

        if ($started === null) {
            return $this->refuse(409, 'no such open battle');
        }

        $lasted = $this->now() - $started;
        $facts  = BattleFacts::from($this->input(), $game);
        // Leaving is a loss however soon it comes; a battle that claims anything else must have lasted long enough
        $left = $facts['outcome'] === 'left' && $lasted <= $game->maxBattle;

        if (! $left && ($lasted < $game->minBattle || $lasted > $game->maxBattle)) {
            $battles->forget($player, $battle);

            return $this->refuse(422, 'not a battle');
        }

        $facts['damage']  = min($facts['damage'], $game->damageBase + $lasted * $game->damagePerSecond);
        $facts['support'] = min($facts['support'], $game->supportBase + $lasted * $game->supportPerSecond);
        // The score is made of the other numbers (`game/match/score.ts`): no more than they can give at their most
        $facts['score'] = min(
            $facts['score'],
            $facts['damage'] + $facts['assist'] + 10 * $facts['shots'] + 100 * $facts['kills'] + $facts['support'],
        );
        $battles->close($player, $battle, $this->now(), $facts);

        return $this->answer(['records' => $battles->records($player)]);
    }
}
