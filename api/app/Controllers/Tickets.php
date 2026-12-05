<?php

namespace App\Controllers;

use App\Libraries\Signer;
use App\Models\PlayerModel;
use CodeIgniter\HTTP\ResponseInterface;

class Tickets extends BaseController
{
    /**
     * POST v1/tickets: proof for the ranked server of who is connecting. The browser only carries it; the server
     * checks the signature itself, with the shared secret. It carries the account's name, for the others in the
     * battle. '' when there is no secret: the player is then a guest.
     */
    public function create(): ResponseInterface
    {
        $game   = $this->game();
        $ticket = $game->secret === ''
            ? ''
            : Signer::ticket(
                $this->playerId(),
                $this->now() + $game->signedWindow,
                PlayerModel::account(model(PlayerModel::class)->find($this->playerId()))['name'] ?? '',
                $game->secret,
            );

        return $this->answer(['ticket' => $ticket], 201);
    }
}
