<?php

namespace App\Controllers;

use App\Libraries\Identity;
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
        $name    = trim((string) ($in['name'] ?? ''));
        $email   = $this->email($in['email'] ?? '');

        if (PlayerModel::account($this->player()) !== null) {
            return $this->refuse(409, 'registered');
        }
        if (! $this->nameFits($name)) {
            return $this->refuse(422, 'bad name');
        }
        if (! $this->passwordFits($in['password'] ?? null)) {
            return $this->refuse(422, 'bad password');
        }
        if ($email === false) {
            return $this->refuse(422, 'bad email');
        }
        if ($players->byName($name) !== null) {
            return $this->refuse(409, 'name taken');
        }
        if ($email !== null && $players->emailTaken($email)) {
            return $this->refuse(409, 'email taken');
        }

        try {
            $players->register($this->playerId(), $name, $in['password'], $email, $this->now());
        } catch (DatabaseException) {
            // Taken by another in the same moment: the unique index refused it
            return $this->refuse(409, $players->byName($name) !== null ? 'name taken' : 'email taken');
        }

        return $this->answer(['account' => PlayerModel::account($this->player())], 201);
    }

    /**
     * PATCH v1/account `{current, password?, email?}`: a new password or email, with the password in use. A new
     * password signs the player out of every other browser.
     */
    public function update(): ResponseInterface
    {
        $players = model(PlayerModel::class);
        $player  = $this->player();
        $in      = $this->input();

        if (PlayerModel::account($player) === null) {
            return $this->refuse(409, 'guest');
        }
        if (! PlayerModel::passwordFits($player, (string) ($in['current'] ?? ''))) {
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
        // The new email, the new password and the other browsers signed out: all of it or nothing
        $db = db_connect();
        $db->transStart();
        if (array_key_exists('email', $in)) {
            $players->update($player['id'], ['email' => $email ?? null]);
        }
        if (array_key_exists('password', $in)) {
            $players->setPassword($player['id'], $in['password']);
            /** @var Identity $identity */
            $identity = service('identity');
            model(SessionModel::class)->dropOthers($player['id'], (int) $identity->sessionId);
        }
        $db->transComplete();

        return $this->answer(['account' => PlayerModel::account($this->player())]);
    }

    /** @return array<string, mixed>|null */
    private function player(): ?array
    {
        return model(PlayerModel::class)->find($this->playerId());
    }

    private function nameFits(string $name): bool
    {
        $game   = $this->game();
        $length = mb_strlen($name, 'UTF-8');

        // Compared in lower case: a few letters grow there («İ» is two), and the key must fit its column too
        $key = mb_strlen(PlayerModel::nameKey($name), 'UTF-8');

        return $length >= $game->nameMin && $key <= $game->nameMax && preg_match('/^[\p{L}\p{N}_-]+$/u', $name) === 1;
    }

    private function passwordFits(mixed $password): bool
    {
        $game = $this->game();

        return is_string($password)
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
