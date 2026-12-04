<?php

namespace App\Controllers;

use CodeIgniter\HTTP\ResponseInterface;

class Server extends BaseController
{
    /** GET v1/server: where the ranked server is ('' = there is none). The game asks, so the server may move. */
    public function show(): ResponseInterface
    {
        return $this->answer(['address' => $this->game()->server]);
    }
}
