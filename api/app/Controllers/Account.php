<?php

namespace App\Controllers;

use App\Libraries\Names;
use App\Libraries\PasswordTries;
use App\Models\PlayerModel;
use App\Models\SessionModel;
use CodeIgniter\Database\Exceptions\DatabaseException;
use CodeIgniter\HTTP\ResponseInterface;

/**
 * The player's account. Registering is never needed to play: it gives the player's record (and every battle on it)
 * a name and a password, so it can be signed in to from another browser and is not lost with this one.
 */
class Account extends BaseController
{
    /** GET v1/account: `{account}`, null for a guest. */
    public function show(): ResponseInterface
    {
        return $this->answer(['account' => PlayerModel::account($this->player())]);
    }

    /**
     * POST v1/account `{name, password, email?}`: the guest registers. Their id stays, so the battles they played as
     * a guest stay theirs.
     */
    public function create(): ResponseInterface
    {
        $players = model(PlayerModel::class);
        $in      = $this->input();
        $name    = trim($this->text($in, 'name'));
        $email   = $this->email($in['email'] ?? '');

        if (PlayerModel::account($this->player()) !== null) {
            return $this->refuse(409, 'registered');
        }
        $problem = Names::problem($name);
        if ($problem !== null) {
            return $this->refuse(422, $problem);
        }
        if (! $this->passwordFits($in['password'] ?? null)) {
            return $this->refuse(422, 'bad password');
        }
        if ($email === false) {
            return $this->refuse(422, 'bad email');
        }
        if ($players->nameTaken($name)) {
            return $this->refuse(409, 'name taken');
        }
        if ($email !== null && $players->emailTaken($email)) {
            return $this->refuse(409, 'email taken');
        }

        try {
            $players->register($this->playerId(), $name, $in['password'], $email, $this->now());
        } catch (DatabaseException $e) {
            // Taken by another in the same moment: the unique index refused it. Anything else is a fault of ours
            if ($players->nameTaken($name)) {
                return $this->refuse(409, 'name taken');
            }
            if ($email !== null && $players->emailTaken($email)) {
                return $this->refuse(409, 'email taken');
            }

            throw $e;
        }

        return $this->answer(['account' => PlayerModel::account($this->player())], 201);
    }

    /**
     * PATCH v1/account `{displayName?, current?, password?, email?}`: a new name in the game, and/or a new password
     * or email with the password in use (all checked first: one refused, nothing changes). The name in the game needs
     * no password, but changes only once in a while (`Config\Game::$displayNameEvery`: `too soon` with `renameAt`).
     * A new password signs the player out of every other browser.
     */
    public function update(): ResponseInterface
    {
        $players = model(PlayerModel::class);
        $player  = $this->player();
        $in      = $this->input();
        $secret  = array_key_exists('password', $in) || array_key_exists('email', $in);

        if (PlayerModel::account($player) === null) {
            return $this->refuse(409, 'guest');
        }
        // Everything is checked before anything changes: a refusal leaves the account as it was
        if ($secret) {
            // Paced as signing in is: a stolen session must not be a way round the count of wrong passwords
            $tries = new PasswordTries((string) $player['name'], $this->request);
            if ($tries->spent()) {
                return $this->refuse(429, 'too many');
            }
            if (! PlayerModel::passwordFits($player, $this->text($in, 'current'))) {
                $tries->wrong();

                return $this->refuse(403, 'wrong password');
            }
            if (array_key_exists('password', $in) && ! $this->passwordFits($in['password'])) {
                return $this->refuse(422, 'bad password');
            }
            if (array_key_exists('email', $in)) {
                $email = $this->email($in['email']);
                if ($email === false) {
                    return $this->refuse(422, 'bad email');
                }
                if ($email !== null && $players->emailTaken($email, $player['id'])) {
                    return $this->refuse(409, 'email taken');
                }
            }
        }
        // The new name, the new email, the new password and the other browsers signed out: all of it or nothing. A
        // query refused in the transaction (a unique index: taken by another in the same moment) must throw, or the
        // rest would be committed without it
        $db = db_connect();
        $db->transException(true)->transBegin();
        $refusal = null;

        try {
            if (array_key_exists('displayName', $in)) {
                $refusal = $this->renaming($player, trim($this->text($in, 'displayName')));
            }
            if ($refusal === null && array_key_exists('email', $in)) {
                $players->update($player['id'], ['email' => $email ?? null]);
            }
            if ($refusal === null && array_key_exists('password', $in)) {
                $players->setPassword($player['id'], $in['password']);
                model(SessionModel::class)->dropOthers($player['id'], (int) $this->identity()->sessionId);
            }
        } catch (DatabaseException) {
            $refusal = $this->refuse(409, 'email taken'); // taken by another in the same moment
        } finally {
            $db->transException(false);
        }
        if ($refusal !== null) {
            $db->transRollback();
            $db->resetTransStatus();

            return $refusal;
        }
        $db->transCommit();

        return $this->answer(['account' => PlayerModel::account($this->player())]);
    }

    /**
     * Give `$player` the name in the game `$name`; the refusal when it may not be (the same name: nothing to do).
     *
     * @param array<string, mixed> $player
     */
    private function renaming(array $player, string $name): ?ResponseInterface
    {
        if ($name === ($player['display_name'] ?? $player['name'])) {
            return null;
        }
        $problem = Names::problem($name);
        if ($problem !== null) {
            return $this->refuse(422, $problem);
        }
        $at = PlayerModel::account($player)['renameAt'];
        if ($at > $this->now()) {
            return $this->answer(['error' => 'too soon', 'renameAt' => $at], 429);
        }
        $players = model(PlayerModel::class);
        if ($players->nameTaken($name, $player['id'])) {
            return $this->refuse(409, 'name taken');
        }

        try {
            $players->rename($player['id'], $name, $this->now());
        } catch (DatabaseException) {
            return $this->refuse(409, 'name taken'); // taken by another in the same moment
        }

        return null;
    }

    private function passwordFits(mixed $password): bool
    {
        $game = $this->game();

        // No control characters: bcrypt refuses a NUL (PHP 8.4+ throws), and nobody types the others
        return is_string($password)
            && preg_match('/[\x00-\x1F\x7F]/', $password) === 0
            && mb_strlen($password, 'UTF-8') >= $game->passwordMin
            && strlen($password) <= $game->passwordMax;
    }

    /** The email as stored (lower case), null for none, false for something that is not an email. */
    private function email(mixed $email): false|string|null
    {
        if (! is_string($email)) {
            return false;
        }
        $email = mb_strtolower(trim($email), 'UTF-8');
        if ($email === '') {
            return null;
        }

        return strlen($email) <= 254 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false ? $email : false;
    }
}
