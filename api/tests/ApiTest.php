<?php

namespace Tests;

use App\Enums\BattleMode;
use App\Enums\BattleOutcome;
use App\Libraries\Identity;
use App\Libraries\Signer;
use CodeIgniter\I18n\Time;
use CodeIgniter\Test\CIUnitTestCase;
use CodeIgniter\Test\DatabaseTestTrait;
use CodeIgniter\Test\FeatureTestTrait;
use CodeIgniter\Test\Mock\MockCache;
use CodeIgniter\Test\TestResponse;
use Config\Game;
use Config\Services;

/**
 * The API end to end, on an SQLite database in memory: what a browser and the ranked server may and may not do.
 *
 * @internal
 */
final class ApiTest extends CIUnitTestCase
{
    use DatabaseTestTrait;
    use FeatureTestTrait;

    private const SECRET = 'shared-secret';
    private const START  = '2026-12-03 12:00:00';

    protected $migrate   = true;
    protected $refresh   = true;
    protected $namespace = 'App';

    protected function setUp(): void
    {
        parent::setUp();

        $game         = config(Game::class);
        $game->secret = self::SECRET;
        $game->server = 'server.example:3100';
        // The pace limits keep their counts in the cache: a fresh one for every test, not the real one
        Services::injectMock('cache', new MockCache());
        Services::resetSingle('throttler');
        Time::setTestNow(self::START);
    }

    protected function tearDown(): void
    {
        Time::setTestNow();
        parent::tearDown();
    }

    private function later(int $seconds): void
    {
        Time::setTestNow(Time::parse(self::START)->addSeconds($seconds));
    }

    /** @return array<string, mixed> */
    private function json(TestResponse $response): array
    {
        return json_decode($response->getJSON(), true);
    }

    /** @return array{id: string, token: string} */
    private function signUp(): array
    {
        $response = $this->post('v1/players');
        $response->assertStatus(201);

        return $this->json($response);
    }

    /** @param array{id: string, token: string} $player */
    private function as(array $player): static
    {
        return $this->withHeaders(['Authorization' => "Bearer {$player['id']}.{$player['token']}"]);
    }

    /** @param array<string, mixed> $body */
    private function signed(string $path, array $body, string $secret = self::SECRET): TestResponse
    {
        $json = json_encode($body);

        return $this->withHeaders(['X-Signature' => Signer::sign($json, $secret), 'Content-Type' => 'application/json'])
            ->withBody($json)
            ->post($path);
    }

    /** @return array<string, mixed> */
    private function facts(array $over = []): array
    {
        return $over + [
            'result' => 1, 'outcome' => 'destroyed', 'kills' => 3, 'damage' => 1500, 'taken' => 200,
            'assist' => 100, 'blocked' => 50, 'spots' => 2, 'shots' => 10, 'hits' => 8, 'pens' => 6, 'score' => 2100,
            'support' => 150, 'medals' => ['Воин'],
        ];
    }

    public function testNamesTheRankedServer(): void
    {
        $this->assertSame('server.example:3100', $this->json($this->get('v1/server'))['address']);
    }

    public function testAStrangerIsRefused(): void
    {
        $this->get('v1/records')->assertStatus(401);
        $this->withHeaders(['Authorization' => 'Bearer nobody.nothing'])->get('v1/records')->assertStatus(401);

        $player = $this->signUp();
        $this->as(['token' => 'wrong'] + $player)->get('v1/records')->assertStatus(401);
        $this->assertSame([], $this->json($this->as($player)->get('v1/records'))['records']);
    }

