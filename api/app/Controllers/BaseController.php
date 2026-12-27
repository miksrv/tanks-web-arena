<?php

namespace App\Controllers;

use App\Libraries\Identity;
use App\Models\PlayerModel;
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

    /** Who the request is from, as the `player` filter (or `Identity::recognise`) found it. */
    protected function identity(): Identity
    {
        /** @var Identity */
        return service('identity');
    }

    /** The player the request is from (routes behind the `player` filter). */
    protected function playerId(): string
    {
        return (string) $this->identity()->playerId;
    }

    /**
     * The row of the player the request is from.
     *
     * @return array<string, mixed>|null
     */
    protected function player(): ?array
    {
        return model(PlayerModel::class)->find($this->playerId());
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

    /**
     * The text field `$key` of the request's object, trimmed on demand by the caller; '' when it is missing or not a
     * text (a list or an object there is a bad request, not a fault of ours).
     *
     * @param array<string, mixed> $in
     */
    protected function text(array $in, string $key): string
    {
        return is_string($in[$key] ?? null) ? $in[$key] : '';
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
