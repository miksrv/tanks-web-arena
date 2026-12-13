<?php

namespace App\Models;

use App\Enums\PlayerStatus;
use App\Libraries\Names;
use CodeIgniter\Model;
use Config\Game;

/**
 * Players. One is made on a browser's first visit and is a guest: an id, and a token the browser keeps (in
 * `sessions`). A guest may register on the same record, a name and a password, so nothing they have earned is lost,
 * and then sign in to it from other browsers. `status` (`PlayerStatus`) says whether the player may use the API;
 * `ip`, `user_agent` and `seen_at` where they were last seen from (`Identity::seen`).
 */
class PlayerModel extends Model
{
    /** A bcrypt hash of nothing anyone signs in with: checked against when a name is nobody's (`passwordFits`). */
    private const NO_HASH = '$2y$12$0nOem8q.xn.rOLNAyAsawufepewIN7xjVnqDdTnd7.fec0vhBdBv.';

    protected $table            = 'players';
    protected $primaryKey       = 'id';
    protected $useAutoIncrement = false;
    protected $returnType       = 'array';
    protected $allowedFields    = [
        'id', 'created_at', 'name', 'name_key', 'display_name', 'display_key', 'display_changed_at', 'email',
        'password_hash', 'registered_at', 'offline_until', 'ip', 'user_agent', 'seen_at',
    ];

    /**
     * A new guest.
     *
     * @param array{ip: string, user_agent: string|null} $from where the browser is (`Identity::trace`)
     *
     * @return array{id: string, token: string} for the browser to keep
     */
    public function enroll(int $now, array $from): array
    {
        $id = bin2hex(random_bytes(16));
        $this->insert(['id' => $id, 'created_at' => $now, 'seen_at' => $now] + $from);

        return ['id' => $id, 'token' => model(SessionModel::class)->issue($id, $now, $from)];
    }

    /**
     * Claim the time from where the player's last offline report stopped up to `$now` for a new one: the earliest
     * moment its battles may have begun (never before the player was made), or null when another report took that
     * time first (two sent at once).
     */
    public function claimOffline(string $id, int $now): ?int
    {
        $player = $this->select('created_at, offline_until')->find($id);

        if ($player === null) {
            return null;
        }

        $from = max((int) $player['created_at'], (int) $player['offline_until']);

        if ((int) $player['offline_until'] >= $now) {
            return $from; // claimed this second already: nothing is left to claim (MySQL would count no row changed)
        }
        // Only if no one has moved it since it was read
        $this->where(['id' => $id, 'offline_until' => $player['offline_until']])->set('offline_until', $now)->update();

        return $this->db->affectedRows() === 1 ? $from : null;
    }

    /** How names are compared: case does not make a name another. */
    public static function nameKey(string $name): string
    {
        return Names::key($name);
    }

    /** The registered player who signs in with `$name` (their page's address). */
    public function byName(string $name): ?array
    {
        return $this->where('name_key', self::nameKey($name))->first();
    }

    /**
     * Someone other than `$except` has `$name`, as the name they sign in with or as their name in the game: a name
     * is one player's, whichever of the two it is.
     */
    public function nameTaken(string $name, string $except = ''): bool
    {
        $key = self::nameKey($name);

        return $this->groupStart()->where('name_key', $key)->orWhere('display_key', $key)->groupEnd()
            ->where('id !=', $except)->countAllResults() > 0;
    }

    /** A new name in the game for the player `$id`. */
    public function rename(string $id, string $name, int $now): void
    {
        $this->update($id, ['display_name' => $name, 'display_key' => self::nameKey($name), 'display_changed_at' => $now]);
    }

    public function emailTaken(string $email, string $except = ''): bool
    {
        return $this->where('email', $email)->where('id !=', $except)->countAllResults() > 0;
    }

    /** The guest `$id` becomes a registered player: the same record, so its battles stay its own. */
    public function register(string $id, string $name, string $password, ?string $email, int $now): void
    {
        $this->update($id, [
            'name'          => $name,
            'name_key'      => self::nameKey($name),
            'display_name'  => $name,
            'display_key'   => self::nameKey($name),
            'email'         => $email,
            'password_hash' => password_hash($password, PASSWORD_BCRYPT),
            'registered_at' => $now,
        ]);
    }

    /** @param array<string, mixed>|null $player */
    public static function passwordFits(?array $player, string $password): bool
    {
        $hash = $player['password_hash'] ?? null;
        if ($hash === null) {
            // As slow as a real check, so the time taken does not tell whether the name is anyone's
            password_verify($password, self::NO_HASH);

            return false;
        }

        return password_verify($password, $hash);
    }

    public function setPassword(string $id, string $password): void
    {
        $this->update($id, ['password_hash' => password_hash($password, PASSWORD_BCRYPT)]);
    }

    /**
     * What the player's browser is told about their account; null for a guest. `renameAt`: when the name in the game
     * may be changed again (Unix s; 0: now).
     *
     * @param array<string, mixed>|null $player
     *
     * @return array{name: string, displayName: string, email: string, registeredAt: int, renameAt: int}|null
     */
    public static function account(?array $player): ?array
    {
        if ($player === null || $player['registered_at'] === null) {
            return null;
        }
        $changed = $player['display_changed_at'] ?? null;

        return [
            'name'         => $player['name'],
            'displayName'  => $player['display_name'] ?? $player['name'],
            'email'        => $player['email'] ?? '',
            'registeredAt' => (int) $player['registered_at'],
            'renameAt'     => $changed === null ? 0 : (int) $changed + config(Game::class)->displayNameEvery,
        ];
    }

    /**
     * What anyone is shown of a registered player on their page: the names and since when. Null for a guest or a
     * banned player (they have no page).
     *
     * @param array<string, mixed>|null $player
     *
     * @return array{name: string, displayName: string, registeredAt: int}|null
     */
    public static function card(?array $player): ?array
    {
        if ($player === null || $player['registered_at'] === null || ($player['status'] ?? PlayerStatus::Active->value) !== PlayerStatus::Active->value) {
            return null;
        }

        return [
            'name'         => $player['name'],
            'displayName'  => $player['display_name'] ?? $player['name'],
            'registeredAt' => (int) $player['registered_at'],
        ];
    }

    /**
     * The guest `$guest` signed in to the account `$account` in its browser: the guest's battles become the
     * account's and the guest is gone. A battle both have (one network battle, two browsers) stays the account's.
     */
    public function absorb(string $account, string $guest): bool
    {
        $this->db->transStart();
        $both = $this->db->table('battles g')->select('g.id')
            ->join('battles a', 'a.battle_id = g.battle_id')
            ->where('g.player_id', $guest)->where('a.player_id', $account)
            ->get()->getResultArray();
        if ($both !== []) {
            $this->db->table('battles')->whereIn('id', array_column($both, 'id'))->delete();
        }
        $this->db->table('battles')->where('player_id', $guest)->set('player_id', $account)->update();
        $this->db->table('sessions')->where('player_id', $guest)->delete();
        $this->delete($guest);

        return $this->db->transComplete();
    }
}
