<?php

namespace App\Controllers;

use App\Enums\BattleMode;
use App\Enums\BattleOutcome;
use App\Enums\BattleSource;
use App\Libraries\BattleFacts;
use App\Models\BattleModel;
use App\Models\PlayerModel;
use CodeIgniter\HTTP\ResponseInterface;
use Config\Game;

/**
 * Battles fought in the browser. The browser reports them, so they can be made up; what limits that: a battle must
 * be opened before it is reported and cannot end sooner than it could have been fought, a player has one open
 * battle at a time, every number is capped, and the row is marked `local`.
 *
 * Battles fought with no network are reported later, several at once (`offline`). Their times are the browser's word
 * too, so they are held to the time that has really passed: each moment can be claimed once (by one report, and by
 * one battle), none before the player's last such report or the player's making, so they never add up to more time
 * than a player could have spent fighting.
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
            BattleMode::of($in['mode'] ?? null),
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
        $battle  = BattleFacts::word($battle, 40);
        $started = $battles->openedAt($player, $battle);

        if ($started === null) {
            return $this->refuse(409, 'no such open battle');
        }

        $lasted = $this->now() - $started;
        $facts  = BattleFacts::from($this->input(), $game);

        if (! self::longEnough($facts, $lasted, $game)) {
            $battles->forget($player, $battle);

            return $this->refuse(422, 'not a battle');
        }

        if (! $battles->close($player, $battle, $this->now(), self::inTime($facts, $lasted, $game))) {
            return $this->refuse(409, 'no such open battle'); // reported by another request in the same moment
        }

        return $this->answer(['records' => $battles->records($player)]);
    }

    /**
     * POST v1/battles/offline {battles: [{id | battle, vehicle, mode, startedAgo, endedAgo, result, …}]}: battles
     * fought while the API was out of reach, oldest or newest first. Each is a new one (`id`, made by the browser)
     * or one opened here whose report did not get through (`battle`, the id it was opened with). Its times are
     * seconds before this request (the device's clock may be set wrong; the time between two of its readings is
     * still right). A battle that breaks a rule is left out, the rest are kept. Answers how many were kept and the
     * player's totals.
     */
    public function offline(): ResponseInterface
    {
        $game  = $this->game();
        $now   = $this->now();
        $given = $this->input()['battles'] ?? null;

        if (! is_array($given) || ! array_is_list($given) || count($given) > $game->offlineMax) {
            return $this->refuse(400, 'not a list of battles');
        }

        $player = $this->playerId();
        // The claim and the battles it keeps are stored together or not at all: a report that fails halfway can be
        // sent again
        $db = db_connect();
        $db->transStart();
        $from = model(PlayerModel::class)->claimOffline($player, $now);

        if ($from === null) {
            $db->transComplete();

            return $this->refuse(409, 'busy');
        }
        $from = max($from, $now - $game->offlineWindow);

        $battles = model(BattleModel::class);
        $claims  = [];

        foreach ($given as $item) {
            $claim = is_array($item) ? $this->claim($item, $player, $from, $now, $battles) : null;

            if ($claim !== null) {
                $claims[] = $claim;
            }
        }
        usort($claims, static fn (array $a, array $b): int => $a['span'][0] <=> $b['span'][0]);

        // The time the player's finished battles take up. A battle still open is not among them: one named here is
        // closed by this report, and every other one begun before the last battle kept here ended (its report lost,
        // or never sent) is closed below as left at its start, so its time is never counted twice. One begun later
        // may still be fought in another browser, and is left open (it is closed as left when no battle lasts that
        // long any more)
        $taken = $claims === [] ? [] : $battles->spans($player, $claims[0]['span'][0], $now);
        $kept  = 0;
        $last  = $now - $game->maxBattle;

        foreach ($claims as $claim) {
            if (self::overlaps($claim['span'], $taken)) {
                continue;
            }
            [$started, $ended] = $claim['span'];
            $facts             = self::inTime($claim['facts'], $ended - $started, $game);

            if ($claim['battle'] !== '') {
                $stored = $battles->close($player, $claim['battle'], $ended, $facts);
            } else {
                $stored = $battles->record([
                    'battle_id'  => $claim['id'],
                    'player_id'  => $player,
                    'source'     => BattleSource::Offline->value,
                    'vehicle'    => $claim['vehicle'],
                    'mode'       => $claim['mode'],
                    'started_at' => $started,
                    'ended_at'   => $ended,
                ] + $facts);
            }

            if ($stored) {
                $taken[] = $claim['span'];
                $last    = max($last, $ended);
                $kept++;
            }
        }

        $battles->abandon($player, $last);
        $db->transComplete();

        if (! $db->transStatus()) {
            return $this->refuse(503, 'not stored');
        }

        return $this->answer(['kept' => $kept, 'records' => $battles->records($player)]);
    }

    /**
     * One battle of an offline report, when it keeps the rules that need nothing but itself: its time, as Unix s,
     * and its numbers. Null: it is left out (or, a battle with an id already kept, it was kept by an earlier report
     * whose answer was lost).
     *
     * @param array<string, mixed> $item
     *
     * @return array{span: array{0: int, 1: int}, battle: string, id: string, vehicle: string, mode: string|null, facts: array<string, int|string|null>}|null
     */
    private function claim(array $item, string $player, int $from, int $now, BattleModel $battles): ?array
    {
        $game     = $this->game();
        $endedAgo = $item['endedAgo'] ?? null;

        if (! is_int($endedAgo) || $endedAgo < 0) {
            return null;
        }
        $ended  = $now - $endedAgo;
        $battle = BattleFacts::word($item['battle'] ?? '', 40);
        $id     = BattleFacts::word($item['id'] ?? '', 40);

        if ($battle !== '') {
            // Opened here: when it began is known, not the browser's word
            $started = $battles->openedAt($player, $battle);
        } else {
            $startedAgo = $item['startedAgo'] ?? null;
            $started    = is_int($startedAgo) && $id !== '' && ! $battles->has($player, $id) ? $now - $startedAgo : null;

            if ($started !== null && $started < $from) {
                $started = null; // in time already claimed, or too long ago
            }
        }

        $vehicle = BattleFacts::word($item['vehicle'] ?? '');

        if ($started === null || ($battle === '' && $vehicle === '')) {
            return null;
        }

        $facts = BattleFacts::from($item, $game);

        $lasted = $ended - $started;

        // Leaving counts however soon it comes only for a battle opened here: one never opened must have been fought
        if (! self::longEnough($facts, $lasted, $game) || ($battle === '' && $lasted < $game->minBattle)) {
            return null;
        }

        return [
            'span'    => [$started, $ended],
            'battle'  => $battle,
            'id'      => $id,
            'vehicle' => $vehicle,
            'mode'    => BattleMode::of($item['mode'] ?? null),
            'facts'   => $facts,
        ];
    }

    /**
     * A battle that claims anything must have lasted long enough to be fought, and no battle lasts for hours; leaving
     * is a loss however soon it comes.
     *
     * @param array<string, int|string|null> $facts
     */
    private static function longEnough(array $facts, int $lasted, Game $game): bool
    {
        if ($lasted < 0 || $lasted > $game->maxBattle) {
            return false;
        }

        return $facts['outcome'] === BattleOutcome::Left->value || $lasted >= $game->minBattle;
    }

    /**
     * The numbers no more than a battle of that length can bring.
     *
     * @param array<string, int|string|null> $facts
     *
     * @return array<string, int|string|null>
     */
    private static function inTime(array $facts, int $lasted, Game $game): array
    {
        $facts['damage']  = min($facts['damage'], $game->damageBase + $lasted * $game->damagePerSecond);
        $facts['support'] = min($facts['support'], $game->supportBase + $lasted * $game->supportPerSecond);
        // The score is made of the other numbers (`game/match/score.ts`): no more than they can give at their most,
        // with what a victory adds to them (the game rounds the whole once, each number here was rounded apart)
        $most           = $facts['damage'] + $facts['assist'] + 10 * $facts['shots'] + 100 * $facts['kills'] + $facts['support'];
        $bonus          = (int) $facts['result'] === 1 ? 1 + $game->winBonus : 1;
        $facts['score'] = min($facts['score'], (int) ceil(($most + 2) * $bonus));

        return $facts;
    }

    /**
     * The span shares time with one of those (touching ends do not).
     *
     * @param array{0: int, 1: int}       $span
     * @param list<array{0: int, 1: int}> $taken
     */
    private static function overlaps(array $span, array $taken): bool
    {
        foreach ($taken as [$began, $ended]) {
            if ($span[0] < $ended && $began < $span[1]) {
                return true;
            }
        }

        return false;
    }
}
