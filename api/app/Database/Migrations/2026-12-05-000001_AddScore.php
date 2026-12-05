<?php

namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

/**
 * A battle's score («Очки», Score: damage, spotting damage, penetrations, kills and support in one number) and its
 * support («Помощь»: kill assists, capture, knocking captures down, the artillery's damage on a called target), as the
 * game counts them (`game/match/score.ts`). Older battles have 0 in both.
 */
class AddScore extends Migration
{
    public function up(): void
    {
        $this->forge->addColumn('battles', [
            'score'   => ['type' => 'INT', 'unsigned' => true, 'default' => 0],
            'support' => ['type' => 'INT', 'unsigned' => true, 'default' => 0],
        ]);
    }

    public function down(): void
    {
        $this->forge->dropColumn('battles', ['score', 'support']);
    }
}
