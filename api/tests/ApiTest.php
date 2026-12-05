<?php

namespace Tests;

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
            'result' => 1, 'outcome' => 'destroyed', 'survived' => true, 'kills' => 3, 'damage' => 1500, 'taken' => 200,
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
        $this->assertSame(['Воин' => 1], $record['medals']);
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
        // 30 s: 2000 + 30 × 50 of support; the score no more than its parts: damage, assist, 10 a shot, 100 a kill, support
        $this->assertSame(3500, $record['support']);
        $this->assertSame(3500 + 100 + 50 + 4000 + 3500, $record['score']);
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
        $this->assertTrue(Signer::valid("{$parts[0]}.{$parts[1]}.{$parts[2]}", $parts[3], self::SECRET));

        // An account's carries its name, for the others in the battle
        $this->register($player)->assertStatus(201);
        $parts = explode('.', $this->json($this->as($player)->post('v1/tickets'))['ticket']);
        $this->assertSame('Ivan_1943', $parts[2]);
        $this->assertTrue(Signer::valid("{$parts[0]}.{$parts[1]}.{$parts[2]}", $parts[3], self::SECRET));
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
}
