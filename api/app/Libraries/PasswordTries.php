<?php

namespace App\Libraries;

use App\Filters\ThrottleFilter;
use App\Models\PlayerModel;
use CodeIgniter\HTTP\RequestInterface;
use Config\Game;

/**
 * The wrong passwords given for one account's name, wherever it is asked for: from one address
 * (`Game::$nameTriesFrom`) and from all of them (`Game::$nameTries`, higher: so nobody locks the owner out alone).
 */
class PasswordTries
{
    /** @var array<string, int> the throttler's key of each count, and the tries it allows */
    private array $paced = [];

    public function __construct(string $name, RequestInterface $request)
    {
        if ($name === '') {
            return;
        }
        $game = config(Game::class);
        $key  = 'name_' . md5(PlayerModel::nameKey($name));

        $this->paced = [
            $key                                                                  => $game->nameTries,
            $key . '_' . md5(ThrottleFilter::paced(Identity::address($request))) => $game->nameTriesFrom,
        ];
    }

    /** No tries are left for now. Looked at (a cost of 0), not spent: only a wrong password uses a try up. */
    public function spent(): bool
    {
        foreach ($this->paced as $key => $tries) {
            if (! service('throttler')->check($key, $tries, config(Game::class)->nameTriesWindow, 0)) {
                return true;
            }
        }

        return false;
    }

    /** A wrong password was given: one try is used up. */
    public function wrong(): void
    {
        foreach ($this->paced as $key => $tries) {
            service('throttler')->check($key, $tries, config(Game::class)->nameTriesWindow);
        }
    }
}
