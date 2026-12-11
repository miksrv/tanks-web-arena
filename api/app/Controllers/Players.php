<?php

namespace App\Controllers;

use App\Libraries\Identity;
use App\Models\BattleModel;
use App\Models\PlayerModel;
use CodeIgniter\HTTP\ResponseInterface;

class Players extends BaseController
{
    /**
     * POST v1/players: a new anonymous player. The browser keeps the id and the token; only the token's hash is
     * stored here, with where the browser is.
     */
    public function create(): ResponseInterface
    {
        return $this->answer(model(PlayerModel::class)->enroll($this->now(), Identity::trace($this->request)), 201);
    }

    /**
     * GET v1/players/<name> (anyone): a registered player's page, by the name they sign in with: `{player, records}`
     * (`player`: the names and since when; `records`: the totals on each vehicle). `no player` (404) for a name
     * nobody has, a guest or a banned player.
     */
    public function show(string $name): ResponseInterface
    {
        $player = model(PlayerModel::class)->byName($name); // the router has decoded it
        $card   = PlayerModel::card($player);

        if ($card === null) {
            return $this->refuse(404, 'no player');
        }

        return $this->answer(['player' => $card, 'records' => model(BattleModel::class)->records($player['id'])]);
    }
}