    public function testALocalBattleIsOpenedThenReported(): void
    {
        $player = $this->signUp();
        $opened = $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 't34_85', 'mode' => 'standard']);
        $opened->assertStatus(201);
        $battle = $this->json($opened)['battle'];

        $this->later(120);
        $reported = $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts());
        $reported->assertStatus(200);

        $record = $this->json($reported)['records']['t34_85'];
        $this->assertSame(1, $record['battles']);
        $this->assertSame(1, $record['wins']);
        $this->assertSame(1500, $record['damage']);
        $this->assertSame(2100, $record['score']);
        $this->assertSame(150, $record['support']);
        $this->assertSame(2100, $record['bestScore']);
        $this->assertSame(['warrior' => 1], $record['medals']);
        $this->seeInDatabase('battles', ['battle_id' => $battle, 'source' => 'local', 'kills' => 3]);

        // Once: the battle is no longer open
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(409);
    }

    public function testABattleTooShortToBeOneIsDropped(): void
    {
        $player = $this->signUp();
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];

        $this->later(5);
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(422);
        $this->dontSeeInDatabase('battles', ['battle_id' => $battle]);
    }

    public function testLeavingABattleAtOnceIsStillALoss(): void
    {
        $player = $this->signUp();
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];

        $this->later(5);
        $this->as($player)->withBodyFormat('json')
            ->put("v1/battles/{$battle}", $this->facts(['result' => 1, 'outcome' => 'left']))->assertStatus(200);
        $this->seeInDatabase('battles', ['battle_id' => $battle, 'result' => -1, 'outcome' => 'left']);
    }

    public function testEveryNumberOfALocalBattleIsCapped(): void
    {
        $player = $this->signUp();
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];

        $this->later(30);
        $claim  = $this->facts([
            'damage' => 999999, 'kills' => 999, 'shots' => 5, 'hits' => 50, 'pens' => 50, 'score' => 99999, 'support' => 99999,
        ]);
        $record = $this->json($this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $claim))['records']['tiger'];

        // 30 s of battle: 500 + 30 × 100
        $this->assertSame(3500, $record['damage']);
        $this->assertSame(40, $record['kills']);
        $this->assertSame(5, $record['hits']);
        $this->assertSame(5, $record['pens']);
        // 30 s: 2000 + 30 × 50 of support; the score no more than its parts (damage, assist, 10 a shot, 100 a kill,
        // support) with a victory's fifth over them
        $this->assertSame(3500, $record['support']);
        $this->assertSame((int) ceil((3500 + 100 + 50 + 4000 + 3500 + 2) * 1.2), $record['score']);
    }

    public function testABattleLeftOpenIsALoss(): void
    {
        $player = $this->signUp();
        $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']);

        $this->later(60);
        $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']);

        $record = $this->json($this->as($player)->get('v1/records'))['records']['tiger'];
        $this->assertSame(1, $record['battles']);
        $this->assertSame(0, $record['wins']);
    }

    public function testTheRankedServersResultIsTakenOnceAndOnlySigned(): void
    {
        $player = $this->signUp();
        $result = [
            'at' => Time::now()->getTimestamp(), 'battle' => 'b-1', 'mode' => 'frontline', 'started' => Time::now()->getTimestamp() - 300,
            // The player's row, one for a player nobody knows, and two that are no rows at all
            'rows' => [$this->facts(['player' => $player['id'], 'vehicle' => 'is2']), $this->facts(['player' => 'nobody', 'vehicle' => 'is2']), 'junk', 7],
        ];

        $this->signed('v1/results', $result, 'another-secret')->assertStatus(403);
        $this->post('v1/results', $result)->assertStatus(403);

        $this->assertSame(1, $this->json($this->signed('v1/results', $result))['stored']);
        $this->assertSame(0, $this->json($this->signed('v1/results', $result))['stored']);
        $this->seeInDatabase('battles', [
            'battle_id' => 'b-1', 'source' => 'server', 'player_id' => $player['id'], 'score' => 2100, 'support' => 150,
        ]);

        // A body changed after it was signed is not the server's
        $forged = json_encode(['battle' => 'b-2', 'rows' => [$this->facts(['player' => $player['id'], 'vehicle' => 'is2', 'score' => 99999])]] + $result);
        $this->withHeaders(['X-Signature' => Signer::sign(json_encode(['battle' => 'b-2'] + $result), self::SECRET), 'Content-Type' => 'application/json'])
            ->withBody($forged)->post('v1/results')->assertStatus(403);
        $this->dontSeeInDatabase('battles', ['battle_id' => 'b-2']);

        // A captured request is of no use later
        $this->later(600);
        $this->signed('v1/results', $result)->assertStatus(403);
    }

    public function testATicketNamesThePlayerToTheRankedServer(): void
    {
        $player  = $this->signUp();
        $ticket  = $this->json($this->as($player)->post('v1/tickets'))['ticket'];
        $parts   = explode('.', $ticket);
        $expires = Time::now()->getTimestamp() + config(Game::class)->signedWindow;

        // A guest's carries no name
        $this->assertSame([$player['id'], (string) $expires, ''], array_slice($parts, 0, 3));
        // No battles yet: no experience
        $this->assertSame('0', $parts[3]);
        $this->assertTrue(Signer::valid("{$parts[0]}.{$parts[1]}.{$parts[2]}.{$parts[3]}", $parts[4], self::SECRET));

        // An account's carries its name, for the others in the battle
        $this->register($player)->assertStatus(201);
        $parts = explode('.', $this->json($this->as($player)->post('v1/tickets'))['ticket']);
        $this->assertSame('Ivan_1943', $parts[2]);
        $this->assertTrue(Signer::valid("{$parts[0]}.{$parts[1]}.{$parts[2]}.{$parts[3]}", $parts[4], self::SECRET));
    }

    public function testATicketCarriesTheScoreOfFinishedBattles(): void
    {
        $player = $this->signUp();
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];

        // A battle still open brings nothing
        $this->assertSame('0', explode('.', $this->json($this->as($player)->post('v1/tickets'))['ticket'])[3]);

        $this->later(300);
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertOK();
        $this->assertSame('2100', explode('.', $this->json($this->as($player)->post('v1/tickets'))['ticket'])[3]);
    }
    private function register(array $player, string $name = 'Ivan_1943', string $password = 'secret-7'): TestResponse
    {
        return $this->as($player)->withBodyFormat('json')->post('v1/account', ['name' => $name, 'password' => $password]);
    }

    /** Seconds past the start the last battle of `playBattle` ended at. */
    private int $clock = 0;

    private function playBattle(array $player, string $vehicle = 'tiger'): void
    {
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => $vehicle]))['battle'];
        $this->clock += 120;
        $this->later($this->clock);
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(200);
    }

    private function signIn(string $name, string $password, ?array $guest = null): TestResponse
    {
        $request = $guest === null ? $this : $this->as($guest);

        return $request->withBodyFormat('json')->post('v1/sessions', ['name' => $name, 'password' => $password]);
    }

    public function testAGuestRegistersAndKeepsTheirBattles(): void
    {
        $player = $this->signUp();
        $this->assertNull($this->json($this->as($player)->get('v1/account'))['account']);
        $this->playBattle($player);

        $made = $this->register($player);
        $made->assertStatus(201);
        $this->assertSame('Ivan_1943', $this->json($made)['account']['name']);

        // The same player: the same token, the same battles
        $this->assertSame(1, $this->json($this->as($player)->get('v1/records'))['records']['tiger']['battles']);
        $this->register($player, 'Another')->assertStatus(409);
    }

    public function testANameIsCheckedAndTakenOnce(): void
    {
        $first  = $this->signUp();
        $second = $this->signUp();
        $this->register($first, 'ab')->assertStatus(422);
        $this->register($first, 'two words')->assertStatus(422);
        $this->register($first, 'Fine', '12345')->assertStatus(422);
        $this->as($first)->withBodyFormat('json')
            ->post('v1/account', ['name' => 'Fine', 'password' => 'secret-7', 'email' => 'nope'])->assertStatus(422);
        $this->register($first, 'Танкист')->assertStatus(201);

        // Case does not make another name
        $this->register($second, 'ТАНКИСТ')->assertStatus(409);
    }

    public function testReservedNamesAreRefusedHoweverTheyAreDressed(): void
    {
        $player = $this->signUp();
        foreach (['admin', 'Adm1n_Ivan', 'xX-ADMIN-Xx', 'Модератор', 'Админ', 'Аdmin', 'mod', 'Support_1', 'SteelFront'] as $name) {
            $this->assertSame('reserved name', $this->json($this->register($player, $name))['error'], $name);
        }
        // (the sign-ups tried so far are forgotten first)
        Services::injectMock('cache', new MockCache());
        Services::resetSingle('throttler');
        // A letter of another alphabet, or one with a mark over it, would pass for a plain one: no such names
        foreach (['Αdmin', 'Ádmin', 'Ａｄｍｉｎ', 'Suppört'] as $name) {
            $this->assertSame('bad name', $this->json($this->register($player, $name))['error'], $name);
        }
        // A whole-name word is refused only as the whole name (the sign-ins tried so far are forgotten first)
        Services::injectMock('cache', new MockCache());
        Services::resetSingle('throttler');
        $this->register($player, 'Modest')->assertStatus(201);
        $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Gamemaster'])->assertStatus(422);
    }

    public function testTheNameInTheGameChangesOnlyOnceAMonth(): void
    {
        $player = $this->signUp();
        $this->register($player)->assertStatus(201);
        $account = $this->json($this->as($player)->get('v1/account'))['account'];
        $this->assertSame(['Ivan_1943', 'Ivan_1943', 0], [$account['name'], $account['displayName'], $account['renameAt']]);

        // No password needed; the first change at once
        $renamed = $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Tiger_Ace']);
        $renamed->assertStatus(200);
        $this->assertSame('Tiger_Ace', $this->json($renamed)['account']['displayName']);
        $this->assertSame('Ivan_1943', $this->json($renamed)['account']['name']);
        // The others in a battle see it
        $this->assertSame('Tiger_Ace', explode('.', $this->json($this->as($player)->post('v1/tickets'))['ticket'])[2]);
        // Still signed in to by the old one
        $this->signIn('Ivan_1943', 'secret-7')->assertStatus(201);

        $month = config(Game::class)->displayNameEvery;
        $again = $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Panzer_Ace']);
        $again->assertStatus(429);
        $this->assertSame(Time::now()->getTimestamp() + $month, $this->json($again)['renameAt']);
        // The same name again is nothing to refuse
        $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Tiger_Ace'])->assertStatus(200);

        $this->later($month);
        $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Panzer_Ace'])->assertStatus(200);
    }

    public function testOneSaveChangesTheNameAndTheEmailOrNothing(): void
    {
        $player = $this->signUp();
        $this->register($player)->assertStatus(201);

        // A wrong password refuses all of it: the name stays
        $this->as($player)->withBodyFormat('json')
            ->patch('v1/account', ['displayName' => 'Tiger_Ace', 'email' => 'ivan@example.com', 'current' => 'nope'])
            ->assertStatus(403);
        $this->assertSame('Ivan_1943', $this->json($this->as($player)->get('v1/account'))['account']['displayName']);

        $both = $this->as($player)->withBodyFormat('json')
            ->patch('v1/account', ['displayName' => 'Tiger_Ace', 'email' => 'ivan@example.com', 'current' => 'secret-7']);
        $both->assertStatus(200);
        $this->assertSame(['Tiger_Ace', 'ivan@example.com'], [$this->json($both)['account']['displayName'], $this->json($both)['account']['email']]);
    }

    public function testANameIsOnePlayersWhicheverOfTheTwoItIs(): void
    {
        $first  = $this->signUp();
        $second = $this->signUp();
        $this->register($first)->assertStatus(201);
        $this->as($first)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Tiger_Ace'])->assertStatus(200);

        // Another's sign-in name or name in the game, in any case, is taken either way
        $this->register($second, 'tiger_ace')->assertStatus(409);
        $this->register($second, 'Pavel')->assertStatus(201);
        $this->as($second)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'IVAN_1943'])->assertStatus(409);
        $this->as($second)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'TIGER_ACE'])->assertStatus(409);
        // One's own sign-in name may be one's name in the game again
        $this->as($first)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'ivan_1943'])->assertStatus(429);
    }

    public function testAPlayersPageIsOpenToAnyone(): void
    {
        $player = $this->signUp();
        $this->playBattle($player);
        $this->register($player, 'Танкист')->assertStatus(201);

        // Anyone, by the sign-in name in any case
        $page = $this->json($this->get('v1/players/' . rawurlencode('танкист')));
        $this->assertSame(['name' => 'Танкист', 'displayName' => 'Танкист', 'registeredAt' => Time::now()->getTimestamp()], $page['player']);
        $this->assertSame(1, $page['records']['tiger']['battles']);
        $this->assertArrayNotHasKey('email', $page['player']);

        // Nobody, a guest (by their id) and a banned player have no page
        $this->get('v1/players/nobody')->assertStatus(404);
        $guest = $this->signUp();
        $this->get('v1/players/' . $guest['id'])->assertStatus(404);
        db_connect()->table('players')->where('id', $player['id'])->update(['status' => 'banned']);
        $this->get('v1/players/' . rawurlencode('Танкист'))->assertStatus(404);
    }

    public function testSigningInElsewhereBringsTheGuestsBattlesAlong(): void
    {
        $home = $this->signUp();
        $this->playBattle($home, 'tiger');
        $this->register($home);

        $away = $this->signUp();
        $this->playBattle($away, 't34_85');

        $this->signIn('Ivan_1943', 'wrong', $away)->assertStatus(403);
        $this->signIn('nobody', 'secret-7', $away)->assertStatus(403);

        $signedIn = $this->signIn('ivan_1943', 'secret-7', $away);
        $signedIn->assertStatus(201);
        $session = $this->json($signedIn);
        $this->assertSame($home['id'], $session['id']);
        $this->assertSame('Ivan_1943', $session['account']['name']);

        // Both browsers are the account now; the guest is gone
        $records = $this->json($this->as($session)->get('v1/records'))['records'];
        $this->assertSame(1, $records['tiger']['battles']);
        $this->assertSame(1, $records['t34_85']['battles']);
        $this->as($home)->get('v1/records')->assertStatus(200);
        $this->as($away)->get('v1/records')->assertStatus(401);
        $this->dontSeeInDatabase('players', ['id' => $away['id']]);
    }

    public function testSigningOutForgetsOnlyThisBrowser(): void
    {
        $home = $this->signUp();
        $this->as($home)->delete('v1/sessions')->assertStatus(409);
        $this->register($home);
        $away = $this->json($this->signIn('Ivan_1943', 'secret-7'));

        $this->as($away)->delete('v1/sessions')->assertStatus(200);
        $this->as($away)->get('v1/records')->assertStatus(401);
        $this->as($home)->get('v1/records')->assertStatus(200);
    }

    public function testANewPasswordSignsOutEveryOtherBrowser(): void
    {
        $home = $this->signUp();
        $this->register($home);
        $away = $this->json($this->signIn('Ivan_1943', 'secret-7'));

        $change = fn (array $body) => $this->as($home)->withBodyFormat('json')->patch('v1/account', $body);
        $change(['current' => 'wrong', 'password' => 'another-7'])->assertStatus(403);
        $change(['current' => 'secret-7', 'password' => '123'])->assertStatus(422);
        $change(['current' => 'secret-7', 'password' => 'another-7', 'email' => 'Ivan@Example.com'])->assertStatus(200);

        $this->seeInDatabase('players', ['id' => $home['id'], 'email' => 'ivan@example.com']);
        $this->as($away)->get('v1/records')->assertStatus(401);
        $this->as($home)->get('v1/records')->assertStatus(200);
        $this->signIn('Ivan_1943', 'secret-7')->assertStatus(403);
        $this->signIn('Ivan_1943', 'another-7')->assertStatus(201);
    }

    public function testAnEmailIsTakenOnceAndCanBeDropped(): void
    {
        $first  = $this->signUp();
        $second = $this->signUp();
        $this->as($first)->withBodyFormat('json')
            ->post('v1/account', ['name' => 'First', 'password' => 'secret-7', 'email' => 'tank@example.com'])->assertStatus(201);
        $this->as($second)->withBodyFormat('json')
            ->post('v1/account', ['name' => 'Second', 'password' => 'secret-7', 'email' => 'Tank@Example.com'])->assertStatus(409);
        $this->register($second, 'Second')->assertStatus(201);

        $change = fn (array $player, array $body) => $this->as($player)->withBodyFormat('json')->patch('v1/account', $body);
        $change($second, ['current' => 'secret-7', 'email' => 'tank@example.com'])->assertStatus(409);
        // An empty email drops it: the address is free again
        $change($first, ['current' => 'secret-7', 'email' => ''])->assertStatus(200);
        $this->seeInDatabase('players', ['id' => $first['id'], 'email' => null]);
        $change($second, ['current' => 'secret-7', 'email' => 'tank@example.com'])->assertStatus(200);
    }

    public function testPasswordsAreTriedAtAHumanPace(): void
    {
        config(Game::class)->signIns = 2;
        $this->signIn('nobody', 'secret-7')->assertStatus(403);
        $this->signIn('nobody', 'secret-7')->assertStatus(403);
        $this->signIn('nobody', 'secret-7')->assertStatus(429);
    }

    /**
     * A battle fought offline as the browser reports it: began `$began` s and ended `$ended` s before the report.
     *
     * @return array<string, mixed>
     */
    private function offlineBattle(string $id, int $began, int $ended, array $over = []): array
    {
        return $this->facts($over + ['id' => $id, 'vehicle' => 't34_85', 'mode' => 'standard', 'startedAgo' => $began, 'endedAgo' => $ended]);
    }

    /** @param list<mixed> $battles */
    private function reportOffline(array $player, array $battles): TestResponse
    {
        return $this->as($player)->withBodyFormat('json')->post('v1/battles/offline', ['battles' => $battles]);
    }

    public function testBattlesFoughtOfflineAreKeptWhenTheyFitTheTimeThatPassed(): void
    {
        $player = $this->signUp();
        $this->later(3600);

        $answer = $this->reportOffline($player, [
            $this->offlineBattle('a1', 3000, 2700),
            $this->offlineBattle('a2', 2000, 1600, ['result' => -1]),
        ]);
        $answer->assertStatus(200);
        $this->assertSame(2, $this->json($answer)['kept']);
        $record = $this->json($answer)['records']['t34_85'];
        $this->assertSame(2, $record['battles']);
        $this->assertSame(1, $record['wins']);

        $now = Time::now()->getTimestamp();
        $this->seeInDatabase('battles', ['battle_id' => 'a1', 'source' => 'offline', 'started_at' => $now - 3000, 'ended_at' => $now - 2700]);
    }

    public function testOfflineBattlesCannotClaimTimeBeforeThePlayerOrTwice(): void
    {
        $player = $this->signUp();
        $this->later(600);

        // One began before the player was made
        $answer = $this->reportOffline($player, [$this->offlineBattle('b1', 900, 700), $this->offlineBattle('b2', 500, 300)]);
        $this->assertSame(1, $this->json($answer)['kept']);
        $this->dontSeeInDatabase('battles', ['battle_id' => 'b1']);

        // Up to the last report the time is claimed: nothing in it again, only in what has passed since
        $this->later(700);
        $answer = $this->reportOffline($player, [$this->offlineBattle('b3', 300, 200), $this->offlineBattle('b4', 90, 30)]);
        $this->assertSame(1, $this->json($answer)['kept']);
        $this->seeInDatabase('battles', ['battle_id' => 'b4']);
        // A report claims all the time up to it, the battles it keeps or not: one sent at once finds none left
        $this->assertSame(0, $this->json($this->reportOffline($player, [$this->offlineBattle('b5', 20, 0)]))['kept']);
    }

    public function testOfflineBattlesCannotShareTime(): void
    {
        $player = $this->signUp();
        $this->later(3600);

        // Three at once: only the first fits
        $answer = $this->reportOffline($player, [
            $this->offlineBattle('c1', 1000, 700),
            $this->offlineBattle('c2', 900, 600),
            $this->offlineBattle('c3', 800, 500),
            $this->offlineBattle('c4', 700, 400),
        ]);
        $this->assertSame(2, $this->json($answer)['kept']);
        $this->seeInDatabase('battles', ['battle_id' => 'c4']);
        $this->dontSeeInDatabase('battles', ['battle_id' => 'c2']);

        // Nor with a battle fought online
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];
        $this->later(3900);
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(200);
        $this->assertSame(0, $this->json($this->reportOffline($player, [$this->offlineBattle('c5', 250, 100)]))['kept']);
    }

    public function testAnOfflineBattleMustBeABattle(): void
    {
        $player = $this->signUp();
        $this->later(7200);

        $answer = $this->reportOffline($player, [
            $this->offlineBattle('d1', 6000, 5990), // too short
            $this->offlineBattle('d2', 5000, 4990, ['outcome' => 'left']), // too short, even left
            $this->offlineBattle('d3', 4000, 4100), // ends before it begins
            $this->offlineBattle('d4', 100, -10), // ends in the future
            $this->offlineBattle('', 3000, 2900), // no id
            $this->offlineBattle('d6', 2800, 2700, ['vehicle' => '']), // no vehicle
            ['startedAgo' => '2600', 'endedAgo' => 2500, 'id' => 'd7', 'vehicle' => 'tiger'], // not a number
            'junk',
        ]);
        $this->assertSame(0, $this->json($answer)['kept']);

        $this->reportOffline($player, ['not' => 'a list'])->assertStatus(400);
        $this->as($player)->withBodyFormat('json')->post('v1/battles/offline', ['battles' => 'many'])->assertStatus(400);
        $many = array_map(fn (int $i) => $this->offlineBattle("e{$i}", 100, 50), range(1, 21));
        $this->reportOffline($player, $many)->assertStatus(400);
    }

    public function testAnOfflineBattleIsCappedByTheTimeItClaims(): void
    {
        $player = $this->signUp();
        $this->later(3600);

        $claim  = $this->offlineBattle('f1', 1030, 1000, ['damage' => 999999, 'support' => 99999, 'score' => 99999]);
        $record = $this->json($this->reportOffline($player, [$claim]))['records']['t34_85'];
        // 30 s of battle: 500 + 30 × 100 of damage, 2000 + 30 × 50 of support
        $this->assertSame(3500, $record['damage']);
        $this->assertSame(3500, $record['support']);
    }

    public function testOfflineBattlesAreOnlyFromTheLastWeek(): void
    {
        $player = $this->signUp();
        $this->later(10 * 24 * 3600);

        $answer = $this->reportOffline($player, [
            $this->offlineBattle('g1', 8 * 24 * 3600, 8 * 24 * 3600 - 300),
            $this->offlineBattle('g2', 6 * 24 * 3600, 6 * 24 * 3600 - 300),
        ]);
        $this->assertSame(1, $this->json($answer)['kept']);
        $this->seeInDatabase('battles', ['battle_id' => 'g2']);
    }

    public function testABattleOpenedOnlineIsReportedOfflineFromWhenItWasOpened(): void
    {
        $player = $this->signUp();
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];
        $opened = Time::now()->getTimestamp();

        // The network went at once; the battle ended 5 minutes later, and another was fought offline after it
        $this->later(1800);
        $answer = $this->reportOffline($player, [
            $this->facts(['battle' => $battle, 'endedAgo' => 1500, 'startedAgo' => 99999]),
            $this->offlineBattle('h1', 1400, 1000),
        ]);
        $this->assertSame(2, $this->json($answer)['kept']);
        $this->seeInDatabase('battles', ['battle_id' => $battle, 'source' => 'local', 'started_at' => $opened, 'ended_at' => $opened + 300]);

        // Once
        $this->later(3600);
        $this->assertSame(0, $this->json($this->reportOffline($player, [$this->facts(['battle' => $battle, 'endedAgo' => 10])]))['kept']);
    }

    public function testAnOfflineReportSentAgainKeepsNothingTwice(): void
    {
        $player = $this->signUp();
        $this->later(3600);
        $battles = [$this->offlineBattle('k1', 1000, 700)];

        $this->assertSame(1, $this->json($this->reportOffline($player, $battles))['kept']);
        // Its answer was lost: the browser sends it again
        $this->later(3610);
        $this->assertSame(0, $this->json($this->reportOffline($player, [$this->offlineBattle('k1', 1010, 710)]))['kept']);
        $this->assertSame(1, $this->json($this->as($player)->get('v1/records'))['records']['t34_85']['battles']);
    }

    public function testAnOpenBattleLeftOutOfAnOfflineReportCannotBeReportedLater(): void
    {
        $player = $this->signUp();
        $this->later(100);
        $battle = $this->json($this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];

        // A battle made up over the open one's time, kept first; the open one named, overlapping it
        $this->later(1900);
        $answer = $this->reportOffline($player, [
            $this->offlineBattle('m1', 1850, 1500),
            $this->facts(['battle' => $battle, 'endedAgo' => 1000]),
        ]);
        $this->assertSame(1, $this->json($answer)['kept']);

        // Its time was claimed once: it is closed and cannot be reported again
        $this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(409);
    }

    public function testAnOpenBattleWhoseAnswerWasLostDoesNotHideTheSameBattleReportedOffline(): void
    {
        $player = $this->signUp();
        // Opened, but its answer never reached the browser, which fought the battle offline under its own id
        $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']);

        $this->later(600);
        $this->assertSame(1, $this->json($this->reportOffline($player, [$this->offlineBattle('n1', 600, 300)]))['kept']);
    }

    public function testAnOfflineReportLeavesABattleBegunInAnotherBrowserOpen(): void
    {
        $home = $this->signUp();
        $this->register($home);
        $away = $this->json($this->signIn('Ivan_1943', 'secret-7'));

        // A battle begins in the other browser, then this one reports a battle fought offline before it
        $this->later(3000);
        $battle = $this->json($this->as($away)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']))['battle'];
        $this->assertSame(1, $this->json($this->reportOffline($home, [$this->offlineBattle('q1', 2000, 1700)]))['kept']);

        // The other browser's battle goes on, and is reported once
        $this->later(3120);
        $this->as($away)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(200);
        $this->as($away)->withBodyFormat('json')->put("v1/battles/{$battle}", $this->facts())->assertStatus(409);
    }

    public function testWhereAPlayerIsSeenFromIsWrittenDown(): void
    {
        service('superglobals')->setServer('REMOTE_ADDR', '203.0.113.7');
        $player = $this->json($this->withHeaders(['User-Agent' => 'Firefox/140é' . str_repeat('x', 300)])->post('v1/players'));
        $agent  = 'Firefox/140' . str_repeat('x', 244);
        $from   = fn (string $agent): static => $this->withHeaders(['Authorization' => "Bearer {$player['id']}.{$player['token']}", 'User-Agent' => $agent]);
        $seen   = ['ip' => '203.0.113.7', 'user_agent' => $agent, 'seen_at' => Time::now()->getTimestamp()];
        $this->seeInDatabase('players', ['id' => $player['id']] + $seen);
        $this->seeInDatabase('sessions', ['player_id' => $player['id']] + $seen);

        // The same browser a little later: nothing is written
        $this->later(60);
        $from($agent)->get('v1/records')->assertStatus(200);
        $this->seeInDatabase('players', ['id' => $player['id']] + $seen);

        // After a while, or from elsewhere, it is
        $this->later(3600);
        $from($agent)->get('v1/records');
        $this->seeInDatabase('sessions', ['player_id' => $player['id'], 'seen_at' => Time::now()->getTimestamp()]);

        service('superglobals')->setServer('REMOTE_ADDR', '2001:db8::1');
        $from('Safari/19')->get('v1/records');
        $this->seeInDatabase('players', ['id' => $player['id'], 'ip' => '2001:db8::1', 'user_agent' => 'Safari/19']);
        service('superglobals')->unsetServer('REMOTE_ADDR');
    }

    public function testABannedPlayerIsRefusedEverywhere(): void
    {
        $player = $this->signUp();
        $this->register($player);
        db_connect()->table('players')->where('id', $player['id'])->update(['status' => 'banned']);

        $refused = $this->as($player)->get('v1/records');
        $refused->assertStatus(403);
        $this->assertSame('banned', $this->json($refused)['error']);
        $this->as($player)->post('v1/tickets')->assertStatus(403);
        $this->assertSame('banned', $this->json($this->signIn('Ivan_1943', 'secret-7'))['error']);

        // Nor does the ranked server's word about them count
        $now    = Time::now()->getTimestamp();
        $result = ['at' => $now, 'battle' => 'b-1', 'mode' => 'standard', 'started' => $now - 300, 'rows' => [$this->facts(['player' => $player['id'], 'vehicle' => 'is2'])]];
        $this->assertSame(0, $this->json($this->signed('v1/results', $result))['stored']);
    }

    public function testEveryModeAndOutcomeOfTheGameIsKeptAndAnUnknownOneIsNone(): void
    {
        $player = $this->signUp();
        $now    = Time::now()->getTimestamp();
        $send   = fn (string $battle, string $mode, string $outcome): int => $this->json($this->signed('v1/results', [
            'at' => $now, 'battle' => $battle, 'mode' => $mode, 'started' => $now - 300,
            'rows' => [$this->facts(['player' => $player['id'], 'vehicle' => 'is2', 'outcome' => $outcome])],
        ]))['stored'];

        // The columns take every word the enums have (a word missing from the migration would be refused here)
        foreach (BattleMode::cases() as $i => $mode) {
            $this->assertSame(1, $send("m-{$i}", $mode->value, 'destroyed'));
        }

        foreach (BattleOutcome::cases() as $i => $outcome) {
            $this->assertSame(1, $send("o-{$i}", 'standard', $outcome->value));
        }
        $this->seeNumRecords(count(BattleMode::cases()) + count(BattleOutcome::cases()), 'battles', ['source' => 'server']);

        // A newer game's mode: the battle is kept, without it
        $this->assertSame(1, $send('new', 'dogfight', 'landed'));
        $this->seeInDatabase('battles', ['battle_id' => 'new', 'mode' => null, 'outcome' => null, 'result' => 1]);
    }

    public function testAPlayerDeletedTakesTheirBattlesAndSessionsAlong(): void
    {
        $player = $this->signUp();
        $this->playBattle($player, 'tiger');

        db_connect()->table('players')->where('id', $player['id'])->delete();
        $this->dontSeeInDatabase('battles', ['player_id' => $player['id']]);
        $this->dontSeeInDatabase('sessions', ['player_id' => $player['id']]);
    }

    public function testCountsOfPastCallsAreSweptOut(): void
    {
        $game             = config(Game::class);
        $was              = $game->sweepEvery;
        $game->sweepEvery = 1;
        [$old, $new]      = [WRITEPATH . 'cache/throttler_test_old', WRITEPATH . 'cache/throttler_test_new'];
        touch($old, time() - 2 * $game->signUpsWindow);
        touch($new);

        try {
            $this->get('v1/server')->assertStatus(200);
            $this->assertFileDoesNotExist($old);
            $this->assertFileExists($new);
        } finally {
            $game->sweepEvery = $was;
            @unlink($old);
            @unlink($new);
        }
    }

    public function testWrongPasswordsInTheAccountsSettingsCountAgainstItsName(): void
    {
        config(Game::class)->nameTriesFrom = 2;
        $player = $this->signUp();
        $this->register($player)->assertStatus(201);
        $change = fn (string $current): TestResponse => $this->as($player)->withBodyFormat('json')
            ->patch('v1/account', ['email' => 'ivan@example.com', 'current' => $current]);

        $change('nope')->assertStatus(403);
        $change('nope')->assertStatus(403);
        $change('secret-7')->assertStatus(429);
        // Signing in shares the count
        $this->signIn('Ivan_1943', 'secret-7')->assertStatus(429);
        // The name in the game needs no password
        $this->as($player)->withBodyFormat('json')->patch('v1/account', ['displayName' => 'Tiger_Ace'])->assertStatus(200);
    }

    public function testAFieldThatIsNoTextIsABadRequest(): void
    {
        $this->withBodyFormat('json')->post('v1/sessions', ['name' => ['a'], 'password' => ['b']])->assertStatus(403);
        $this->as($this->signUp())->withBodyFormat('json')->post('v1/account', ['name' => [], 'password' => 'secret-7'])->assertStatus(422);
    }

    public function testABattleLeftOpenTakesUpNoTime(): void
    {
        $player = $this->signUp();
        $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger'])->assertStatus(201);
        // Two hours on, the next one begins; another was fought offline in between
        $this->later(7200);
        $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger'])->assertStatus(201);
        $this->later(7260);
        $this->assertSame(1, $this->json($this->reportOffline($player, [$this->offlineBattle('r1', 3000, 2700)]))['kept']);
    }

    public function testNobodyFloodsTheApi(): void
    {
        config(Game::class)->calls = 3;
        $this->get('v1/server')->assertStatus(200);
        $this->get('v1/server')->assertStatus(200);
        $this->get('v1/server')->assertStatus(200);

        $refused = $this->get('v1/server');
        $refused->assertStatus(429);
        $this->assertSame('too many', $this->json($refused)['error']);
        $this->assertGreaterThan(0, (int) $refused->response()->getHeaderLine('Retry-After'));

        // The ranked server's results all come from one address: they are not counted
        $now = Time::now()->getTimestamp();
        $this->signed('v1/results', ['at' => $now, 'battle' => 'b-1', 'rows' => []])->assertStatus(200);
    }

    public function testBattlesAreOpenedAtTheirOwnPace(): void
    {
        config(Game::class)->reports = 2;
        $player = $this->signUp();
        $open   = fn (): TestResponse => $this->as($player)->withBodyFormat('json')->post('v1/battles', ['vehicle' => 'tiger']);

        $open()->assertStatus(201);
        $open()->assertStatus(201);
        $open()->assertStatus(429);
        // Other calls go on
        $this->as($player)->get('v1/records')->assertStatus(200);
    }

    public function testPasswordsOfOneNameAreTriedAtAHumanPaceFromAnywhere(): void
    {
        config(Game::class)->nameTries = 2;
        $player = $this->signUp();
        $this->register($player);

        foreach (['198.51.100.1', '198.51.100.2'] as $address) {
            service('superglobals')->setServer('REMOTE_ADDR', $address);
            $this->signIn('Ivan_1943', 'wrong')->assertStatus(403);
        }
        service('superglobals')->setServer('REMOTE_ADDR', '198.51.100.3');
        $this->signIn('IVAN_1943', 'secret-7')->assertStatus(429);
        // Another name is not held up by it
        $this->signIn('nobody', 'secret-7')->assertStatus(403);
        service('superglobals')->unsetServer('REMOTE_ADDR');
    }

    public function testOnlyWrongPasswordsUseUpANamesTries(): void
    {
        config(Game::class)->nameTriesFrom = 2;
        $player = $this->signUp();
        $this->register($player);

        // Signing in as often as one likes uses nothing up
        foreach (range(1, 4) as $i) {
            $this->signIn('Ivan_1943', 'secret-7')->assertStatus(201);
        }
        // Wrong ones from one address hold up that address only: the owner still signs in from their own
        service('superglobals')->setServer('REMOTE_ADDR', '198.51.100.7');
        $this->signIn('Ivan_1943', 'wrong')->assertStatus(403);
        $this->signIn('Ivan_1943', 'wrong')->assertStatus(403);
        $this->signIn('Ivan_1943', 'secret-7')->assertStatus(429);
        service('superglobals')->setServer('REMOTE_ADDR', '198.51.100.8');
        $this->signIn('Ivan_1943', 'secret-7')->assertStatus(201);
        service('superglobals')->unsetServer('REMOTE_ADDR');
    }

    public function testAPasswordWithAControlCharacterIsRefused(): void
    {
        $this->register($this->signUp(), 'Ivan_1943', "secret\u{0}7")->assertStatus(422);
    }

    public function testARequestTooLongIsRefusedUnread(): void
    {
        $player = $this->signUp();
        $this->as($player)->withBody(str_repeat('x', config(Game::class)->maxBody + 1))->post('v1/battles')->assertStatus(413);
    }

    public function testAPlayerIsSignedInOnOnlySoManyBrowsers(): void
    {
        config(Game::class)->maxSessions = 2;
        $first = $this->signUp();
        $this->register($first);

        $this->later(10);
        $second = $this->json($this->signIn('Ivan_1943', 'secret-7'));
        $this->later(20);
        $third = $this->json($this->signIn('Ivan_1943', 'secret-7'));

        // The longest unseen is the one signed out
        $this->as($first)->get('v1/records')->assertStatus(401);
        $this->as($second)->get('v1/records')->assertStatus(200);
        $this->as($third)->get('v1/records')->assertStatus(200);
    }

    public function testAnswersCarryNoHintsForABrowser(): void
    {
        $answer = $this->get('v1/server')->response();
        $this->assertSame('nosniff', $answer->getHeaderLine('X-Content-Type-Options'));
        $this->assertSame('', $answer->getHeaderLine('Debugbar-Time'));
    }

    public function testAnAddressIsTheOneOurProxySawNotTheOneTheCallerWrote(): void
    {
        $game    = config(Game::class);
        $request = service('request');
        $request->setGlobal('server', ['REMOTE_ADDR' => '10.0.0.1'] + $request->getServer());
        $request->setHeader('X-Forwarded-For', '1.2.3.4, 203.0.113.7, 10.0.0.1');

        try {
            // No proxy named: the header is anyone's word
            $this->assertSame('10.0.0.1', Identity::address($request));
            // Ours named: the last address that is not ours, whatever the caller put before it
            $game->proxies = '10.0.0.1';
            $this->assertSame('203.0.113.7', Identity::address($request));
        } finally {
            $game->proxies = '';
            $request->removeHeader('X-Forwarded-For');
        }
    }
}
