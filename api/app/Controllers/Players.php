<?php

namespace App\Controllers;

use App\Models\PlayerModel;
use CodeIgniter\HTTP\ResponseInterface;

class Players extends BaseController
{
    /**
     * POST v1/players: a new anonymous player. The browser keeps the id and the token; only the token's hash is
     * stored here.
     */
    public function create(): ResponseInterface
    {
        return $this->answer(model(PlayerModel::class)->enroll($this->now()), 201);
    }
}
