<?php

namespace App\Models;

use CodeIgniter\Model;

/**
 * Players. One is made on a browser's first visit and is anonymous: an id and a secret token the browser keeps.
 * Only the token's hash is stored, so a leaked database gives nobody's player away.
 */
class PlayerModel extends Model
{
    protected $table            = 'players';
    protected $primaryKey       = 'id';
    protected $useAutoIncrement = false;
    protected $returnType       = 'array';
    protected $allowedFields    = ['id', 'token_hash', 'created_at'];

    /**
     * A new player.
     *
     * @return array{id: string, token: string} for the browser to keep
     */
    public function enroll(int $now): array
    {
        $id    = bin2hex(random_bytes(16));
        $token = bin2hex(random_bytes(24));
        $this->insert(['id' => $id, 'token_hash' => self::hash($token), 'created_at' => $now]);

        return ['id' => $id, 'token' => $token];
    }

    /** True when `$token` is the token of the player `$id`. */
    public function authentic(string $id, string $token): bool
    {
        $player = $this->find($id);

        return $player !== null && hash_equals($player['token_hash'], self::hash($token));
    }

    private static function hash(string $token): string
    {
        return hash('sha256', $token);
    }
}
