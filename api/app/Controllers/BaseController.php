<?php

namespace App\Controllers;

use App\Libraries\Identity;
use CodeIgniter\Controller;
use CodeIgniter\HTTP\ResponseInterface;
use CodeIgniter\I18n\Time;
use Config\Game;

/** What every call of the API shares: JSON in, JSON out, never cached. */
abstract class BaseController extends Controller
{
    protected function game(): Game
    {
        return config(Game::class);
    }

    /** The player the request is from (routes behind the `player` filter). */
    protected function playerId(): string
    {
        /** @var Identity $identity */
        $identity = service('identity');

        return (string) $identity->playerId;
    }

    protected function now(): int
    {
        return Time::now()->getTimestamp();
    }

    /**
     * The request's JSON object ([] when it is anything else).
     *
     * @return array<string, mixed>
     */
    protected function input(): array
    {
        $data = json_decode((string) $this->request->getBody(), true);

        return is_array($data) ? $data : [];
    }

    /** @param array<string, mixed> $data */
    protected function answer(array $data, int $status = 200): ResponseInterface
    {
        return $this->response->setStatusCode($status)->noCache()->setJSON($data);
    }

    protected function refuse(int $status, string $error): ResponseInterface
    {
        return $this->answer(['error' => $error], $status);
    }
}
