<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;
use Config\Game;

/**
 * The game has languages now: a battle's medals are kept by their ids (`kolobanov`, `sniper`, …), and the page names
 * them in the player's language. The battles kept so far name them in Russian: they get the ids.
 */
class MedalIds extends Migration
{
    public function up(): void
    {
        $this->rename(config(Game::class)->legacyMedals);
    }

    public function down(): void
    {
        $this->rename(array_flip(config(Game::class)->legacyMedals));
    }

    /** @param array<string, string> $map */
    private function rename(array $map): void
    {
        $rows = $this->db->table('battles')->select('id, medals')->where('medals !=', '[]')->get()->getResultArray();

        foreach ($rows as $row) {
            $medals = json_decode($row['medals'], true);
            if (! is_array($medals)) {
                continue;
            }
            $renamed = array_map(static fn ($m) => is_string($m) ? ($map[$m] ?? $m) : $m, $medals);
            if ($renamed !== $medals) {
                $this->db->table('battles')->where('id', $row['id'])
                    ->update(['medals' => json_encode($renamed, JSON_UNESCAPED_UNICODE)]);
            }
        }
    }
}
