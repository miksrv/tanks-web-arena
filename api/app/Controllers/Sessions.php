<?php

namespace App\Controllers;

use App\Enums\PlayerStatus;
use App\Libraries\Identity;
use App\Models\PlayerModel;
use App\Models\SessionModel;
use CodeIgniter\HTTP\ResponseInterface;

/** Signing in to an account in a browser, and out of it. */
class Sessions extends BaseController
{
    /**
     * POST v1/sessions `{name, password}`: `{id, token, account}` for the browser to keep in place of what it had.
     * Sent as the browser's guest (its `Authorization`), the guest's battles become the account's. Passwords are
     * tried at a human pace: per address (the `throttle:signIns` filter) and, here, per name from any address.
     */
    public function create(): ResponseInterface
    {
        $players = model(PlayerModel::class);
        $in      = $this->input();
        $name    = trim((string) ($in['name'] ?? ''));
        $game    = $this->game();
        $tried   = 'name_' . md5(PlayerModel::nameKey($name));

        if ($name !== '' && ! service('throttler')->check($tried, $game->nameTries, $game->nameTriesWindow)) {
            return $this->refuse(429, 'too many');
        }

        $account = $players->byName($name);

        if (! PlayerModel::passwordFits($account, (string) ($in['password'] ?? ''))) {
            return $this->refuse(403, 'wrong name or password');
        }
        if ($account['status'] === PlayerStatus::Banned->value) {
            return $this->refuse(403, 'banned');
        }

        /** @var Identity $identity */
        $identity = service('identity');
        // A banned guest's battles stay out of the account
        if ($identity->recognise($this->request) && ! $identity->banned && $identity->playerId !== $account['id']) {
            $caller = $players->find($identity->playerId);
            if (PlayerModel::account($caller) === null) {
                $players->absorb($account['id'], $identity->playerId);
            }
        }

        return $this->answer([
            'id'      => $account['id'],
            'token'   => model(SessionModel::class)->issue($account['id'], $this->now(), Identity::trace($this->request)),
            'account' => PlayerModel::account($account),
        ], 201);
    }

    /** DELETE v1/sessions: this browser signs out; it will play as a new guest. */
    public function delete(): ResponseInterface
    {
        /** @var Identity $identity */
        $identity = service('identity');

        if (PlayerModel::account(model(PlayerModel::class)->find($this->playerId())) === null) {
            return $this->refuse(409, 'guest');
        }
        model(SessionModel::class)->delete($identity->sessionId);

        return $this->answer([]);
    }
}
