<?php

namespace App\Controllers;

use App\Enums\PlayerStatus;
use App\Filters\ThrottleFilter;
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
     * tried at a human pace: per address (the `throttle:signIns` filter) and, here, the wrong ones per name, from one
     * address (`nameTriesFrom`) and from all of them (`nameTries`, higher: so nobody locks the owner out alone).
     */
    public function create(): ResponseInterface
    {
        $players   = model(PlayerModel::class);
        $in        = $this->input();
        $name      = trim((string) ($in['name'] ?? ''));
        $game      = $this->game();
        $throttler = service('throttler');
        $tried     = 'name_' . md5(PlayerModel::nameKey($name));
        $paced     = $name === '' ? [] : [
            $tried                                                                      => $game->nameTries,
            $tried . '_' . md5(ThrottleFilter::paced(Identity::address($this->request))) => $game->nameTriesFrom,
        ];

        // Looked at (a cost of 0), not spent: only a wrong password uses a try up
        foreach ($paced as $key => $tries) {
            if (! $throttler->check($key, $tries, $game->nameTriesWindow, 0)) {
                return $this->refuse(429, 'too many');
            }
        }

        $account = $players->byName($name);

        if (! PlayerModel::passwordFits($account, (string) ($in['password'] ?? ''))) {
            foreach ($paced as $key => $tries) {
                $throttler->check($key, $tries, $game->nameTriesWindow);
            }

            return $this->refuse(403, 'wrong name or password');
        }
        if ($account['status'] === PlayerStatus::Banned->value) {
            return $this->refuse(403, 'banned');
        }

        $identity = $this->identity();
        // A banned guest's battles stay out of the account
        if ($identity->recognise($this->request) && ! $identity->banned && $identity->playerId !== $account['id']) {
            $caller = $players->find($identity->playerId);
            if (PlayerModel::account($caller) === null && ! $players->absorb($account['id'], $identity->playerId)) {
                // Signed in without them, the guest's battles would stay on a record nobody can reach any more
                return $this->refuse(503, 'not stored');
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
        if (PlayerModel::account($this->player()) === null) {
            return $this->refuse(409, 'guest');
        }
        model(SessionModel::class)->delete($this->identity()->sessionId);

        return $this->answer([]);
    }
}
