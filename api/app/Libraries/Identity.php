<?php

namespace App\Libraries;

use App\Enums\PlayerStatus;
use App\Models\PlayerModel;
use App\Models\SessionModel;
use CodeIgniter\HTTP\RequestInterface;
use CodeIgniter\I18n\Time;
use Config\Game;

/**
 * Who the request is from, once a filter has checked it: a player (a guest or a registered one, the same record
 * either way) in one of their browsers.
 */
class Identity
{
    /** The player's id; null while nobody is recognised. */
    public ?string $playerId = null;

    /** The browser's session (its token) the request came with. */
    public ?int $sessionId = null;

    /** The player is known and may not use the API (`PlayerStatus::Banned`). */
    public bool $banned = false;

    /**
     * Recognise the caller by `Authorization: Bearer <player>.<token>`. False when the header names nobody known.
     * Where the player was seen from is written down on the way (`seen`).
     */
    public function recognise(RequestInterface $request): bool
    {
        $header  = $request->getHeaderLine('Authorization');
        $parts   = str_starts_with($header, 'Bearer ') ? explode('.', substr($header, 7)) : [];
        $session = count($parts) === 2 ? model(SessionModel::class)->opens($parts[0], $parts[1]) : null;

        if ($session === null) {
            return false;
        }
        $this->playerId  = $session['player_id'];
        $this->sessionId = (int) $session['id'];
        $this->banned    = $session['status'] === PlayerStatus::Banned->value;
        $this->seen($session, $request);

        return true;
    }

    /**
     * The address a request comes from. Behind the proxies of `game.proxies` it is the last address in
     * `X-Forwarded-For` that is not one of them: the one a proxy of ours saw itself. What stands before it in the
     * header is the caller's own word, and anyone could write another address there for every call.
     */
    public static function address(RequestInterface $request): string
    {
        $proxies = array_filter(array_map('trim', explode(',', config(Game::class)->proxies)));
        $from    = (string) $request->getServer('REMOTE_ADDR');
        $hops    = in_array($from, $proxies, true) ? explode(',', $request->getHeaderLine('X-Forwarded-For')) : [];

        while ($hops !== []) {
            $hop = trim((string) array_pop($hops));
            if (filter_var($hop, FILTER_VALIDATE_IP) === false) {
                break;
            }
            $from = $hop;
            if (! in_array($hop, $proxies, true)) {
                break;
            }
        }

        return filter_var($from, FILTER_VALIDATE_IP) === false ? '0.0.0.0' : $from;
    }

    /**
     * Where a request comes from, as it is kept beside a player and a session: its address, and its browser's own
     * name (cut to what the column holds, nothing but plain characters).
     *
     * @return array{ip: string, user_agent: string|null}
     */
    public static function trace(RequestInterface $request): array
    {
        $agent = preg_replace('/[^\x20-\x7E]/', '', $request->getHeaderLine('User-Agent')) ?? '';

        return ['ip' => self::address($request), 'user_agent' => $agent === '' ? null : substr($agent, 0, 255)];
    }

    /**
     * Write down where the player and this session of theirs are seen from, and when: on a change of address or
     * browser, and otherwise no more often than `Game::$seenEvery`, so an ordinary call writes nothing.
     *
     * @param array<string, mixed> $session the session as `SessionModel::opens` reads it
     */
    private function seen(array $session, RequestInterface $request): void
    {
        $now  = Time::now()->getTimestamp();
        $from = self::trace($request);

        if (
            $session['ip'] === $from['ip']
            && $session['user_agent'] === $from['user_agent']
            && $now - (int) $session['seen_at'] < config(Game::class)->seenEvery
        ) {
            return;
        }
        $from['seen_at'] = $now;
        model(SessionModel::class)->update($this->sessionId, $from);
        model(PlayerModel::class)->update($this->playerId, $from);
    }
}
