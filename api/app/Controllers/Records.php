<?php

namespace App\Controllers;

use App\Models\BattleModel;
use CodeIgniter\HTTP\ResponseInterface;

class Records extends BaseController
{
    /** GET v1/records: the player's totals on each vehicle. */
    public function index(): ResponseInterface
    {
        return $this->answer(['records' => model(BattleModel::class)->records($this->playerId())]);
    }
}
