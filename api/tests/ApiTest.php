<?php

namespace Tests;

use App\Libraries\Signer;
use CodeIgniter\I18n\Time;
use CodeIgniter\Test\CIUnitTestCase;
use CodeIgniter\Test\DatabaseTestTrait;
use CodeIgniter\Test\FeatureTestTrait;
use CodeIgniter\Test\TestResponse;
use Config\Game;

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
            'assist' => 100, 'blocked' => 50, 'spots' => 2, 'shots' => 10, 'hits' => 8, 'pens' => 6, 'medals' => ['Воин'],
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
        $claim  = $this->facts(['damage' => 999999, 'kills' => 999, 'shots' => 5, 'hits' => 50, 'pens' => 50]);
        $record = $this->json($this->as($player)->withBodyFormat('json')->put("v1/battles/{$battle}", $claim))['records']['tiger'];

        // 30 s of battle: 500 + 30 × 100
        $this->assertSame(3500, $record['damage']);
        $this->assertSame(40, $record['kills']);
        $this->assertSame(5, $record['hits']);
        $this->assertSame(5, $record['pens']);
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
        $this->seeInDatabase('battles', ['battle_id' => 'b-1', 'source' => 'server', 'player_id' => $player['id']]);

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

        $this->assertSame([$player['id'], (string) $expires], array_slice($parts, 0, 2));
        $this->assertTrue(Signer::valid("{$parts[0]}.{$parts[1]}", $parts[2], self::SECRET));
    }
}
