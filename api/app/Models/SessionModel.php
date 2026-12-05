<?php

namespace App\Models;

use CodeIgniter\Model;

/**
 * The browsers a player is known in: one token each. A guest has one; a registered player gets another every time
 * they sign in somewhere. Only the token's hash is stored, so a leaked database gives nobody's player away.
 */
class SessionModel extends Model
{
    protected $table         = 'sessions';
    protected $returnType    = 'array';
    protected $allowedFields = ['player_id', 'token_hash', 'created_at'];

    /** A new token of `$player` for one browser (only its hash is kept). */
    public function issue(string $player, int $now): string
    {
        $token = bin2hex(random_bytes(24));
        $this->insert(['player_id' => $player, 'token_hash' => self::hash($token), 'created_at' => $now]);

        return $token;
    }

    /** The session `$token` opens if it is a token of the player `$player`, else null. */
    public function opens(string $player, string $token): ?int
    {
        $row = $this->select('id')->where(['player_id' => $player, 'token_hash' => self::hash($token)])->first();

        return $row === null ? null : (int) $row['id'];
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
