<?php

namespace App\Models;

use CodeIgniter\Model;
use Config\Game;

/**
 * The browsers a player is known in: one token each. A guest has one; a registered player gets another every time
 * they sign in somewhere (`Game::$maxSessions` at most: one more ends the longest unseen). Only the token's hash is
 * stored, so a leaked database gives nobody's player away. Beside it: the address and the browser the session was
 * last seen from, and when (`Identity::seen`).
 */
class SessionModel extends Model
{
    protected $table         = 'sessions';
    protected $returnType    = 'array';
    protected $allowedFields = ['player_id', 'token_hash', 'created_at', 'ip', 'user_agent', 'seen_at'];

    /**
     * A new token of `$player` for one browser (only its hash is kept).
     *
     * @param array{ip: string, user_agent: string|null} $from where the browser is (`Identity::trace`)
     */
    public function issue(string $player, int $now, array $from): string
    {
        $token = bin2hex(random_bytes(24));
        $this->insert(['player_id' => $player, 'token_hash' => self::hash($token), 'created_at' => $now, 'seen_at' => $now] + $from);

        $kept = $this->select('id')->where('player_id', $player)
            ->orderBy('seen_at', 'DESC')->orderBy('id', 'DESC')
            ->findAll(config(Game::class)->maxSessions);
        $this->where('player_id', $player)->whereNotIn('id', array_column($kept, 'id'))->delete();

        return $token;
    }

    /**
     * The session `$token` opens if it is a token of the player `$player`, else null: its id, the player's
     * id as it is stored (the database may match one written in another case), where it was last seen
     * (`ip`, `user_agent`, `seen_at`) and the player's `status`.
     *
     * @return array<string, mixed>|null
     */
    public function opens(string $player, string $token): ?array
    {
        return $this->select('sessions.id, sessions.player_id, sessions.ip, sessions.user_agent, sessions.seen_at, players.status')
            ->join('players', 'players.id = sessions.player_id')
            ->where(['sessions.player_id' => $player, 'sessions.token_hash' => self::hash($token)])
            ->first();
    }

    /** Every session of `$player` but `$keep`: signed out everywhere else. */
    public function dropOthers(string $player, int $keep): void
    {
        $this->where('player_id', $player)->where('id !=', $keep)->delete();
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }
}
